# BaitBuddy Backend

FastAPI backend service for the BaitBuddy Chrome extension.

## Prerequisites

- Python 3.11+

## Setup

1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```

2. Create and activate a virtual environment:
   - **Windows (PowerShell):**
     ```powershell
     python -m venv .venv
     .\.venv\Scripts\Activate.ps1
     ```
   - **macOS / Linux:**
     ```bash
     python3 -m venv .venv
     source .venv/bin/activate
     ```

3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` in `backend/.env` (required for `POST /api/analyze`), and optionally set `CHROME_EXTENSION_ID` when integrating with the Chrome extension.

## Running the Server

Start the FastAPI development server at `http://127.0.0.1:8000`:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

## Endpoints

- `GET /` — Welcome message
- `GET /health` — Health check (`{"status": "healthy"}`)
- `GET /api/transcript/{video_id}` — Extract structured YouTube transcript (language, caption type, full text, timestamped segments)
- `POST /api/analyze` — Analyze a YouTube video (`video_id`, `title`, `channel_name`) using Gemini Flash and return structured clickbait verdict JSON
- `GET /docs` — Interactive Swagger UI documentation
