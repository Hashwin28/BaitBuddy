import re
from requests.exceptions import RequestException
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    AgeRestricted,
    CouldNotRetrieveTranscript,
    HTTPError,
    InvalidVideoId,
    IpBlocked,
    NoTranscriptFound,
    PoTokenRequired,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
    VideoUnplayable,
    YouTubeDataUnparsable,
    YouTubeRequestFailed,
    YouTubeTranscriptApiException,
)
from youtube_transcript_api._transcripts import Transcript, TranscriptList

from app.models.transcript import TranscriptResponse, TranscriptSegment
from app.services.cache_service import cache_service

VIDEO_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{11}$")
REGIONAL_PRIORITY_CODES = ("hi", "ta", "te", "kn", "ml", "bn", "mr", "gu", "pa")


class TranscriptServiceError(Exception):
    """Domain exception mapped to an HTTP status code by the route layer."""

    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def validate_video_id(video_id: str) -> str:
    """Validate that video_id is a standard 11-character YouTube ID."""
    cleaned = video_id.strip()
    if not VIDEO_ID_PATTERN.match(cleaned):
        raise TranscriptServiceError(
            status_code=400,
            detail="Invalid YouTube video ID. Expected an 11-character ID.",
        )
    return cleaned


def _is_english(language_code: str) -> bool:
    return language_code.lower().split("-")[0] == "en"


def _select_transcript(transcript_list: TranscriptList) -> Transcript:
    """Select the best available transcript:
    1. Manual English
    2. Auto-generated English
    3. Manual regional/other language
    4. Auto-generated regional/other language
    """
    all_transcripts = list(transcript_list)
    if not all_transcripts:
        raise TranscriptServiceError(
            status_code=404,
            detail="No transcripts are available for this video.",
        )

    # 1. Manual English
    for t in all_transcripts:
        if not t.is_generated and _is_english(t.language_code):
            return t

    # 2. Auto-generated English
    for t in all_transcripts:
        if t.is_generated and _is_english(t.language_code):
            return t

    # 3. Manual non-English (preferring Hindi and regional languages)
    manual_others = [t for t in all_transcripts if not t.is_generated]
    if manual_others:
        for code in REGIONAL_PRIORITY_CODES:
            for t in manual_others:
                if t.language_code.lower().split("-")[0] == code:
                    return t
        return manual_others[0]

    # 4. Auto-generated non-English (preferring Hindi and regional languages)
    for code in REGIONAL_PRIORITY_CODES:
        for t in all_transcripts:
            if t.language_code.lower().split("-")[0] == code:
                return t

    return all_transcripts[0]


def _extract_retry_after(exc: Exception) -> int | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None) if response is not None else None
    if not headers:
        return None
    raw = headers.get("Retry-After") or headers.get("retry-after")
    if not raw:
        return None
    try:
        seconds = int(str(raw).strip())
        return seconds if seconds > 0 else None
    except ValueError:
        return None


def fetch_transcript_with_cache(
    video_id: str,
    language_code: str | None = None,
) -> tuple[TranscriptResponse, bool]:
    """Fetch a YouTube transcript using SQLite cache, single-flight lock, and 429 cooldown."""
    valid_id = validate_video_id(video_id)

    cached = cache_service.get_transcript(valid_id, language_code=language_code)
    if cached is not None:
        return cached, True

    lock_key = f"transcript:{valid_id}:{language_code or 'default'}"
    with cache_service.get_inflight_lock(lock_key):
        cached = cache_service.get_transcript(valid_id, language_code=language_code)
        if cached is not None:
            return cached, True

        cooldown_remaining = cache_service.get_youtube_cooldown_remaining()
        if cooldown_remaining > 0:
            raise TranscriptServiceError(
                status_code=429,
                detail=(
                    f"YouTube is temporarily rate-limiting transcript requests. "
                    f"Please wait ~{cooldown_remaining}s and try again."
                ),
            )

        api = YouTubeTranscriptApi()
        try:
            transcript_list = api.list(valid_id)
            if language_code:
                selected = next(
                    (
                        t
                        for t in transcript_list
                        if t.language_code.lower() == language_code.lower()
                    ),
                    None,
                ) or _select_transcript(transcript_list)
            else:
                selected = _select_transcript(transcript_list)
            fetched = selected.fetch()
            raw_segments = fetched.to_raw_data()
        except TranscriptServiceError:
            raise
        except InvalidVideoId as exc:
            raise TranscriptServiceError(
                status_code=400,
                detail="Invalid YouTube video ID.",
            ) from exc
        except (TranscriptsDisabled, NoTranscriptFound) as exc:
            raise TranscriptServiceError(
                status_code=404,
                detail="Captions are disabled or unavailable for this video.",
            ) from exc
        except (VideoUnavailable, VideoUnplayable, AgeRestricted) as exc:
            raise TranscriptServiceError(
                status_code=404,
                detail="Video is private, unavailable, or restricted.",
            ) from exc
        except (IpBlocked, RequestBlocked, PoTokenRequired) as exc:
            cooldown_s = cache_service.record_youtube_rate_limit(
                _extract_retry_after(exc)
            )
            raise TranscriptServiceError(
                status_code=429,
                detail=(
                    f"YouTube is temporarily rate-limiting transcript requests. "
                    f"Please wait ~{cooldown_s}s and try again."
                ),
            ) from exc
        except HTTPError as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status == 429:
                cooldown_s = cache_service.record_youtube_rate_limit(
                    _extract_retry_after(exc)
                )
                raise TranscriptServiceError(
                    status_code=429,
                    detail=(
                        f"YouTube is temporarily rate-limiting transcript requests. "
                        f"Please wait ~{cooldown_s}s and try again."
                    ),
                ) from exc
            raise TranscriptServiceError(
                status_code=502,
                detail=f"Failed to retrieve transcript from YouTube: {exc}",
            ) from exc
        except (
            YouTubeRequestFailed,
            YouTubeDataUnparsable,
            CouldNotRetrieveTranscript,
            YouTubeTranscriptApiException,
            RequestException,
        ) as exc:
            raise TranscriptServiceError(
                status_code=502,
                detail=f"Failed to retrieve transcript from YouTube: {exc}",
            ) from exc

        segments = [
            TranscriptSegment(
                start=float(seg.get("start", 0.0)),
                duration=float(seg.get("duration", 0.0)),
                text=str(seg.get("text", "")).replace("\n", " ").strip(),
            )
            for seg in raw_segments
            if str(seg.get("text", "")).strip()
        ]

        full_text = " ".join(segment.text for segment in segments).strip()

        transcript = TranscriptResponse(
            video_id=valid_id,
            language=selected.language,
            language_code=selected.language_code,
            is_generated=selected.is_generated,
            caption_type="auto-generated" if selected.is_generated else "manual",
            full_text=full_text,
            segments=segments,
        )
        cache_service.set_transcript(transcript)
        return transcript, False


def fetch_transcript(video_id: str) -> TranscriptResponse:
    """Synchronously fetch and normalize a YouTube video's transcript."""
    transcript, _ = fetch_transcript_with_cache(video_id)
    return transcript
