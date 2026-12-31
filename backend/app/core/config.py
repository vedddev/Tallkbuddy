"""Environment-backed application settings."""

from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
LOCAL_DEVELOPMENT_ORIGINS = ("http://127.0.0.1:5173", "http://localhost:5173")


class Settings(BaseSettings):
    """Validated configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "TalkBuddy API"
    app_env: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    diagnostics_enabled: bool = True
    diagnostics_system_enabled: bool = False
    diagnostics_sample_window_seconds: int = Field(default=300, ge=10, le=3600)
    diagnostics_max_samples: int = Field(default=100, ge=1, le=1000)
    # A cold connection to the hosted database takes about 3 seconds when healthy.
    health_check_timeout_seconds: float = Field(default=10.0, ge=0.1, le=30.0)
    http_max_body_bytes: int = Field(default=11 * 1024 * 1024, ge=1024, le=50 * 1024 * 1024)
    cors_origins: list[str] = Field(default_factory=list)
    public_origin: str | None = None
    # Exact public Render origin when API and browser are hosted separately.
    backend_origin: str | None = None
    ws_ticket_enabled: bool = False
    frontend_dist_dir: str | None = None
    database_url: str | None = None
    database_tls_required: bool = False
    database_pool_size: int = Field(default=5, ge=1, le=50)
    database_max_overflow: int = Field(default=5, ge=0, le=50)
    database_pool_timeout_seconds: float = Field(default=5.0, ge=0.1, le=60.0)
    database_connect_timeout_seconds: float = Field(default=15.0, ge=1.0, le=60.0)
    database_command_timeout_seconds: float = Field(default=15.0, ge=1.0, le=120.0)
    auth_session_days: int = Field(default=7, ge=1, le=30)
    auth_login_rate_limit: int = Field(default=10, ge=1)
    auth_register_rate_limit: int = Field(default=5, ge=1)
    auth_registration_enabled: bool | None = None
    beta_invites_enabled: bool = False
    auth_rate_window_seconds: int = Field(default=60, ge=1)
    auth_cookie_secure: bool | None = None
    auth_cookie_samesite: Literal["lax", "strict"] = "lax"
    groq_api_key: SecretStr | None = None
    # Turns on users' own Groq keys. Changing it makes saved keys unreadable.
    user_key_encryption_key: SecretStr | None = None
    # Groq requests a day for each user without an own key. Unset means no limit.
    free_daily_requests: int | None = Field(default=None, ge=1)
    # Both are needed to email password reset links.
    brevo_api_key: SecretStr | None = None
    email_from: str | None = None
    groq_transcription_model: str = "whisper-large-v3-turbo"
    groq_translation_model: str = "openai/gpt-oss-20b"
    groq_timeout_seconds: float = Field(default=45.0, ge=1.0, le=120.0)
    groq_max_retries: int = Field(default=2, ge=0, le=3)
    azure_speech_key: SecretStr | None = None
    azure_speech_region: str | None = None
    azure_speech_endpoint: str | None = None
    azure_tts_enabled: bool = False
    tts_timeout_seconds: float = Field(default=20.0, ge=1.0, le=60.0)
    tts_max_audio_bytes: int = Field(default=2 * 1024 * 1024, ge=1024, le=10 * 1024 * 1024)
    ai_max_audio_bytes: int = Field(default=10 * 1024 * 1024, ge=1, le=25_000_000)
    ai_max_text_chars: int = Field(default=5000, ge=1, le=20000)
    ai_max_concurrent_provider_calls: int = Field(default=8, ge=1, le=100)
    ai_provider_queue_timeout_seconds: float = Field(default=5.0, ge=0.1, le=60.0)
    ai_user_rate_limit: int = Field(default=120, ge=1, le=1000)
    ai_rate_window_seconds: int = Field(default=60, ge=1, le=3600)
    meeting_max_input_tokens: int = Field(default=12000, ge=2000, le=32000)
    meeting_max_output_tokens: int = Field(default=2500, ge=500, le=8000)
    meeting_max_chunks: int = Field(default=12, ge=1, le=32)
    meeting_timeout_seconds: float = Field(default=60.0, ge=5.0, le=120.0)
    meeting_request_timeout_seconds: float = Field(default=180.0, ge=10.0, le=600.0)
    meeting_rate_limit: int = Field(default=6, ge=1, le=60)
    meeting_rate_window_seconds: int = Field(default=60, ge=1, le=3600)
    meeting_max_concurrent_requests: int = Field(default=2, ge=1, le=20)
    ws_max_audio_bytes: int = Field(default=1024 * 1024, ge=1024, le=10 * 1024 * 1024)
    ws_max_control_bytes: int = Field(default=2048, ge=128, le=16384)
    ws_max_connections_per_user: int = Field(default=2, ge=1, le=20)
    ws_max_connections_total: int = Field(default=12, ge=1, le=100)
    ws_max_chunks: int = Field(default=100, ge=1, le=10000)
    ws_idle_timeout_seconds: float = Field(default=60.0, ge=1.0, le=3600.0)
    ws_processing_timeout_seconds: float = Field(default=120.0, ge=1.0, le=600.0)
    ws_interim_enabled: bool = False
    ws_interim_min_interval_seconds: float = Field(default=1.5, ge=1.0, le=10.0)
    ws_interim_max_requests: int = Field(default=50, ge=1, le=500)
    ws_interim_max_audio_bytes: int = Field(default=256_000, ge=16_000, le=1_000_000)
    ws_interim_timeout_seconds: float = Field(default=8.0, ge=1.0, le=30.0)

    @property
    def cookie_secure(self) -> bool:
        """Require HTTPS cookies in production while allowing local HTTP development."""

        return self.app_env == "production" or self.auth_cookie_secure is True

    @field_validator("free_daily_requests", mode="before")
    @classmethod
    def blank_means_no_limit(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("user_key_encryption_key", "brevo_api_key")
    @classmethod
    def blank_means_off(cls, value: SecretStr | None) -> SecretStr | None:
        return value if value and value.get_secret_value().strip() else None

    @property
    def password_reset_enabled(self) -> bool:
        return self.brevo_api_key is not None and bool(self.email_from and self.email_from.strip())

    @property
    def registration_enabled(self) -> bool:
        """Keep development signup while production is closed unless opted in."""
        return self.auth_registration_enabled if self.auth_registration_enabled is not None else self.app_env != "production"

    @property
    def allowed_origins(self) -> list[str]:
        """Trust the two local Vite origins only in development."""

        origins = [*self.cors_origins]
        if self.app_env == "development":
            origins.extend(LOCAL_DEVELOPMENT_ORIGINS)
        return list(dict.fromkeys(origins))

    def validate_deployment(self) -> None:
        """Fail before serving traffic when production secrets or origins are unsafe."""

        if "*" in self.cors_origins:
            raise RuntimeError("Wildcard credentialed CORS is not allowed")
        if self.beta_invites_enabled and self.registration_enabled:
            raise RuntimeError("Beta invitations require unrestricted registration to be disabled")
        if self.app_env != "production":
            return
        if self.diagnostics_system_enabled:
            raise RuntimeError("Detailed system diagnostics cannot be enabled in production")
        if self.http_max_body_bytes <= self.ai_max_audio_bytes:
            raise RuntimeError("HTTP_MAX_BODY_BYTES must exceed AI_MAX_AUDIO_BYTES for multipart uploads")
        if not self.public_origin or not _valid_https_origin(self.public_origin):
            raise RuntimeError("PUBLIC_ORIGIN must be one exact HTTPS origin in production")
        if self.backend_origin and not _valid_https_origin(self.backend_origin):
            raise RuntimeError("BACKEND_ORIGIN must be one exact HTTPS origin in production")
        if self.ws_ticket_enabled and not self.backend_origin:
            raise RuntimeError("WS_TICKET_ENABLED requires BACKEND_ORIGIN")
        if self.ws_ticket_enabled and not self.database_tls_required:
            raise RuntimeError("Split-host deployment requires verified database TLS")
        if any(not _valid_https_origin(origin) for origin in self.cors_origins):
            raise RuntimeError("CORS_ORIGINS must contain only exact HTTPS origins in production")
        if any(origin != self.public_origin for origin in self.cors_origins):
            raise RuntimeError("Production browser requests must use PUBLIC_ORIGIN for same-origin cookies and CSRF")
        if self.auth_cookie_secure is False:
            raise RuntimeError("AUTH_COOKIE_SECURE cannot be false in production")
        try:
            database = make_url(self.database_url or "")
        except (ArgumentError, ValueError):
            database = None
        if database is None or database.drivername != "postgresql+asyncpg" or not database.database or not database.host or "replace-with" in (self.database_url or "").lower():
            raise RuntimeError("DATABASE_URL must use a configured async PostgreSQL URL in production")
        if database.query.get("sslmode") not in {None, "require", "verify-ca", "verify-full"}:
            raise RuntimeError("DATABASE_URL has an unsafe sslmode")
        if "channel_binding" in database.query:
            raise RuntimeError("asyncpg DATABASE_URL cannot include channel_binding")
        key = self.groq_api_key.get_secret_value() if self.groq_api_key else ""
        if not key or key.startswith(("your_", "replace-with-")):
            raise RuntimeError("GROQ_API_KEY must be configured in production")
        if self.user_key_encryption_key is not None:
            try:
                Fernet(self.user_key_encryption_key.get_secret_value())
            except ValueError:
                raise RuntimeError("USER_KEY_ENCRYPTION_KEY must be a valid Fernet key") from None
        azure_key = self.azure_speech_key.get_secret_value() if self.azure_speech_key else ""
        if azure_key.startswith(("replace-with-", "your_")) or bool(azure_key) != bool(self.azure_speech_region):
            raise RuntimeError("Azure Speech key and region must be configured together")
        if self.azure_tts_enabled and not (azure_key and self.azure_speech_region and self.azure_speech_endpoint):
            raise RuntimeError("Enabled Azure speech requires key, region, and resource endpoint")
        if self.azure_tts_enabled:
            from app.ai.tts import tts_configured
            if not tts_configured(self):
                raise RuntimeError("Enabled Azure speech configuration is invalid")


def _valid_https_origin(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        _ = parsed.port
    except ValueError:
        return False
    return bool(parsed.scheme == "https" and parsed.hostname and parsed.netloc and
                not parsed.username and not parsed.password and not parsed.path and
                not parsed.query and not parsed.fragment and "*" not in value and
                parsed.hostname not in {"localhost", "127.0.0.1", "0.0.0.0"})


@lru_cache
def get_settings() -> Settings:
    """Load settings once per process."""

    return Settings()
