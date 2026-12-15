"""Uygulama yapılandırma ayarları."""

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    APP_ENV: str = os.getenv("APP_ENV", "development")
    API_HOST: str = os.getenv("API_HOST", "0.0.0.0")
    API_PORT: int = int(os.getenv("API_PORT", "8000"))
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]

    MODEL_DIR: Path = Path(
        os.getenv("MODEL_DIR", str(BASE_DIR / "ml" / "artifacts" / "emotion-berturk"))
    )
    MODEL_VERSION: str = os.getenv("MODEL_VERSION", "berturk-emotion-v1.0")
    CONFIDENCE_THRESHOLD: float = float(os.getenv("CONFIDENCE_THRESHOLD", "0.45"))
    MAX_TEXT_LENGTH: int = int(os.getenv("MAX_TEXT_LENGTH", "500"))
    CASE_FILE_PATH: Path = Path(
        os.getenv("CASE_FILE_PATH", str(BASE_DIR / "game_data" / "case_001.json"))
    )


settings = Settings()
