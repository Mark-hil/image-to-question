from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite+aiosqlite:///./app.db"
    UPLOAD_DIR: str = "uploads"
    UPLOAD_TTL_SECONDS: int = 3600
    UPLOAD_CLEANUP_INTERVAL_SECONDS: int = 900
    MAX_IMAGE_SIZE_MB: int = 10
    MAX_DOCUMENT_SIZE_MB: int = 100
    
    # External APIs and Tools
    GROQ_API_KEY: Optional[str] = None
    TESSERACT_CMD: Optional[str] = None
    
    # Paystack Billing Configuration
    PAYSTACK_SECRET_KEY: Optional[str] = None
    PAYSTACK_PUBLIC_KEY: Optional[str] = None

    # Admin Account Auto-Seed Configuration
    ADMIN_EMAIL: Optional[str] = None
    ADMIN_PASSWORD: Optional[str] = None
    ADMIN_FULL_NAME: str = "System Administrator"
    
    # OCR settings (used in some legacy services)
    OCR_ENGINE: str = "paddle"
    PADDLE_USE_GPU: bool = False
    PADDLE_LANG: str = "en"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()
