"""
OpenSky Network API client with OAuth 2.0 authentication and rate limiting.

This module handles:
- OAuth 2.0 token acquisition and refresh
- Rate limiting to stay within API limits
- Retry logic for handling rate limit errors
"""

import time
import requests
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from threading import Lock
from fastapi import HTTPException

from app.config import settings


class OpenSkyAuth:
    """Manages OAuth 2.0 authentication for OpenSky Network API."""

    def __init__(
        self, client_id: Optional[str] = None, client_secret: Optional[str] = None
    ):
        self.client_id = client_id or settings.opensky_client_id
        self.client_secret = client_secret or settings.opensky_client_secret
        self.access_token: Optional[str] = None
        self.token_expires_at: Optional[datetime] = None
        self.lock = Lock()
        # OpenSky OAuth2 token endpoint - from OpenSky API documentation
        # Reference: https://openskynetwork.github.io/opensky-api/rest.html
        self.token_url = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token"

    def get_access_token(self) -> str:
        """
        Get a valid access token, refreshing if necessary.

        Returns:
            str: Valid access token

        Raises:
            HTTPException: If credentials are missing or token acquisition fails
        """
        with self.lock:
            # Check if token exists and is still valid (with 60s buffer for safety)
            if (
                self.access_token
                and self.token_expires_at
                and datetime.now() < self.token_expires_at - timedelta(seconds=60)
            ):
                return self.access_token

            # Need to fetch new token
            if not self.client_id or not self.client_secret:
                raise HTTPException(
                    status_code=500,
                    detail="OpenSky OAuth credentials not configured. "
                    "Set OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET environment variables.",
                )

            try:
                # OAuth 2.0 Client Credentials flow
                # According to OpenSky API documentation:
                # https://openskynetwork.github.io/opensky-api/rest.html
                # Credentials are sent in the request body as form data
                resp = requests.post(
                    self.token_url,
                    headers={
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    data={
                        "grant_type": "client_credentials",
                        "client_id": self.client_id,
                        "client_secret": self.client_secret,
                    },
                    timeout=10,
                )

                # Log response details for debugging
                print(f"[OpenSky] Token request status: {resp.status_code}")
                if resp.status_code != 200:
                    print(f"[OpenSky] Token request error: {resp.text}")
                    # Try to parse error response
                    try:
                        error_data = resp.json()
                        error_msg = error_data.get(
                            "message", error_data.get("error", "Unknown error")
                        )
                        raise HTTPException(
                            status_code=resp.status_code,
                            detail=f"OpenSky OAuth token request failed: {error_msg}",
                        )
                    except (ValueError, KeyError):
                        pass

                resp.raise_for_status()
                token_data = resp.json()

                # Validate token response structure
                if "access_token" not in token_data:
                    raise HTTPException(
                        status_code=503,
                        detail="Invalid token response from OpenSky API: missing access_token",
                    )

                self.access_token = token_data["access_token"]
                expires_in = token_data.get(
                    "expires_in", 3600
                )  # Default to 1 hour if not specified
                self.token_expires_at = datetime.now() + timedelta(seconds=expires_in)

                print(f"[OpenSky] OAuth token obtained, expires in {expires_in}s")
                return self.access_token

            except HTTPException:
                raise  # Re-raise HTTP exceptions
            except requests.exceptions.RequestException as e:
                error_detail = str(e)
                if hasattr(e, "response") and e.response is not None:
                    try:
                        error_json = e.response.json()
                        error_detail = error_json.get(
                            "message", error_json.get("error", error_detail)
                        )
                    except (ValueError, KeyError):
                        error_detail = (
                            f"{error_detail} - Response: {e.response.text[:200]}"
                        )
                print(f"[OpenSky] Token acquisition failed: {error_detail}")
                raise HTTPException(
                    status_code=503,
                    detail=f"Failed to obtain OpenSky OAuth token: {error_detail}",
                )

    def invalidate_token(self):
        """Force token refresh on next request."""
        with self.lock:
            self.access_token = None
            self.token_expires_at = None


class RateLimiter:
    """Manages rate limiting to stay within API limits."""

    def __init__(
        self, max_requests_per_second: int = 8, max_requests_per_minute: int = 50
    ):
        """
        Initialize rate limiter.

        Args:
            max_requests_per_second: Maximum requests allowed per second
            max_requests_per_minute: Maximum requests allowed per minute
        """
        self.max_requests_per_second = max_requests_per_second
        self.max_requests_per_minute = max_requests_per_minute
        self.request_times: list[float] = []
        self.lock = Lock()

    def wait_if_needed(self):
        """
        Wait if necessary to respect rate limits.
        This should be called before making each API request.
        """
        with self.lock:
            now = time.time()

            # Clean old request times (older than 1 minute)
            self.request_times = [t for t in self.request_times if now - t < 60]

            # Check per-second limit
            recent_requests = [t for t in self.request_times if now - t < 1]
            if len(recent_requests) >= self.max_requests_per_second:
                wait_time = 1 - (now - recent_requests[0])
                if wait_time > 0:
                    print(
                        f"[RateLimit] Per-second limit reached, waiting {wait_time:.2f}s"
                    )
                    time.sleep(wait_time)
                    now = time.time()

            # Check per-minute limit
            if len(self.request_times) >= self.max_requests_per_minute:
                oldest_request = min(self.request_times)
                wait_time = 60 - (now - oldest_request)
                if wait_time > 0:
                    print(
                        f"[RateLimit] Per-minute limit reached, waiting {wait_time:.2f}s"
                    )
                    time.sleep(wait_time)
                    now = time.time()

            # Record this request
            self.request_times.append(now)


class OpenSkyClient:
    """Client for interacting with OpenSky Network API."""

    def __init__(
        self,
        client_id: Optional[str] = None,
        client_secret: Optional[str] = None,
        max_requests_per_second: int = 8,
        max_requests_per_minute: int = 50,
    ):
        """
        Initialize OpenSky API client.

        Args:
            client_id: OAuth client ID (or set OPENSKY_CLIENT_ID env var)
            client_secret: OAuth client secret (or set OPENSKY_CLIENT_SECRET env var)
            max_requests_per_second: Rate limit per second
            max_requests_per_minute: Rate limit per minute
        """
        self.auth = OpenSkyAuth(client_id, client_secret)
        self.rate_limiter = RateLimiter(
            max_requests_per_second, max_requests_per_minute
        )
        self.api_url = "https://opensky-network.org/api/states/all"
        self.timeout = 10
        self.max_retries = 3

    def fetch_states(
        self,
        lamin: float,
        lamax: float,
        lomin: float,
        lomax: float,
    ) -> Dict[str, Any]:
        """
        Fetch aircraft states from OpenSky Network API.

        Args:
            lamin: Minimum latitude
            lamax: Maximum latitude
            lomin: Minimum longitude
            lomax: Maximum longitude

        Returns:
            Dict containing the API response (typically has 'time' and 'states' keys)

        Raises:
            HTTPException: If the request fails after retries
        """
        # Respect rate limits
        self.rate_limiter.wait_if_needed()

        # Get OAuth token
        try:
            access_token = self.auth.get_access_token()
        except HTTPException:
            raise  # Re-raise HTTP exceptions

        # Make API request with retry logic
        for attempt in range(self.max_retries):
            try:
                resp = requests.get(
                    self.api_url,
                    params={
                        "lamin": lamin,
                        "lamax": lamax,
                        "lomin": lomin,
                        "lomax": lomax,
                    },
                    headers={"Authorization": f"Bearer {access_token}"},
                    timeout=self.timeout,
                )

                # Handle rate limiting (429)
                if resp.status_code == 429:
                    if attempt < self.max_retries - 1:
                        # Get Retry-After header if available, otherwise use exponential backoff
                        retry_after = resp.headers.get("Retry-After")
                        if retry_after:
                            wait_time = int(retry_after)
                        else:
                            wait_time = 10 * (2**attempt)  # 10s, 20s, 40s

                        print(
                            f"[OpenSky] Rate limited (429). Retrying in {wait_time}s (attempt {attempt + 1}/{self.max_retries})"
                        )
                        time.sleep(wait_time)
                        continue
                    else:
                        raise HTTPException(
                            status_code=429,
                            detail="OpenSky API rate limit exceeded. Please wait before retrying.",
                        )

                # Handle token expiration (401)
                if resp.status_code == 401:
                    if attempt < self.max_retries - 1:
                        # Token might be expired, force refresh
                        print(
                            f"[OpenSky] Authentication failed (401). Refreshing token (attempt {attempt + 1}/{self.max_retries})"
                        )
                        self.auth.invalidate_token()
                        access_token = self.auth.get_access_token()
                        continue
                    else:
                        raise HTTPException(
                            status_code=401, detail="OpenSky API authentication failed"
                        )

                resp.raise_for_status()
                return resp.json()

            except requests.exceptions.RequestException as e:
                if attempt < self.max_retries - 1:
                    wait_time = 5 * (2**attempt)
                    print(
                        f"[OpenSky] Request failed: {e}. Retrying in {wait_time}s (attempt {attempt + 1}/{self.max_retries})"
                    )
                    time.sleep(wait_time)
                    continue
                else:
                    raise HTTPException(
                        status_code=503,
                        detail=f"Failed to fetch aircraft data from OpenSky API: {str(e)}",
                    )

        raise HTTPException(
            status_code=503,
            detail="Failed to fetch aircraft data after multiple retries",
        )
