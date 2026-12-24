import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clearStudentHistory,
  deleteStudentAccount,
  deleteStudentAttempt,
  deleteStudentDoubt,
  deleteStudentTimelineEvent,
  getAllStudentsHistory,
  getMyStudentHistory,
  getStudentHistoryById,
} from "../api/client";
import BadgeList from "../components/BadgeList";

function formatDate(dateStr) {
  if (!dateStr) return "Never";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleString();
}

function formatActivityLabel(activityType) {
  switch (activityType) {
    case "quiz_submitted":
      return "Quiz Completed";
    case "doubt_asked":
      return "Doubt Asked";
    case "summary_viewed":
      return "Summary Viewed";
    default:
      return activityType;
  }
}

function csvEscape(value) {
  const str = value == null ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Displays and manages either a student's own history or a Lesson Updater's
// full view of every student's learning history.
export default function StudentHistory({ role }) {
  const isUpdater = role === "updater";
  const [studentsList, setStudentsList] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [confirmAction, setConfirmAction] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (isUpdater) {
        if (selectedStudentId !== null) {
          const detail = await getStudentHistoryById(selectedStudentId);
          setHistory(detail);
        } else {
          const list = await getAllStudentsHistory();
          setStudentsList(Array.isArray(list) ? list : []);
          setHistory(null);
        }
      } else {
        const myData = await getMyStudentHistory();
        setHistory(myData);
      }
    } catch (err) {
      setError(err.message || "Could not load student history.");
    } finally {
      setLoading(false);
    }
  }, [isUpdater, selectedStudentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = studentsList.filter((stu) => {
      if (!q) return true;
      return (
        String(stu.full_name || "").toLowerCase().includes(q) ||
        String(stu.username || "").toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sortBy === "score_desc") {
      sorted.sort((a, b) => Number(b.average_score) - Number(a.average_score));
    } else if (sortBy === "score_asc") {
      sorted.sort((a, b) => Number(a.average_score) - Number(b.average_score));
    } else if (sortBy === "quizzes") {
      sorted.sort((a, b) => Number(b.total_quizzes) - Number(a.total_quizzes));
    } else if (sortBy === "name") {
      sorted.sort((a, b) =>
        String(a.full_name || "").localeCompare(String(b.full_name || ""))
      );
    } else {
      sorted.sort((a, b) =>
        String(b.last_active || "").localeCompare(String(a.last_active || ""))
      );
    }
    return sorted;
  }, [studentsList, search, sortBy]);

  const overviewTotals = useMemo(() => {
    const totalStudents = studentsList.length;
    const totalQuizzes = studentsList.reduce(
      (sum, s) => sum + Number(s.total_quizzes || 0),
      0
    );
    const totalDoubts = studentsList.reduce(
      (sum, s) => sum + Number(s.total_doubts || 0),
      0
    );
    const activeScores = studentsList
      .filter((s) => Number(s.total_quizzes || 0) > 0)
      .map((s) => Number(s.average_score || 0));
    const avgScore = activeScores.length
      ? Math.round(
          (activeScores.reduce((a, b) => a + b, 0) / activeScores.length) * 10
        ) / 10
      : 0;
    return { totalStudents, totalQuizzes, totalDoubts, avgScore };
  }, [studentsList]);

  async function handleDeleteAttempt(attemptId) {
    if (!history) return;
    const studentId = history.student.id;
    setBusyKey(`attempt-${attemptId}`);
    setError("");
    setNotice("");
    try {
      await deleteStudentAttempt(studentId, attemptId);
      setConfirmAction(null);
      setNotice("Quiz attempt removed from history.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not delete quiz attempt.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleDeleteDoubt(doubtId) {
    if (!history) return;
    const studentId = history.student.id;
    setBusyKey(`doubt-${doubtId}`);
    setError("");
    setNotice("");
    try {
      await deleteStudentDoubt(studentId, doubtId);
      setConfirmAction(null);
      setNotice("Doubt record removed from history.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not delete doubt record.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleDeleteTimelineEvent(eventId) {
    if (!history) return;
    const studentId = history.student.id;
    setBusyKey(`event-${eventId}`);
    setError("");
    setNotice("");
    try {
      await deleteStudentTimelineEvent(studentId, eventId);
      setNotice("Activity entry removed.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not delete activity entry.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleClearHistory() {
    if (!history) return;
    const studentId = history.student.id;
    setBusyKey("clear-all");
    setError("");
    setNotice("");
    try {
      const res = await clearStudentHistory(studentId);
      setConfirmAction(null);
      setNotice(
        `Cleared ${res.attempts_deleted} quizzes, ${res.doubts_deleted} doubts, and ${res.timeline_deleted} activity entries.`
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Could not clear student history.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleDeleteStudentAccount() {
    if (!history) return;
    const studentId = history.student.id;
    const studentName = history.student.full_name;
    setBusyKey("delete-student");
    setError("");
    setNotice("");
    try {
      await deleteStudentAccount(studentId);
      setConfirmAction(null);
      setSelectedStudentId(null);
      setHistory(null);
      setNotice(`Removed student account "${studentName}" and all history.`);
    } catch (err) {
      setError(err.message || "Could not delete student account.");
    } finally {
      setBusyKey("");
    }
  }

  function exportOverviewCsv() {
    const header = [
      "ID",
      "Full Name",
      "Username",
      "Total Quizzes",
      "Average Score (%)",
      "Total Doubts",
      "Streak (Days)",
      "Last Active",
    ].join(",");
    const rows = filteredStudents.map((s) =>
      [
        s.id,
        s.full_name,
        s.username,
        s.total_quizzes,
        s.average_score,
        s.total_doubts,
        s.streak_days,
        s.last_active || "",
      ]
        .map(csvEscape)
        .join(",")
    );
    downloadFile(
      "pocketguru_students_overview.csv",
      [header, ...rows].join("\n"),
      "text/csv;charset=utf-8;"
    );
  }

  function exportStudentJson() {
    if (!history) return;
    const safeUser = history.student.username.replace(/[^a-z0-9_-]/gi, "_");
    downloadFile(
      `pocketguru_history_${safeUser}.json`,
      JSON.stringify(history, null, 2),
      "application/json;charset=utf-8;"
    );
  }

  function exportStudentCsv() {
    if (!history) return;
    const safeUser = history.student.username.replace(/[^a-z0-9_-]/gi, "_");
    const header = [
      "Type",
      "Lesson",
      "Date",
      "Score / Mode",
      "Details",
    ].join(",");
    const attemptRows = (history.attempts || []).map((a) =>
      [
        "Quiz Attempt",
        a.lesson_title,
        a.date,
        `${a.score}%`,
        Object.entries(a.topic_scores || {})
          .map(([topic, info]) => `${topic}: ${info.score}%`)
          .join("; "),
      ]
        .map(csvEscape)
        .join(",")
    );
    const doubtRows = (history.doubts || []).map((d) =>
      ["Doubt", d.lesson_title || "", d.date, d.mode, d.question]
        .map(csvEscape)
        .join(",")
    );
    const timelineRows = (history.timeline || []).map((ev) =>
      [
        formatActivityLabel(ev.activity_type),
        ev.lesson_title || "",
        ev.created_at,
        "",
        JSON.stringify(ev.details || {}),
      ]
        .map(csvEscape)
        .join(",")
    );
    downloadFile(
      `pocketguru_history_${safeUser}.csv`,
      [header, ...attemptRows, ...doubtRows, ...timelineRows].join("\n"),
      "text/csv;charset=utf-8;"
    );
  }

  if (loading) {
    return (
      <div className="loading-box" role="status">
        <span className="spinner" aria-hidden="true" />
        <span>Loading history...</span>
      </div>
    );
  }

  if (error && !history && studentsList.length === 0) {
    return (
      <section className="card">
        <div className="alert-error" role="alert">
          {error}
        </div>
        <button type="button" className="primary-btn" onClick={loadData}>
          Retry
        </button>
      </section>
    );
  }

  // Updater overview of all students
  if (isUpdater && selectedStudentId === null) {
    return (
      <div>
        <section className="card updater-card">
          <div className="lesson-item-header" style={{ marginBottom: "8px" }}>
            <div>
              <h2 className="section-title" style={{ marginBottom: "2px" }}>
                All Students&apos; History
              </h2>
              <p className="section-subtitle" style={{ marginBottom: 0 }}>
                Search, inspect, export, and manage every student&apos;s learning records.
              </p>
            </div>
            <button
              type="button"
              className="secondary-btn small-btn"
              onClick={loadData}
            >
              Refresh
            </button>
          </div>

          <div className="stats-grid" style={{ marginTop: "14px" }}>
            <div className="stat-box">
              <span className="stat-value">{overviewTotals.totalStudents}</span>
              <span className="stat-label">Students</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{overviewTotals.totalQuizzes}</span>
              <span className="stat-label">Quizzes</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{overviewTotals.avgScore}%</span>
              <span className="stat-label">Class Avg</span>
            </div>
            <div className="stat-box">
              <span className="stat-value">{overviewTotals.totalDoubts}</span>
              <span className="stat-label">Doubts</span>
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
              placeholder="Search student name or username..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search students"
            />
            <select
              className="text-input select-input"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort students"
            >
              <option value="recent">Sort: Most Recent</option>
              <option value="score_desc">Sort: Highest Score</option>
              <option value="score_asc">Sort: Lowest Score</option>
              <option value="quizzes">Sort: Most Quizzes</option>
              <option value="name">Sort: Name (A–Z)</option>
            </select>
            {filteredStudents.length > 0 && (
              <button
                type="button"
                className="secondary-btn small-btn"
                onClick={exportOverviewCsv}
              >
                Export CSV
              </button>
            )}
          </div>

          {studentsList.length === 0 ? (
            <p className="helper-text">
              No students have registered yet. Share the Student Login page to get started.
            </p>
          ) : filteredStudents.length === 0 ? (
            <p className="helper-text">
              No students match &ldquo;{search}&rdquo;.
            </p>
          ) : (
            <ul className="lesson-list">
              {filteredStudents.map((stu) => (
                <li key={stu.id}>
                  <button
                    type="button"
                    className="lesson-item-btn"
                    onClick={() => {
                      setNotice("");
                      setConfirmAction(null);
                      setSelectedStudentId(stu.id);
                    }}
                  >
                    <div className="lesson-item-header">
                      <span className="lesson-item-title">
                        {stu.full_name}{" "}
                        <span className="muted-handle">@{stu.username}</span>
                      </span>
                      <span className="badge-pill">
                        Avg {stu.average_score}%
                      </span>
                    </div>
                    <span className="helper-text">
                      {stu.total_quizzes} quizzes · {stu.total_doubts} doubts ·{" "}
                      {stu.streak_days}-day streak · Last active{" "}
                      {formatDate(stu.last_active)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  if (!history) return null;

  return (
    <div>
      <div className="summary-toolbar wrap-toolbar">
        <div className="inline-actions">
          {isUpdater && (
            <button
              type="button"
              className="secondary-btn small-btn"
              onClick={() => {
                setConfirmAction(null);
                setNotice("");
                setSelectedStudentId(null);
              }}
            >
              ← All Students
            </button>
          )}
          <span className="badge-pill">
            {history.student.full_name} (@{history.student.username})
          </span>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="secondary-btn small-btn"
            onClick={loadData}
          >
            Refresh
          </button>
          <button
            type="button"
            className="secondary-btn small-btn"
            onClick={exportStudentCsv}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="secondary-btn small-btn"
            onClick={exportStudentJson}
          >
            Export JSON
          </button>
        </div>
      </div>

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

      <section className={`card ${isUpdater ? "updater-card" : ""}`}>
        <h2 className="section-title">
          {isUpdater
            ? `${history.student.full_name}'s History`
            : "My Learning History"}
        </h2>

        <div className="stats-grid">
          <div className="stat-box">
            <span className="stat-value">{history.stats.total_quizzes}</span>
            <span className="stat-label">Quizzes</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{history.stats.average_score}%</span>
            <span className="stat-label">Avg Score</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{history.stats.streak_days}d</span>
            <span className="stat-label">Streak</span>
          </div>
          <div className="stat-box">
            <span className="stat-value">{history.stats.total_doubts}</span>
            <span className="stat-label">Doubts</span>
          </div>
        </div>
      </section>

      <BadgeList badges={history.stats.badges} />

      <section className="card">
        <h3 className="subsection-heading">
          Quiz Attempts ({history.attempts.length})
        </h3>
        {history.attempts.length === 0 ? (
          <p className="helper-text">No quiz attempts recorded yet.</p>
        ) : (
          <div className="topic-grid">
            {[...history.attempts].reverse().map((attempt) => (
              <div key={attempt.attempt_id} className="topic-card">
                <div className="lesson-item-header">
                  <strong>{attempt.lesson_title}</strong>
                  <div className="inline-actions">
                    <span className="badge-pill">{attempt.score}%</span>
                    {isUpdater &&
                      (confirmAction === `attempt-${attempt.attempt_id}` ? (
                        <>
                          <button
                            type="button"
                            className="danger-btn tiny-btn"
                            disabled={
                              busyKey === `attempt-${attempt.attempt_id}`
                            }
                            onClick={() =>
                              handleDeleteAttempt(attempt.attempt_id)
                            }
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="secondary-btn tiny-btn"
                            onClick={() => setConfirmAction(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="danger-outline-btn tiny-btn"
                          onClick={() =>
                            setConfirmAction(`attempt-${attempt.attempt_id}`)
                          }
                        >
                          Remove
                        </button>
                      ))}
                  </div>
                </div>
                <p className="helper-text">{formatDate(attempt.date)}</p>
                <div className="chips-wrap" style={{ marginTop: "8px" }}>
                  {Object.entries(attempt.topic_scores || {}).map(
                    ([topic, info]) => (
                      <span
                        key={topic}
                        className={`status-tag ${info.status || "improving"}`}
                      >
                        {topic}: {info.score}%
                      </span>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h3 className="subsection-heading">
          Doubts Asked ({history.doubts.length})
        </h3>
        {history.doubts.length === 0 ? (
          <p className="helper-text">No doubts asked yet.</p>
        ) : (
          <div className="topic-grid">
            {history.doubts.map((d) => (
              <div key={d.doubt_id} className="topic-card">
                <div className="lesson-item-header">
                  <strong>{d.question}</strong>
                  <div className="inline-actions">
                    <span className="difficulty-pill">{d.mode}</span>
                    {isUpdater &&
                      (confirmAction === `doubt-${d.doubt_id}` ? (
                        <>
                          <button
                            type="button"
                            className="danger-btn tiny-btn"
                            disabled={busyKey === `doubt-${d.doubt_id}`}
                            onClick={() => handleDeleteDoubt(d.doubt_id)}
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="secondary-btn tiny-btn"
                            onClick={() => setConfirmAction(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="danger-outline-btn tiny-btn"
                          onClick={() =>
                            setConfirmAction(`doubt-${d.doubt_id}`)
                          }
                        >
                          Remove
                        </button>
                      ))}
                  </div>
                </div>
                {d.lesson_title && (
                  <p className="helper-text">Lesson: {d.lesson_title}</p>
                )}
                {d.explanation && (
                  <p className="summary-text" style={{ marginTop: "6px" }}>
                    {d.explanation}
                  </p>
                )}
                <p className="helper-text">{formatDate(d.date)}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h3 className="subsection-heading">
          Activity Timeline ({history.timeline.length})
        </h3>
        {history.timeline.length === 0 ? (
          <p className="helper-text">No activity recorded yet.</p>
        ) : (
          <ul className="timeline-list">
            {history.timeline.map((event) => (
              <li key={event.id} className="timeline-item">
                <div>
                  <strong>{formatActivityLabel(event.activity_type)}</strong>
                  {event.lesson_title ? ` — ${event.lesson_title}` : ""}{" "}
                  <span className="helper-text">
                    ({formatDate(event.created_at)})
                  </span>
                </div>
                {isUpdater && (
                  <button
                    type="button"
                    className="danger-outline-btn tiny-btn"
                    disabled={busyKey === `event-${event.id}`}
                    onClick={() => handleDeleteTimelineEvent(event.id)}
                    aria-label="Remove activity entry"
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {isUpdater && (
        <section className="card danger-zone-card">
          <h3 className="subsection-heading">Manage Student Record</h3>
          <p className="helper-text" style={{ marginBottom: "12px" }}>
            Clear all stored history to let this student start fresh, or remove
            their account completely.
          </p>

          <div className="inline-actions wrap-actions">
            {confirmAction === "clear-all" ? (
              <>
                <button
                  type="button"
                  className="danger-btn small-btn"
                  disabled={busyKey === "clear-all"}
                  onClick={handleClearHistory}
                >
                  {busyKey === "clear-all"
                    ? "Clearing..."
                    : "Confirm Clear All History"}
                </button>
                <button
                  type="button"
                  className="secondary-btn small-btn"
                  onClick={() => setConfirmAction(null)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="danger-outline-btn small-btn"
                onClick={() => setConfirmAction("clear-all")}
              >
                Clear Student History
              </button>
            )}

            {confirmAction === "delete-student" ? (
              <>
                <button
                  type="button"
                  className="danger-btn small-btn"
                  disabled={busyKey === "delete-student"}
                  onClick={handleDeleteStudentAccount}
                >
                  {busyKey === "delete-student"
                    ? "Removing..."
                    : "Confirm Delete Student"}
                </button>
                <button
                  type="button"
                  className="secondary-btn small-btn"
                  onClick={() => setConfirmAction(null)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="danger-btn small-btn"
                onClick={() => setConfirmAction("delete-student")}
              >
                Delete Student Account
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
