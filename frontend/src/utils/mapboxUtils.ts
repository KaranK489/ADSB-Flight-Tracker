/**
 * Validates a Mapbox access token
 * @param token The Mapbox access token to validate
 * @returns Object with isValid boolean and error message if invalid
 */
export async function validateMapboxToken(
  token: string
): Promise<{ isValid: boolean; error?: string }> {
  // Check if token is empty or the default placeholder
  if (!token || token.trim() === "") {
    return {
      isValid: false,
      error: "Mapbox access token is not provided",
    };
  }

  // Check if it's the default example token
  const defaultToken = "pk.eyJ1IjoiZXhhbXBsZSIsImEiOiJjbGV4YW1wbGUifQ.example";
  if (token === defaultToken || token.includes("example")) {
    return {
      isValid: false,
      error:
        "Invalid Mapbox access token - please provide a valid token in VITE_MAPBOX_TOKEN environment variable",
    };
  }

  // Check token format (Mapbox tokens start with 'pk.')
  if (!token.startsWith("pk.")) {
    return {
      isValid: false,
      error: 'Invalid Mapbox token format - tokens should start with "pk."',
    };
  }

  // Optionally validate token by making a request to Mapbox API
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    // Try to fetch a simple tile to validate the token
    const response = await fetch(
      `https://api.mapbox.com/tokens/v2?access_token=${token}`,
      {
        signal: controller.signal,
        method: "GET",
      }
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      if (response.status === 401) {
        return {
          isValid: false,
          error: "Invalid Mapbox access token - authentication failed",
        };
      }
      return {
        isValid: false,
        error: `Mapbox API error: ${response.status} ${response.statusText}`,
      };
    }

    return { isValid: true };
  } catch (error: any) {
    // If it's a network error or timeout, we'll be lenient and allow the token
    // since the format check passed - the actual map will fail if invalid
    // This handles cases where the user might be offline or Mapbox API is temporarily unavailable
    if (error.name === "AbortError") {
      // Timeout - format check passed, so allow it but log a warning
      console.warn(
        "Mapbox token validation timed out, but format check passed. Proceeding..."
      );
      return { isValid: true };
    }

    // For other network errors, we'll be lenient and allow it (format check passed)
    // The map component will show errors if the token is truly invalid
    console.warn(
      "Mapbox token validation failed due to network error, but format check passed. Proceeding...",
      error
    );
    return { isValid: true };
  }
}
