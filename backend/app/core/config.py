import os
from pathlib import Path
from dotenv import load_dotenv

# Load backend/.env if present
BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    """Application settings loaded from environment variables."""

    app_name: str = os.getenv("APP_NAME", "BaitBuddy API")
    app_version: str = os.getenv("APP_VERSION", "0.1.0")
    environment: str = os.getenv("ENVIRONMENT", "development")
    host: str = os.getenv("HOST", "127.0.0.1")
    port: int = int(os.getenv("PORT", "8000"))

    @property
    def gemini_api_key(self) -> str:
        load_dotenv(BASE_DIR / ".env", override=False)
        return os.getenv("GEMINI_API_KEY", "").strip()

    @property
    def gemini_model(self) -> str:
        return os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()

    @property
    def ai_timeout_seconds(self) -> float:
        return float(os.getenv("AI_TIMEOUT_SECONDS", "30"))

    @property
    def cache_db_path(self) -> Path:
        raw = os.getenv("CACHE_DB_PATH", "").strip()
        if raw:
            return Path(raw)
        return BASE_DIR / "data" / "baitbuddy_cache.db"

    @property
    def transcript_cache_ttl_seconds(self) -> int:
        return int(os.getenv("TRANSCRIPT_CACHE_TTL_SECONDS", str(7 * 24 * 60 * 60)))

    @property
    def verdict_cache_ttl_seconds(self) -> int:
        return int(os.getenv("VERDICT_CACHE_TTL_SECONDS", str(24 * 60 * 60)))

    @property
    def youtube_cooldown_seconds(self) -> int:
        return int(os.getenv("YOUTUBE_COOLDOWN_SECONDS", "60"))

    @property
    def cors_origins(self) -> list[str]:
        raw_origins = os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        )
        origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

        extension_id = os.getenv("CHROME_EXTENSION_ID", "").strip()
        if extension_id:
            origins.append(f"chrome-extension://{extension_id}")

        return origins


settings = Settings()
