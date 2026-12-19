-- Idempotent PostgreSQL schema for PocketGuru on Supabase.

CREATE TABLE IF NOT EXISTS lessons (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL,
    content TEXT NOT NULL,
    chunks JSONB NOT NULL,
    chunk_count INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
    answers JSONB NOT NULL,
    score DOUBLE PRECISION NOT NULL,
    total_questions INTEGER NOT NULL,
    topic_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS doubts (
    id SERIAL PRIMARY KEY,
    client_uuid TEXT NOT NULL UNIQUE,
    lesson_id INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
    question TEXT NOT NULL,
    answer JSONB NOT NULL,
    simpler_answer JSONB,
    mode TEXT NOT NULL DEFAULT 'normal',
    helpful BOOLEAN,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
    earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (badge_name, lesson_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_badges_global_name
    ON badges (badge_name)
    WHERE lesson_id IS NULL;

CREATE TABLE IF NOT EXISTS activity_days (
    id SERIAL PRIMARY KEY,
    activity_date DATE NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
