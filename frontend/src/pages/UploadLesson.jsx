import { useEffect, useState } from "react";
import { listLessons, uploadLesson } from "../api/client";

// Page 1: Upload a new lesson (PDF, image, or pasted text) or pick a saved lesson.
export default function UploadLesson({ onLessonReady }) {
  const [mode, setMode] = useState("file");
  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [pastedText, setPastedText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const [lessons, setLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [lessonsError, setLessonsError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadSavedLessons() {
      setLoadingLessons(true);
      setLessonsError("");
      try {
        const items = await listLessons();
        if (active) {
          setLessons(Array.isArray(items) ? items : []);
        }
      } catch (err) {
        if (active) {
          setLessonsError(err.message || "Failed to load saved lessons.");
        }
      } finally {
        if (active) {
          setLoadingLessons(false);
        }
      }
    }
    loadSavedLessons();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setUploadError("");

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
      });
      onLessonReady({
        id: result.lesson_id,
        title: result.title,
        chunk_count: result.chunk_count,
        preview: result.preview,
        source_type: result.source_type,
      });
    } catch (err) {
      setUploadError(err.message || "Could not upload lesson.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <section className="card">
        <h2 className="section-title">Upload a Lesson</h2>
        <p className="section-subtitle">
          Add a PDF, photo of notes, or paste text to get a quick student summary.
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
            {uploading ? "Processing Lesson..." : "Upload & Summarize"}
          </button>
        </form>
      </section>

      <section className="card">
        <h3 className="subsection-heading">Recent Lessons</h3>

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
            No lessons uploaded yet. Add your first lesson above!
          </p>
        )}

        {!loadingLessons && lessons.length > 0 && (
          <ul className="lesson-list">
            {lessons.map((lesson) => (
              <li key={lesson.id}>
                <button
                  type="button"
                  className="lesson-item-btn"
                  onClick={() => onLessonReady(lesson)}
                >
                  <div className="lesson-item-header">
                    <span className="lesson-item-title">{lesson.title}</span>
                    <span className="badge-pill">
                      {lesson.chunk_count} {lesson.chunk_count === 1 ? "chunk" : "chunks"}
                    </span>
                  </div>
                  <span className="lesson-item-preview">{lesson.preview}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
