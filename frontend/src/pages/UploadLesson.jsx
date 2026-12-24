import { useCallback, useEffect, useState } from "react";
import {
  deleteLesson,
  downloadAllOfflineBundles,
  downloadOfflineBundle,
  getOfflineStatusMap,
  listLessons,
  prepareLessonAssets,
  uploadLesson,
} from "../api/client";
import useOnlineStatus from "../hooks/useOnlineStatus";

// Lessons page: Lesson Updaters upload (preparing summary, quiz & offline FAQ automatically)
// & delete lessons; Students browse, save offline packs, and study without internet.
export default function UploadLesson({ role = "updater", onLessonReady }) {
  const isUpdater = role === "updater";
  const { isOnline } = useOnlineStatus();

  const [mode, setMode] = useState("file");
  const [title, setTitle] = useState("");
  const [numQuestions, setNumQuestions] = useState(10);
  const [selectedFile, setSelectedFile] = useState(null);
  const [pastedText, setPastedText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const [lessons, setLessons] = useState([]);
  const [offlineStatus, setOfflineStatus] = useState({});
  const [search, setSearch] = useState("");
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [lessonsError, setLessonsError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyLessonId, setBusyLessonId] = useState(null);
  const [savingAll, setSavingAll] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const refreshOfflineStatus = useCallback(async (items) => {
    const statusMap = await getOfflineStatusMap(items).catch(() => ({}));
    setOfflineStatus(statusMap);
  }, []);

  const loadSavedLessons = useCallback(async () => {
    setLoadingLessons(true);
    setLessonsError("");
    try {
      const items = await listLessons();
      const list = Array.isArray(items) ? items : [];
      setLessons(list);
      await refreshOfflineStatus(list);

      // Quietly pre-cache ready lessons for students when online so quizzes & doubts work offline.
      if (typeof navigator !== "undefined" && navigator.onLine !== false) {
        const readyToCache = list.filter((l) => l.has_summary || l.has_quiz);
        if (readyToCache.length > 0 && readyToCache.length <= 10) {
          Promise.all(
            readyToCache.map((l) => downloadOfflineBundle(l.id).catch(() => {}))
          ).then(() => refreshOfflineStatus(list));
        }
      }
    } catch (err) {
      setLessonsError(err.message || "Failed to load saved lessons.");
    } finally {
      setLoadingLessons(false);
    }
  }, [refreshOfflineStatus]);

  useEffect(() => {
    loadSavedLessons();
  }, [loadSavedLessons]);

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
    } catch (err) {
      setUploadError(err.message || "Could not upload lesson.");
    } finally {
      setUploading(false);
    }
  }

  async function handlePrepareLesson(lessonId) {
    setBusyLessonId(lessonId);
    setLessonsError("");
    setNotice("");
    try {
      const res = await prepareLessonAssets(lessonId, numQuestions);
      setNotice(
        `Prepared offline pack: summary ${res.summary_ready ? "ready" : "pending"}, quiz (${res.quiz_question_count} questions), FAQ ${res.faq_ready ? "ready" : "pending"}.`
      );
      await loadSavedLessons();
    } catch (err) {
      setLessonsError(err.message || "Could not prepare offline pack.");
    } finally {
      setBusyLessonId(null);
    }
  }

  async function handleSaveLessonOffline(lessonId) {
    setBusyLessonId(lessonId);
    setLessonsError("");
    setNotice("");
    try {
      await downloadOfflineBundle(lessonId);
      await refreshOfflineStatus(lessons);
      setNotice("Saved lesson, summary, quiz, and FAQs for offline study.");
    } catch (err) {
      setLessonsError(err.message || "Could not save lesson offline.");
    } finally {
      setBusyLessonId(null);
    }
  }

  async function handleSaveAllOffline() {
    setSavingAll(true);
    setLessonsError("");
    setNotice("");
    try {
      const res = await downloadAllOfflineBundles(lessons);
      await refreshOfflineStatus(lessons);
      setNotice(
        `Saved ${res.saved}/${res.total} lessons for offline quizzes and doubts.`
      );
    } catch (err) {
      setLessonsError(err.message || "Could not save lessons offline.");
    } finally {
      setSavingAll(false);
    }
  }

  async function handleDeleteLesson(lessonId) {
    setDeletingId(lessonId);
    setLessonsError("");
    try {
      await deleteLesson(lessonId);
      setLessons((prev) => prev.filter((item) => item.id !== lessonId));
      setConfirmDeleteId(null);
    } catch (err) {
      setLessonsError(err.message || "Failed to delete lesson.");
    } finally {
      setDeletingId(null);
    }
  }

  const filteredLessons = lessons.filter((lesson) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(lesson.title || "").toLowerCase().includes(q) ||
      String(lesson.preview || "").toLowerCase().includes(q)
    );
  });

  return (
    <div>
      {isUpdater && (
        <section className="card updater-card">
          <div className="role-header">
            <span className="badge-pill updater-pill">Lesson Updater</span>
          </div>
          <h2 className="section-title">Upload a Lesson</h2>
          <p className="section-subtitle">
            Summary, practice quiz, and offline FAQs are prepared automatically
            in parallel at upload time so students can study without internet.
          </p>

          <div className="segmented-control" role="tablist" aria-label="Upload method">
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
              <label className="field-label" htmlFor="lesson-title">
                Lesson Title (optional)
              </label>
              <input
                id="lesson-title"
                type="text"
                className="text-input"
                placeholder="e.g., Chemical Reactions & Equations"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={uploading}
              />
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="quiz-count">
                Quiz Questions Prepared at Upload
              </label>
              <select
                id="quiz-count"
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
                <label className="field-label" htmlFor="lesson-file">
                  Lesson File
                </label>
                <label className="file-dropzone" htmlFor="lesson-file">
                  <input
                    id="lesson-file"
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
                    {selectedFile ? selectedFile.name : "Tap to select a file"}
                  </strong>
                  <span className="helper-text">
                    Supports PDF, PNG, JPG, or TXT
                  </span>
                </label>
              </div>
            ) : (
              <div className="form-field">
                <label className="field-label" htmlFor="lesson-text">
                  Lesson Text
                </label>
                <textarea
                  id="lesson-text"
                  className="text-area"
                  placeholder="Paste your chapter or study notes here (at least 50 characters)..."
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

            <button type="submit" className="primary-btn" disabled={uploading}>
              {uploading && <span className="spinner" aria-hidden="true" />}
              {uploading
                ? "Preparing Summary, Quiz & Offline Pack..."
                : "Upload & Prepare Quiz + Summary"}
            </button>
          </form>
        </section>
      )}

      <section className="card">
        <div
          className="lesson-item-header wrap-toolbar"
          style={{ marginBottom: "10px" }}
        >
          <h3 className="subsection-heading" style={{ margin: 0 }}>
            {isUpdater ? "Published Lessons" : "Available Lessons"}
          </h3>
          <div className="inline-actions">
            {!isUpdater && isOnline && lessons.length > 0 && (
              <button
                type="button"
                className="secondary-btn small-btn"
                disabled={savingAll}
                onClick={handleSaveAllOffline}
              >
                {savingAll ? "Saving..." : "Save All for Offline"}
              </button>
            )}
            <span className="badge-pill">{lessons.length} total</span>
          </div>
        </div>

        {!isUpdater && (
          <p className="section-subtitle" style={{ marginBottom: "12px" }}>
            Lessons marked <strong>Ready Offline</strong> let you read summaries,
            attend quizzes, and ask doubts even without internet.
          </p>
        )}

        {notice && (
          <div className="alert-success" role="status">
            {notice}
          </div>
        )}

        {lessons.length > 0 && (
          <div className="form-field">
            <input
              type="search"
              className="text-input"
              placeholder="Search lessons..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search lessons"
            />
          </div>
        )}

        {loadingLessons && (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Loading saved lessons...</span>
          </div>
        )}

        {lessonsError && (
          <div className="alert-error" role="alert">
            {lessonsError}
          </div>
        )}

        {!loadingLessons && !lessonsError && lessons.length === 0 && (
          <p className="helper-text">
            {isUpdater
              ? "No lessons uploaded yet. Add your first lesson above!"
              : "No lessons are available yet. Ask your Lesson Updater to upload a lesson."}
          </p>
        )}

        {!loadingLessons &&
          !lessonsError &&
          lessons.length > 0 &&
          filteredLessons.length === 0 && (
            <p className="helper-text">No lessons match &ldquo;{search}&rdquo;.</p>
          )}

        {!loadingLessons && filteredLessons.length > 0 && (
          <ul className="lesson-list">
            {filteredLessons.map((lesson) => {
              const localInfo = offlineStatus[lesson.id] || {};
              const serverReady = Boolean(lesson.has_summary && lesson.has_quiz);
              const deviceReady = Boolean(localInfo.ready);

              return (
                <li key={lesson.id} className="lesson-row">
                  <button
                    type="button"
                    className="lesson-item-btn"
                    onClick={() => onLessonReady(lesson)}
                  >
                    <div className="lesson-item-header wrap-toolbar">
                      <span className="lesson-item-title">{lesson.title}</span>
                      <div className="inline-actions">
                        {deviceReady && (
                          <span className="badge-pill cached">Ready Offline ✓</span>
                        )}
                        {!deviceReady && serverReady && (
                          <span className="badge-pill">Quiz Prepared</span>
                        )}
                        <span className="badge-pill">
                          {lesson.chunk_count}{" "}
                          {lesson.chunk_count === 1 ? "chunk" : "chunks"}
                        </span>
                      </div>
                    </div>
                    <span className="lesson-item-preview">{lesson.preview}</span>
                  </button>

                  <div className="lesson-row-actions">
                    {!isUpdater && isOnline && !deviceReady && (
                      <button
                        type="button"
                        className="secondary-btn small-btn"
                        disabled={busyLessonId === lesson.id}
                        onClick={() => handleSaveLessonOffline(lesson.id)}
                      >
                        {busyLessonId === lesson.id
                          ? "Saving..."
                          : "Save for Offline"}
                      </button>
                    )}

                    {isUpdater && (
                      <>
                        {isOnline && !serverReady && (
                          <button
                            type="button"
                            className="secondary-btn small-btn"
                            disabled={busyLessonId === lesson.id}
                            onClick={() => handlePrepareLesson(lesson.id)}
                          >
                            {busyLessonId === lesson.id
                              ? "Preparing..."
                              : "Prepare Quiz & Offline Pack"}
                          </button>
                        )}
                        {confirmDeleteId === lesson.id ? (
                          <>
                            <button
                              type="button"
                              className="danger-btn small-btn"
                              disabled={deletingId === lesson.id}
                              onClick={() => handleDeleteLesson(lesson.id)}
                            >
                              {deletingId === lesson.id
                                ? "Deleting..."
                                : "Confirm Delete"}
                            </button>
                            <button
                              type="button"
                              className="secondary-btn small-btn"
                              disabled={deletingId === lesson.id}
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
                            Delete Lesson
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
