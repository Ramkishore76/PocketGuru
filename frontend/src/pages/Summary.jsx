import { useCallback, useEffect, useState } from "react";
import { summarizeLesson } from "../api/client";

// Page 1 (Summary view): displays short or detailed summary, key terms, and 5 main points.
export default function Summary({ lesson, onBack, onStartQuiz }) {
  const [length, setLength] = useState("short");
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchSummary = useCallback(
    async (selectedLength) => {
      setLoading(true);
      setError("");
      try {
        const data = await summarizeLesson(lesson.id, selectedLength);
        setSummaryData(data);
      } catch (err) {
        setError(err.message || "Could not load summary.");
      } finally {
        setLoading(false);
      }
    },
    [lesson.id]
  );

  useEffect(() => {
    fetchSummary(length);
  }, [fetchSummary, length]);

  return (
    <div>
      <div className="summary-toolbar">
        <button type="button" className="secondary-btn" onClick={onBack}>
          ← Back to Lessons
        </button>
        {summaryData && !loading && (
          <span className={`badge-pill ${summaryData.cached ? "cached" : ""}`}>
            {summaryData.cached ? "Cached offline" : "Fresh summary"}
          </span>
        )}
      </div>

      <section className="card">
        <h2 className="section-title">{lesson.title}</h2>
        <p className="section-subtitle">
          {lesson.chunk_count}{" "}
          {lesson.chunk_count === 1 ? "section" : "sections"} processed
        </p>

        <div className="segmented-control" role="tablist" aria-label="Summary length">
          <button
            type="button"
            role="tab"
            aria-selected={length === "short"}
            className={`segment-btn ${length === "short" ? "active" : ""}`}
            disabled={loading}
            onClick={() => setLength("short")}
          >
            Short (≤120 words)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={length === "detailed"}
            className={`segment-btn ${length === "detailed" ? "active" : ""}`}
            disabled={loading}
            onClick={() => setLength("detailed")}
          >
            Detailed (≤300 words)
          </button>
        </div>

        {loading && (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>
              {length === "short"
                ? "Preparing short summary..."
                : "Preparing detailed summary..."}
            </span>
          </div>
        )}

        {error && !loading && (
          <div>
            <div className="alert-error" role="alert">
              {error}
            </div>
            <button
              type="button"
              className="primary-btn"
              onClick={() => fetchSummary(length)}
            >
              Try Again
            </button>
          </div>
        )}

        {summaryData && !loading && !error && (
          <div>
            <div className="form-field">
              <h3 className="subsection-heading">Summary</h3>
              <p className="summary-text">{summaryData.summary}</p>
            </div>
          </div>
        )}
      </section>

      {summaryData && !loading && !error && (
        <>
          <section className="card">
            <h3 className="subsection-heading">Key Terms</h3>
            <div className="chips-wrap">
              {summaryData.key_terms.map((term) => (
                <span key={term} className="term-chip">
                  {term}
                </span>
              ))}
            </div>
          </section>

          <section className="card">
            <h3 className="subsection-heading">5 Main Points</h3>
            <ol className="points-list">
              {summaryData.main_points.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ol>
          </section>

          {onStartQuiz && (
            <div className="card">
              <button
                type="button"
                className="primary-btn"
                onClick={() => onStartQuiz(lesson)}
              >
                Take Practice Quiz
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
