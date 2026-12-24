-- Idempotent PostgreSQL schema for PocketGuru on Supabase.

CREATE TABLE IF NOT EXISTS pg_users (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('updater', 'student')),
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES pg_users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
);

CREATE TABLE IF NOT EXISTS lessons (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL,
    content TEXT NOT NULL,
    chunks JSONB NOT NULL,
    chunk_count INTEGER NOT NULL,
    uploaded_by INTEGER REFERENCES pg_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE lessons
    ADD COLUMN IF NOT EXISTS uploaded_by INTEGER REFERENCES pg_users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS summaries (
    id SERIAL PRIMARY KEY,
    lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    length TEXT NOT NULL DEFAULT 'short',
    summary_data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (lesson_id, length)
);

CREATE TABLE IF NOT EXISTS quizzes (
    id SERIAL PRIMARY KEY,
    lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    difficulty TEXT NOT NULL DEFAULT 'mixed',
    questions JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attempts (
    id SERIAL PRIMARY KEY,
    client_uuid TEXT NOT NULL UNIQUE,
    quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    student_id INTEGER REFERENCES pg_users(id) ON DELETE CASCADE,
    answers JSONB NOT NULL,
    score DOUBLE PRECISION NOT NULL,
    total_questions INTEGER NOT NULL,
    topic_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE attempts
    ADD COLUMN IF NOT EXISTS student_id INTEGER REFERENCES pg_users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_attempts_student_id
    ON attempts (student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS doubts (
    id SERIAL PRIMARY KEY,
    client_uuid TEXT NOT NULL UNIQUE,
    lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
    student_id INTEGER REFERENCES pg_users(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer JSONB NOT NULL,
    simpler_answer JSONB,
    mode TEXT NOT NULL DEFAULT 'normal',
    helpful BOOLEAN,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE doubts
    ADD COLUMN IF NOT EXISTS student_id INTEGER REFERENCES pg_users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_doubts_student_id
    ON doubts (student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lesson_faqs (
    id SERIAL PRIMARY KEY,
    lesson_id INTEGER NOT NULL UNIQUE REFERENCES lessons(id) ON DELETE CASCADE,
    faqs JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS badges (
    id SERIAL PRIMARY KEY,
    badge_name TEXT NOT NULL,
    lesson_id INTEGER REFERENCES lessons(id) ON DELETE CASCADE,
    student_id INTEGER REFERENCES pg_users(id) ON DELETE CASCADE,
    earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (badge_name, lesson_id)
);

ALTER TABLE badges
    ADD COLUMN IF NOT EXISTS student_id INTEGER REFERENCES pg_users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_badges_global_name
    ON badges (badge_name)
    WHERE lesson_id IS NULL AND student_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_badges_student_lesson
    ON badges (student_id, badge_name, COALESCE(lesson_id, -1))
    WHERE student_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS activity_days (
    id SERIAL PRIMARY KEY,
    activity_date DATE NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_activity_days (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES pg_users(id) ON DELETE CASCADE,
    activity_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, activity_date)
);

CREATE TABLE IF NOT EXISTS student_history (
    id SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES pg_users(id) ON DELETE CASCADE,
    lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
    activity_type TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_history_student_id
    ON student_history (student_id, created_at DESC, id DESC);
