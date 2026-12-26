from dataclasses import dataclass
import hashlib
import requests

MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024
THUMBNAIL_TIMEOUT_SECONDS = 2.0


@dataclass
class FetchedThumbnail:
    """In-memory YouTube thumbnail bytes and integrity hash."""

    data: bytes
    mime_type: str
    sha256: str


def fetch_youtube_thumbnail(video_id: str) -> FetchedThumbnail | None:
    """Fetch a compact YouTube thumbnail from trusted i.ytimg.com URLs.

    Prefers mqdefault.jpg (320x180) to minimize token usage and latency,
    falling back to hqdefault.jpg (480x360). Returns None on failure.
    """
    candidate_urls = (
        f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg",
        f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
    )

    for url in candidate_urls:
        try:
            resp = requests.get(url, timeout=THUMBNAIL_TIMEOUT_SECONDS)
            if resp.status_code != 200:
                continue

            content_type = resp.headers.get("Content-Type", "").split(";")[0].strip().lower()
            if not content_type.startswith("image/"):
                continue

            data = resp.content
            if not data or len(data) > MAX_THUMBNAIL_BYTES:
                continue

            return FetchedThumbnail(
                data=data,
                mime_type=content_type,
                sha256=hashlib.sha256(data).hexdigest(),
            )
        except requests.RequestException:
            continue

    return None
