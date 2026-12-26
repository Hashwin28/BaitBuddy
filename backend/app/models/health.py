from pydantic import BaseModel


class WelcomeResponse(BaseModel):
    """Response model for the root welcome endpoint."""

    message: str
    service: str
    version: str


class HealthResponse(BaseModel):
    """Response model for the health check endpoint."""

    status: str
