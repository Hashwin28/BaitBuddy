import asyncio
import time
from fastapi import APIRouter, HTTPException, Response

from app.models.transcript import TranscriptResponse
from app.services.transcript_service import (
    TranscriptServiceError,
    fetch_transcript_with_cache,
)

router = APIRouter(prefix="/api/transcript", tags=["Transcript"])


@router.get("/{video_id}", response_model=TranscriptResponse)
async def get_transcript(video_id: str, response: Response) -> TranscriptResponse:
    """Extract the YouTube transcript for a given video ID."""
    t0 = time.perf_counter()
    try:
        transcript, cache_hit = await asyncio.to_thread(
            fetch_transcript_with_cache, video_id
        )
    except TranscriptServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    total_ms = (time.perf_counter() - t0) * 1000
    response.headers["X-BaitBuddy-Transcript-Cache"] = (
        "HIT" if cache_hit else "MISS"
    )
    response.headers["X-BaitBuddy-Total-Ms"] = f"{total_ms:.1f}"
    return transcript
