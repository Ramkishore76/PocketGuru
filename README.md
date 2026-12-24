![PocketGuru Social Preview](docs/images/pocketguru-social-preview.png)
# PocketGuru 🎓
*A tutor in every student's pocket, with or without internet.*

An offline-first smart learning companion that helps students understand
lessons, clear doubts, and improve through personalized quiz feedback.

## The Problem
Students in low-connectivity areas face weak internet, limited teacher
access, and learning apps that assume constant connectivity.

## Our Solution
Connect once, learn many times. PocketGuru uses the internet briefly to
prepare lesson content, then works offline.

## Features
- 🔐 **Separate Role Logins:** dedicated **Student Login** (`/student-login`) and **Lesson Updater Login** (`/updater-login`) portals with salted PBKDF2 password hashing and token sessions
- 📊 **Per-Student History Management:** stores quiz attempts, topic mastery, doubts, streaks, badges, and activity timelines for every student; Lesson Updaters can search, sort, inspect, export (CSV/JSON), remove individual records, clear history, or delete student accounts
- 📄 **Lesson Summarizer:** upload a PDF, image (OCR), or text (Lesson Updaters only) and read short or detailed summaries
- 📝 **Smart Quiz:** topic-tagged questions from the lesson (works online & offline)
- 🎯 **Personalized Suggestions:** weak, improving, and strong topic plans
- 💬 **Doubt Clarifier:** simple explanations with "Explain simpler" and offline FAQs
- 🌟 **Encouragement Engine:** streaks, badges, progress-based messages
- 📴 **Offline-First:** PWA with IndexedDB storage and automatic background sync

## Modules
1. **Authentication (`routers/auth.py`, `services/auth.py`)** — Separate registration/login for Students and Lesson Updaters with role-enforcement checks.
2. **Student History (`routers/students.py`)** — Per-student history storage, search, filtering, individual record deletion, history reset, and account removal.
3. **Upload & Processing (`routers/lessons.py`)** — Upload PDFs, images (OCR), or text notes and split them into topic chunks (updaters only).
4. **Summarizer (`routers/summary.py`)** — Generate concise, student-friendly summaries for offline reading and record student views.
5. **Quiz Generator (`routers/quiz.py`)** — Create topic-aligned quizzes that work seamlessly online and offline.
6. **Score Analyzer & Suggestions (`routers/analysis.py`)** — Classify topics as weak, improving, or strong with targeted study suggestions.
7. **Doubt Chatbot (`routers/doubts.py`)** — Context-aware AI tutor that answers doubts, saves student doubt history, and queues offline questions for sync.
8. **Encouragement Engine (`routers/encouragement.py`)** — Rule-based and AI-crafted motivational messages, streaks, and badges.

## Tech Stack
React (Vite PWA) · FastAPI · PostgreSQL (Supabase) + psycopg 3 · IndexedDB · Google Gemini API · PyMuPDF · Tesseract

## Getting Started
1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY`, `GEMINI_MODEL` (optional), and `DATABASE_URL`.
2. Follow [scripts/setup.md](scripts/setup.md) to install all requirements and run both the backend and frontend servers.
