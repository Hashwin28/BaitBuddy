from fastapi import APIRouter

from app.core.config import settings
from app.models.health import HealthResponse, WelcomeResponse

router = APIRouter(tags=["System"])


@router.get("/", response_model=WelcomeResponse)
def read_root() -> WelcomeResponse:
    """Return a welcome message for the BaitBuddy backend."""
    return WelcomeResponse(
        message="Welcome to BaitBuddy API. Watch smarter. Waste less time.",
        service=settings.app_name,
        version=settings.app_version,
    )


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return service health status."""
    return HealthResponse(status="healthy")
