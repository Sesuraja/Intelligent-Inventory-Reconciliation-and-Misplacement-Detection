from pydantic_settings import BaseSettings
from pydantic import ConfigDict
from typing import List, Optional
import os
import secrets

_RUNTIME_EPHEMERAL_SECRET = secrets.token_urlsafe(48)

class Settings(BaseSettings):
    model_config = ConfigDict(
        case_sensitive=True,
        extra="ignore",
        env_file=(".env", "backend/.env", "../.env"),
        env_file_encoding="utf-8",
    )

    PROJECT_NAME: str = "Intelligent Inventory Reconciliation & Misplacement Detection"
    VERSION: str = "1.2.0"
    API_V1_STR: str = "/api/v1"
    
    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./inventory_rfid.db")
    
    # Security: Require JWT_SECRET / SECRET_KEY from environment; fall back to ephemeral CSPRNG secret (never hardcoded)
    JWT_SECRET: str = os.getenv("JWT_SECRET") or os.getenv("SECRET_KEY") or _RUNTIME_EPHEMERAL_SECRET
    SECRET_KEY: str = os.getenv("SECRET_KEY") or os.getenv("JWT_SECRET") or _RUNTIME_EPHEMERAL_SECRET
    ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", str(60 * 24)))  # 24 hours
    REQUIRE_AUTH: bool = os.getenv("REQUIRE_AUTH", "true").lower() in ("true", "1", "yes")

    # Environment & Simulator Gate (W9)
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    ENABLE_SIMULATOR: bool = False

    # System Operating Mode: PHYSICAL, OFFLINE
    DEFAULT_OPERATING_MODE: str = os.getenv("OPERATING_MODE", "PHYSICAL")
    
    # Live UHF RFID Gateway (configured via Settings UI / DB; optional env fallback)
    RFID_GATEWAY_URL: str = os.getenv("RFID_GATEWAY_URL", "")
    RFID_GATEWAY_LATEST_ENDPOINT: str = os.getenv("RFID_GATEWAY_LATEST_ENDPOINT", "")
    RFID_GATEWAY_HISTORY_ENDPOINT: str = os.getenv("RFID_GATEWAY_HISTORY_ENDPOINT", "")

    # Fixed UHF RFID Reader Defaults
    RFID_READER_HOST: str = os.getenv("RFID_READER_HOST", "")
    RFID_READER_PORT: int = int(os.getenv("RFID_READER_PORT", "443"))
    RFID_READER_PROTOCOL: str = os.getenv("RFID_READER_PROTOCOL", "HTTP_GATEWAY")
    RFID_READER_ID: str = os.getenv("RFID_READER_ID", "100EHH5323020053")
    RFID_CONNECT_TIMEOUT_SEC: float = float(os.getenv("RFID_CONNECT_TIMEOUT_SEC", "3.0"))
    RFID_RECONNECT_INTERVAL_SEC: float = float(os.getenv("RFID_RECONNECT_INTERVAL_SEC", "5.0"))

    # RFID Collector Defaults
    COLLECTOR_POLL_INTERVAL_SEC: float = float(os.getenv("COLLECTOR_POLL_INTERVAL_SEC", "2.0"))
    COLLECTOR_WINDOW_SECONDS: int = int(os.getenv("RFID_OBSERVATION_WINDOW_SECONDS", "10"))
    RSSI_MIN_THRESHOLD_DBM: float = float(os.getenv("RSSI_MIN_THRESHOLD_DBM", "-85.0"))
    CROSS_READ_RSSI_DIFF_THRESHOLD: float = float(os.getenv("CROSS_READ_RSSI_DIFF_THRESHOLD", "6.0"))
    
    # CORS
    CORS_ORIGINS: List[str] = [
        origin.strip() for origin in os.getenv("CORS_ORIGINS", "*").split(",") if origin.strip()
    ]

    # Google Gemini AI Assistant Configuration
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    GEMINI_EMBEDDING_MODEL: str = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")
    GEMINI_TIMEOUT_SEC: float = float(os.getenv("GEMINI_TIMEOUT_SEC", "45.0"))
    GEMINI_MAX_RETRIES: int = int(os.getenv("GEMINI_MAX_RETRIES", "2"))
    AI_ASSISTANT_CACHE_TTL_SEC: int = int(os.getenv("AI_ASSISTANT_CACHE_TTL_SEC", "20"))
    AI_ASSISTANT_RATE_LIMIT_PER_MIN: int = int(os.getenv("AI_ASSISTANT_RATE_LIMIT_PER_MIN", "30"))

settings = Settings()
