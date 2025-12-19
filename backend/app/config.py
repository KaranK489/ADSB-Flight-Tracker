"""
Application configuration using Pydantic Settings.

This module centralizes all environment variable loading and provides
type-safe access to configuration values.
"""

from pathlib import Path
from typing import Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent.parent / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",  # Ignore extra env vars not defined in this class
    )

    # OpenSky API Configuration
    opensky_client_id: Optional[str] = Field(default=None, alias="OPENSKY_CLIENT_ID")
    opensky_client_secret: Optional[str] = Field(
        default=None, alias="OPENSKY_CLIENT_SECRET"
    )

    # Database Configuration
    database_url: str = Field(
        default="postgresql://opensky:opensky_password@postgres:5432/opensky_logs",
        alias="DATABASE_URL",
    )


# Create a singleton instance
settings = Settings()
