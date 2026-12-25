import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteLesson,
  listLessons,
  prepareLessonAssets,
  uploadLesson,
} from "../api/client";
import { FeatureIcon, SearchIcon } from "../components/Icons";

// Dedicated modern Lesson Updater Home Dashboard.
// Strictly shows only: Courses / Manage Lessons, Upload Status, and Student History.
export default function UpdaterHome({
  updaterName = "Lesson Updater",
  onLessonReady,
  onOpenStatus,
  onOpenHistory,
}) {
  const [mode, setMode] = useState("file");
  const [title, setTitle] = useState("");
  const [numQuestions, setNumQuestions] = useState(10);
  const [selectedFile, setSelectedFile] = useState(null);
  const [pastedText, setPastedText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const [lessons, setLessons] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const loadLessons = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = await listLessons();
      setLessons(Array.isArray(items) ? items : []);
    } catch (err) {
      setError(err.message || "Could not load published courses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLessons();
  }, [loadLessons]);

  const statusCounts = useMemo(() => {
    const total = lessons.length;
    const ready = lessons.filter(
      (l) => l.has_summary && l.has_quiz && l.has_faq
    ).length;
    return { total, ready, pending: total - ready };
  }, [lessons]);

  const filteredLessons = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return lessons;
    return lessons.filter(
      (l) =>
        String(l.title || "").toLowerCase().includes(q) ||
        String(l.preview || "").toLowerCase().includes(q)
    );
  }, [lessons, search]);

  async function handleSubmit(event) {
    event.preventDefault();
    setUploadError("");
    setNotice("");

    if (mode === "file") {
      if (!selectedFile) {
        setUploadError("Please choose a PDF, image (PNG/JPG), or TXT file.");
        return;
      }
      if (selectedFile.size === 0) {
        setUploadError("The selected file is empty.");
        return;
      }
    } else {
      const trimmed = pastedText.trim();
      if (trimmed.length < 50) {
        setUploadError(
          `Please paste at least 50 characters (currently ${trimmed.length}).`
        );
        return;
      }
    }

    setUploading(true);
    try {
      const result = await uploadLesson({
        file: mode === "file" ? selectedFile : null,
        text: mode === "text" ? pastedText : null,
        title,
        numQuestions,
        prepareOffline: true,
      });
      setTitle("");
      setSelectedFile(null);
      setPastedText("");
      setNotice(
        `Uploaded "${result.title}" — Summary ${
          result.summary_ready ? "ready" : "pending"
        }, Quiz (${result.quiz_question_count} questions), FAQ ${
          result.faq_ready ? "ready" : "pending"
        }.`
      );
      await loadLessons();
      if (onLessonReady) {
        onLessonReady({
          id: result.lesson_id,
          title: result.title,
          chunk_count: result.chunk_count,
          preview: result.preview,
          source_type: result.source_type,
          has_summary: result.summary_ready,
          has_quiz: Boolean(result.quiz_id),
          has_faq: result.faq_ready,
          prepSummary: {
            summaryReady: result.summary_ready,
            quizQuestionCount: result.quiz_question_count,
            faqReady: result.faq_ready,
            warnings: result.warnings || [],
          },
        });
      }
    } catch (err) {
      setUploadError(err.message || "Could not upload lesson.");
    } finally {
      setUploading(false);
    }
  }

  async function handlePrepare(lessonId, lessonTitle) {
    setBusyId(lessonId);
    setError("");
    setNotice("");
    try {
      const res = await prepareLessonAssets(lessonId, numQuestions);
      setNotice(
        `Prepared "${lessonTitle}": Summary ${
          res.summary_ready ? "ready" : "pending"
        }, Quiz (${res.quiz_question_count} Qs), FAQ ${
          res.faq_ready ? "ready" : "pending"
        }.`
      );
      await loadLessons();
    } catch (err) {
      setError(err.message || "Could not prepare lesson assets.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(lessonId) {
    setBusyId(lessonId);
    setError("");
    try {
      await deleteLesson(lessonId);
      setLessons((prev) => prev.filter((item) => item.id !== lessonId));
      setConfirmDeleteId(null);
      setNotice("Lesson deleted successfully.");
    } catch (err) {
      setError(err.message || "Could not delete lesson.");
    } finally {
      setBusyId(null);
    }
  }

  const scrollToManage = () => {
    const el = document.getElementById("updater-manage-grid");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="upd-dashboard">
      {/* Modern Hero Welcome Banner */}
      <section className="upd-hero">
        <div className="upd-hero-content">
          <span className="upd-eyebrow">Lesson Updater Workspace</span>
          <h1 className="upd-hero-title">
            Welcome back, {updaterName}
          </h1>
          <p className="upd-hero-sub">
            Manage courses &amp; lessons, monitor upload preparation status, and
            review student learning history in one clean workspace.
          </p>
        </div>
        <div className="upd-hero-actions">
          <button
            type="button"
            className="ed-btn ed-btn-white"
            onClick={scrollToManage}
          >
            + Upload Lesson
          </button>
          <button
            type="button"
            className="upd-hero-outline-btn"
            onClick={onOpenStatus}
          >
            Upload Status
          </button>
          <button
            type="button"
            className="upd-hero-outline-btn"
            onClick={onOpenHistory}
          >
            Student History
          </button>
        </div>
      </section>

      {/* 3 Focused Module Cards */}
      <section className="upd-module-grid" aria-label="Updater modules">
        <button
          type="button"
          className="upd-module-card"
          onClick={scrollToManage}
        >
          <div className="ed-feature-icon tone-blue">
            <FeatureIcon name="expert" size={24} />
          </div>
          <h3>Courses &amp; Manage Lessons</h3>
          <p>
            Upload PDFs or lesson text, prepare quizzes automatically, preview,
            and delete lessons.
          </p>
          <span className="upd-module-meta">
            {statusCounts.total}{" "}
            {statusCounts.total === 1 ? "lesson" : "lessons"} published →
          </span>
        </button>

        <button
          type="button"
          className="upd-module-card"
          onClick={onOpenStatus}
        >
          <div className="ed-feature-icon tone-purple">
            <FeatureIcon name="interactive" size={24} />
          </div>
          <h3>Upload Status</h3>
          <p>
            Check summary, quiz, and offline FAQ readiness for every uploaded
            lesson and re-run prep.
          </p>
          <span className="upd-module-meta">
            {statusCounts.ready} ready · {statusCounts.pending} pending →
          </span>
        </button>

        <button
          type="button"
          className="upd-module-card"
          onClick={onOpenHistory}
        >
          <div className="ed-feature-icon tone-teal">
            <FeatureIcon name="progress" size={24} />
          </div>
          <h3>Student History</h3>
          <p>
            Search students, inspect quiz scores and doubts, export CSV/JSON,
            and manage records.
          </p>
          <span className="upd-module-meta">Manage student records →</span>
        </button>
      </section>

      {notice && (
        <div className="alert-success" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      {/* Wide 2-Column Workspace: Upload + Manage Courses */}
      <section id="updater-manage-grid" className="upd-workspace-grid">
        <div className="card upd-panel">
          <h2 className="section-title">Upload New Lesson</h2>
          <p className="section-subtitle">
            Automatically prepares the summary, quiz, and offline FAQs at upload
            time.
          </p>

          <div
            className="segmented-control"
            role="tablist"
            aria-label="Upload method"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "file"}
              className={`segment-btn ${mode === "file" ? "active" : ""}`}
              onClick={() => {
                setMode("file");
                setUploadError("");
              }}
            >
              Upload File
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "text"}
              className={`segment-btn ${mode === "text" ? "active" : ""}`}
              onClick={() => {
                setMode("text");
                setUploadError("");
              }}
            >
              Paste Text
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="form-field">
              <label className="field-label" htmlFor="upd-lesson-title">
                Course / Lesson Title
              </label>
              <input
                id="upd-lesson-title"
                type="text"
                className="text-input"
                placeholder="e.g., Computer Networks Unit 1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={uploading}
              />
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="upd-quiz-count">
                Quiz Questions to Prepare
              </label>
              <select
                id="upd-quiz-count"
                className="text-input"
                value={numQuestions}
                onChange={(e) => setNumQuestions(Number(e.target.value))}
                disabled={uploading}
              >
                <option value={5}>5 questions (fastest)</option>
                <option value={10}>10 questions (recommended)</option>
                <option value={15}>15 questions</option>
                <option value={20}>20 questions</option>
              </select>
            </div>

            {mode === "file" ? (
              <div className="form-field">
                <label className="field-label" htmlFor="upd-lesson-file">
                  Lesson File (PDF or TXT)
                </label>
                <label className="file-dropzone" htmlFor="upd-lesson-file">
                  <input
                    id="upd-lesson-file"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.txt,.md"
                    className="file-input-hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const file = e.target.files && e.target.files[0];
                      setSelectedFile(file || null);
                      setUploadError("");
                    }}
                  />
                  <strong>
                    {selectedFile ? selectedFile.name : "Click to select a file"}
                  </strong>
                  <span className="helper-text">
                    Supports PDF, TXT (or PNG/JPG locally)
                  </span>
                </label>
              </div>
            ) : (
              <div className="form-field">
                <label className="field-label" htmlFor="upd-lesson-text">
                  Lesson Content
                </label>
                <textarea
                  id="upd-lesson-text"
                  className="text-area"
                  placeholder="Paste chapter notes here (at least 50 characters)..."
                  value={pastedText}
                  onChange={(e) => {
                    setPastedText(e.target.value);
                    if (uploadError) setUploadError("");
                  }}
                  disabled={uploading}
                />
                <p className="helper-text">
                  {pastedText.trim().length} / 50 minimum characters
                </p>
              </div>
            )}

            {uploadError && (
              <div className="alert-error" role="alert">
                {uploadError}
              </div>
            )}

            <button
              type="submit"
              className="ed-btn ed-btn-primary ed-btn-lg full-width"
              disabled={uploading}
            >
              {uploading && <span className="spinner" aria-hidden="true" />}
              {uploading
                ? "Preparing Summary, Quiz & FAQ..."
                : "Upload & Prepare Lesson"}
            </button>
          </form>
        </div>

        <div className="card upd-panel">
          <div
            className="lesson-item-header wrap-toolbar"
            style={{ marginBottom: "12px" }}
          >
            <div>
              <h2 className="section-title" style={{ marginBottom: "2px" }}>
                Courses &amp; Manage Lessons
              </h2>
              <p className="section-subtitle" style={{ marginBottom: 0 }}>
                Preview, prepare missing assets, or delete published lessons.
              </p>
            </div>
            <span className="badge-pill updater-pill">
              {lessons.length} total
            </span>
          </div>

          <div className="upd-search-wrap">
            <SearchIcon size={16} />
            <input
              type="search"
              placeholder="Search lessons..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search published lessons"
            />
          </div>

          {loading ? (
            <div className="loading-box" role="status">
              <span className="spinner" aria-hidden="true" />
              <span>Loading published courses...</span>
            </div>
          ) : filteredLessons.length === 0 ? (
            <p className="helper-text">
              {lessons.length === 0
                ? "No lessons uploaded yet. Add your first course on the left!"
                : `No lessons match "${search}".`}
            </p>
          ) : (
            <div className="upd-lesson-list">
              {filteredLessons.map((lesson) => {
                const fullyReady = Boolean(
                  lesson.has_summary && lesson.has_quiz && lesson.has_faq
                );
                return (
                  <article key={lesson.id} className="upd-lesson-item">
                    <div className="lesson-item-header wrap-toolbar">
                      <strong className="lesson-item-title">
                        {lesson.title}
                      </strong>
                      <span
                        className={`badge-pill ${
                          fullyReady ? "cached" : "offline-sync-pill"
                        }`}
                      >
                        {fullyReady ? "Ready ✓" : "Needs Prep"}
                      </span>
                    </div>

                    <p className="lesson-item-preview">{lesson.preview}</p>

                    <div className="chips-wrap" style={{ margin: "8px 0" }}>
                      <span
                        className={`status-tag ${
                          lesson.has_summary ? "strong" : "improving"
                        }`}
                      >
                        Summary
                      </span>
                      <span
                        className={`status-tag ${
                          lesson.has_quiz ? "strong" : "improving"
                        }`}
                      >
                        Quiz
                      </span>
                      <span
                        className={`status-tag ${
                          lesson.has_faq ? "strong" : "improving"
                        }`}
                      >
                        FAQ
                      </span>
                    </div>

                    <div className="inline-actions">
                      <button
                        type="button"
                        className="secondary-btn small-btn"
                        onClick={() => onLessonReady && onLessonReady(lesson)}
                      >
                        Open
                      </button>
                      {!fullyReady && (
                        <button
                          type="button"
                          className="secondary-btn small-btn"
                          disabled={busyId === lesson.id}
                          onClick={() => handlePrepare(lesson.id, lesson.title)}
                        >
                          {busyId === lesson.id ? "Preparing..." : "Prepare"}
                        </button>
                      )}
                      {confirmDeleteId === lesson.id ? (
                        <>
                          <button
                            type="button"
                            className="danger-btn small-btn"
                            disabled={busyId === lesson.id}
                            onClick={() => handleDelete(lesson.id)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="secondary-btn small-btn"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="danger-outline-btn small-btn"
                          onClick={() => setConfirmDeleteId(lesson.id)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
