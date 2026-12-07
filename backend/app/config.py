import sys
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


def get_runtime_dir() -> Path:
    """Writable directory for DB & uploads: exe folder when frozen, backend/ otherwise."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent.parent


def get_bundle_dir() -> Path:
    """Read-only bundle directory (sys._MEIPASS when frozen, backend/ otherwise)."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    return Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(get_runtime_dir() / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Cruise Professionals, Inc — Enterprise Suite API"
    DATABASE_URL: str = ""
    SECRET_KEY: str = "cpi-princess-cruises-ph-dev-secret-key-change-in-prod"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    CORS_ORIGINS: str = (
        "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,"
        "http://127.0.0.1:8000,http://localhost:8000,"
        "http://localhost,capacitor://localhost,https://localhost"
    )
    AZURE_STORAGE_CONNECTION_STRING: str = ""
    AZURE_STORAGE_CONTAINER: str = "cpi-documents"
    UPLOAD_DIR: str = "uploads"
    AUTO_SEED: bool = False

    @property
    def runtime_dir(self) -> Path:
        return get_runtime_dir()

    @property
    def bundle_dir(self) -> Path:
        return get_bundle_dir()

    @property
    def effective_database_url(self) -> str:
        if self.DATABASE_URL and self.DATABASE_URL.strip():
            url = self.DATABASE_URL.strip()
            if url.startswith("postgres://"):
                url = "postgresql://" + url[len("postgres://"):]
            return url
        return f"sqlite:///{(self.runtime_dir / 'cpi_portal.db').as_posix()}"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        p = Path(self.UPLOAD_DIR)
        if not p.is_absolute():
            p = self.runtime_dir / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def static_frontend_dir(self) -> Path:
        candidate = self.bundle_dir / "static_frontend"
        if candidate.is_dir():
            return candidate
        return self.runtime_dir / "static_frontend"


@lru_cache
def get_settings() -> Settings:
    return Settings()
