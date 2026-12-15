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
- 📄 **Lesson Summarizer:** upload a PDF, image, or text
- 📝 **Smart Quiz:** topic-tagged questions from the lesson
- 🎯 **Personalized Suggestions:** weak, improving, and strong topic plans
- 💬 **Doubt Clarifier:** simple explanations with "Explain simpler"
- 🌟 **Encouragement Engine:** streaks, badges, progress-based messages
- 📴 **Offline-First:** PWA with local storage and background sync

## Modules
1. **Module 1: Upload & Processing (`lessons.py`)** — Upload PDFs, images (OCR), or text notes and split them into topic chunks.
2. **Module 2: Summarizer (`summary.py`)** — Generate concise, student-friendly summaries for offline reading.
3. **Module 3: Quiz Generator (`quiz.py`)** — Create topic-aligned quizzes that work seamlessly online and offline.
4. **Module 4: Score Analyzer & Suggestions (`analysis.py`)** — Classify topics as weak, improving, or strong with targeted study suggestions.
5. **Module 5: Doubt Chatbot (`doubts.py`)** — Context-aware AI tutor that answers doubts and queues offline questions for sync.
6. **Module 6: Encouragement Engine (`encouragement.py`)** — Rule-based and AI-crafted motivational messages, streaks, and badges.
7. **Module 7: Progress Dashboard (`dashboard.py`)** — Track overall mastery, study streaks, and lesson progress.

## Tech Stack
React (PWA) · FastAPI · SQLite/IndexedDB · LLM API · PyMuPDF · Tesseract

## Getting Started
1. Copy `.env.example` to `.env` and set your `GEMINI_API_KEY`.
2. Follow [scripts/setup.md](scripts/setup.md) to set up the backend and frontend.
