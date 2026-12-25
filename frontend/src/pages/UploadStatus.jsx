import { useCallback, useEffect, useMemo, useState } from "react";
import { listLessons, prepareLessonAssets } from "../api/client";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleString();
}

// Dedicated Lesson Updater view showing upload status and offline-pack readiness per course.
export default function UploadStatus({ lastUploadResult = null, onOpenLesson }) {
  const [lessons, setLessons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [preparingId, setPreparingId] = useState(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const items = await listLessons();
      setLessons(Array.isArray(items) ? items : []);
    } catch (err) {
      setError(err.message || "Could not load upload status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function handlePrepare(lessonId, title) {
    setPreparingId(lessonId);
    setError("");
    setNotice("");
    try {
      const res = await prepareLessonAssets(lessonId, 10);
      setNotice(
        `"${title}" updated: Summary ${res.summary_ready ? "ready" : "pending"}, Quiz (${res.quiz_question_count} questions), FAQ ${res.faq_ready ? "ready" : "pending"}.`
      );
      await loadStatus();
    } catch (err) {
      setError(err.message || "Could not prepare offline pack.");
    } finally {
      setPreparingId(null);
    }
  }

  const enriched = useMemo(
    () =>
      lessons.map((lesson) => {
        const hasSummary = Boolean(lesson.has_summary);
        const hasQuiz = Boolean(lesson.has_quiz);
        const hasFaq = Boolean(lesson.has_faq);
        const ready = hasSummary && hasQuiz && hasFaq;
        return { ...lesson, hasSummary, hasQuiz, hasFaq, ready };
      }),
    [lessons]
  );

  const counts = useMemo(() => {
    const total = enriched.length;
    const ready = enriched.filter((l) => l.ready).length;
    const pending = total - ready;
    return { total, ready, pending };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((item) => {
      if (filter === "ready" && !item.ready) return false;
      if (filter === "pending" && item.ready) return false;
      if (!q) return true;
      return String(item.title || "").toLowerCase().includes(q);
    });
  }, [enriched, filter, search]);

  return (
    <div>
      {lastUploadResult && (
        <section className="card updater-card">
          <div className="role-header">
            <span className="badge-pill cached">Latest Upload Status</span>
          </div>
          <h3 className="subsection-heading" style={{ marginBottom: "8px" }}>
            {lastUploadResult.title}
          </h3>
          <div className="chips-wrap">
            <span
              className={`badge-pill ${
                lastUploadResult.summary_ready ? "cached" : "offline-sync-pill"
              }`}
            >
              Summary: {lastUploadResult.summary_ready ? "Ready ✓" : "Pending"}
            </span>
            <span
              className={`badge-pill ${
                lastUploadResult.quiz_id ? "cached" : "offline-sync-pill"
              }`}
            >
              Quiz:{" "}
              {lastUploadResult.quiz_id
                ? `${lastUploadResult.quiz_question_count} Questions Ready ✓`
                : "Pending"}
            </span>
            <span
              className={`badge-pill ${
                lastUploadResult.faq_ready ? "cached" : "offline-sync-pill"
              }`}
            >
              FAQ: {lastUploadResult.faq_ready ? "Ready ✓" : "Pending"}
            </span>
          </div>
          {Array.isArray(lastUploadResult.warnings) &&
            lastUploadResult.warnings.length > 0 && (
              <ul className="helper-text" style={{ marginTop: "8px" }}>
                {lastUploadResult.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
        </section>
      )}

      <section className="card updater-card">
        <div className="lesson-item-header wrap-toolbar" style={{ marginBottom: "10px" }}>
          <div>
            <h2 className="section-title" style={{ marginBottom: "2px" }}>
              Upload Status
            </h2>
            <p className="section-subtitle" style={{ marginBottom: 0 }}>
              Track processing and offline-pack readiness for every uploaded
              course and lesson.
            </p>
          </div>
          <button
            type="button"
            className="secondary-btn small-btn"
            disabled={loading}
            onClick={loadStatus}
          >
            Refresh Status
          </button>
        </div>

        <div className="stats-grid status-summary-grid">
          <div className="stat-box">
            <span className="stat-value">{counts.total}</span>
            <span className="stat-label">Total Lessons</span>
          </div>
          <div className="stat-box">
            <span className="stat-value" style={{ color: "var(--success)" }}>
              {counts.ready}
            </span>
            <span className="stat-label">Fully Ready</span>
          </div>
          <div className="stat-box">
            <span className="stat-value" style={{ color: "#b45309" }}>
              {counts.pending}
            </span>
            <span className="stat-label">Needs Prep</span>
          </div>
        </div>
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

      <section className="card">
        <div className="filter-bar">
          <input
            type="search"
            className="text-input"
            placeholder="Search uploaded lessons..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search uploaded lessons"
          />
          <select
            className="text-input select-input"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter upload status"
          >
            <option value="all">Status: All ({counts.total})</option>
            <option value="ready">Status: Fully Ready ({counts.ready})</option>
            <option value="pending">Status: Needs Prep ({counts.pending})</option>
          </select>
        </div>

        {loading && (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Loading upload status...</span>
          </div>
        )}

        {!loading && filtered.length === 0 && (
          <p className="helper-text">
            {lessons.length === 0
              ? "No lessons uploaded yet. Go to Courses & Manage Lessons to upload your first lesson."
              : "No lessons match the selected filter."}
          </p>
        )}

        {!loading && filtered.length > 0 && (
          <div className="topic-grid">
            {filtered.map((item) => (
              <article key={item.id} className="topic-card status-row-card">
                <div className="lesson-item-header wrap-toolbar">
                  <div>
                    <strong className="lesson-item-title">{item.title}</strong>
                    <p className="helper-text" style={{ marginTop: "2px" }}>
                      {String(item.source_type || "text").toUpperCase()} ·{" "}
                      {item.chunk_count}{" "}
                      {item.chunk_count === 1 ? "section" : "sections"} ·{" "}
                      Uploaded {formatDate(item.created_at)}
                    </p>
                  </div>
                  <span
                    className={`badge-pill ${
                      item.ready ? "cached" : "offline-sync-pill"
                    }`}
                  >
                    {item.ready ? "Fully Ready ✓" : "Needs Prep"}
                  </span>
                </div>

                <div className="chips-wrap" style={{ marginTop: "10px" }}>
                  <span
                    className={`status-tag ${
                      item.hasSummary ? "strong" : "improving"
                    }`}
                  >
                    Summary: {item.hasSummary ? "Ready" : "Pending"}
                  </span>
                  <span
                    className={`status-tag ${
                      item.hasQuiz ? "strong" : "improving"
                    }`}
                  >
                    Quiz: {item.hasQuiz ? "Ready" : "Pending"}
                  </span>
                  <span
                    className={`status-tag ${
                      item.hasFaq ? "strong" : "improving"
                    }`}
                  >
                    FAQ: {item.hasFaq ? "Ready" : "Pending"}
                  </span>
                </div>

                <div className="inline-actions" style={{ marginTop: "12px" }}>
                  {!item.ready && (
                    <button
                      type="button"
                      className="secondary-btn small-btn"
                      disabled={preparingId === item.id}
                      onClick={() => handlePrepare(item.id, item.title)}
                    >
                      {preparingId === item.id
                        ? "Preparing..."
                        : "Prepare Missing Assets"}
                    </button>
                  )}
                  {onOpenLesson && (
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => onOpenLesson(item)}
                    >
                      View Lesson →
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
