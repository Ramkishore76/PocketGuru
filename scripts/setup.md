<!-- Setup steps for the PocketGuru backend (FastAPI) and frontend (Vite React PWA) -->

# PocketGuru Setup Guide

## 1. Environment Variables
Copy `.env.example` to `.env` in the `pocketguru/` root directory and configure:
- `GEMINI_API_KEY`: your Google Gemini API key
- `GEMINI_MODEL`: optional (defaults to `gemini-3.5-flash-lite`)
- `DATABASE_URL`: PostgreSQL connection string (Supabase)

## 2. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install --upgrade pip
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Backend API & interactive docs:
- Health check: `http://127.0.0.1:8000/health`
- Swagger docs: `http://127.0.0.1:8000/docs`

## 3. Frontend (React + Vite PWA)

```bash
cd frontend
npm install
npm run dev
```

Frontend portals:
- Student Login: `http://localhost:5173/student-login`
- Lesson Updater Login: `http://localhost:5173/updater-login`

## 4. Tests & Build

```bash
# Backend tests (from backend/)
pytest -v

# Frontend tests & production build (from frontend/)
npm test
npm run build
```
