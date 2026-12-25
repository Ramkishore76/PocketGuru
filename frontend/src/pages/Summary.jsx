import { useCallback, useEffect, useState } from "react";
import { downloadOfflineBundle, summarizeLesson } from "../api/client";
import useOnlineStatus from "../hooks/useOnlineStatus";

function parseDetailedStanzas(rawText) {
  const cleaned = String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();
  if (!cleaned) return [];

  // Structured topic stanzas separated by blank lines.
  const blocks = cleaned
    .split(/\n\s*\n+/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.replace(/^\s*[-*•]+\s*/, "").trim())
        .filter(Boolean)
    )
    .filter((lines) => lines.length > 0);

  if (blocks.length > 1 || (blocks[0] && blocks[0].length > 1)) {
    return blocks.map((lines, idx) => {
      const firstLine = lines[0];
      const hasHeading =
        lines.length >= 2 &&
        (firstLine.endsWith(":") ||
          (firstLine.length <= 55 && !/[.!?]$/.test(firstLine)));
      return {
        key: `${idx}-${firstLine.slice(0, 20)}`,
        title: hasHeading ? firstLine.replace(/:$/, "") : `Part ${idx + 1}`,
        lines: hasHeading ? lines.slice(1) : lines,
      };
    });
  }

  // Fallback for an older flat cached paragraph offline: group into 4-line stanzas.
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const stanzas = [];
  for (let i = 0; i < sentences.length; i += 4) {
    stanzas.push({
      key: `fallback-${i}`,
      title: `Part ${Math.floor(i / 4) + 1}`,
      lines: sentences.slice(i, i + 4),
    });
  }
  return stanzas;
}

// Summary view: short overview paragraph or detailed topic-by-topic 4-line stanzas.
// Automatically caches the lesson's quiz & offline FAQ bundle when online.
export default function Summary({
  lesson,
  role = "student",
  onBack,
  onStartQuiz,
  onAskDoubt,
}) {
  const { isOnline } = useOnlineStatus();
  const [length, setLength] = useState("short");
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingOffline, setSavingOffline] = useState(false);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [error, setError] = useState("");

  const fetchSummary = useCallback(
    async (selectedLength, forceRefresh = false) => {
      setLoading(true);
      setError("");
      try {
        const data = await summarizeLesson(
          lesson.id,
          selectedLength,
          forceRefresh
        );
        setSummaryData(data);
        if (typeof navigator !== "undefined" && navigator.onLine !== false) {
          downloadOfflineBundle(lesson.id)
            .then(() => setOfflineSaved(true))
            .catch(() => {});
        }
      } catch (err) {
        setError(err.message || "Could not load summary.");
      } finally {
        setLoading(false);
      }
    },
    [lesson.id]
  );

  useEffect(() => {
    fetchSummary(length, false);
  }, [fetchSummary, length]);

  async function handleSaveOffline() {
    setSavingOffline(true);
    try {
      await downloadOfflineBundle(lesson.id);
      setOfflineSaved(true);
    } catch {
      // Keep UI usable even if caching fails temporarily.
    } finally {
      setSavingOffline(false);
    }
  }

  const detailedStanzas =
    length === "detailed" && summaryData?.summary
      ? parseDetailedStanzas(summaryData.summary)
      : [];

  return (
    <div>
      <div className="summary-toolbar wrap-toolbar">
        <button type="button" className="secondary-btn" onClick={onBack}>
          ← Back to Lessons
        </button>
        <div className="inline-actions">
          {offlineSaved && (
            <span className="badge-pill cached">Saved Offline ✓</span>
          )}
          {!offlineSaved && isOnline && !loading && (
            <button
              type="button"
              className="secondary-btn small-btn"
              disabled={savingOffline}
              onClick={handleSaveOffline}
            >
              {savingOffline ? "Saving..." : "Save for Offline"}
            </button>
          )}
          {summaryData && !loading && (
            <span className={`badge-pill ${summaryData.cached ? "cached" : ""}`}>
              {summaryData.cached ? "Instant cache" : "Fresh summary"}
            </span>
          )}
        </div>
      </div>

      {lesson.prepSummary && (
        <div className="alert-success" role="status">
          Lesson uploaded! Summary{" "}
          {lesson.prepSummary.summaryReady ? "ready" : "pending"} · Quiz (
          {lesson.prepSummary.quizQuestionCount} questions){" "}
          {lesson.prepSummary.quizQuestionCount > 0 ? "ready" : "pending"} ·
          Offline FAQ {lesson.prepSummary.faqReady ? "ready" : "pending"}.
        </div>
      )}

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
            Detailed (4-line stanzas)
          </button>
        </div>

        {loading && (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>
              {length === "short"
                ? "Loading short summary..."
                : "Preparing topic-wise 4-line stanzas..."}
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
              onClick={() => fetchSummary(length, false)}
            >
              Try Again
            </button>
          </div>
        )}

        {summaryData && !loading && !error && (
          <div>
            <div className="lesson-item-header wrap-toolbar" style={{ marginBottom: "10px" }}>
              <h3 className="subsection-heading" style={{ margin: 0 }}>
                {length === "detailed" ? "Topic-by-Topic Summary" : "Summary"}
              </h3>
              {isOnline && (
                <button
                  type="button"
                  className="secondary-btn small-btn"
                  disabled={loading}
                  onClick={() => fetchSummary(length, true)}
                >
                  Refresh
                </button>
              )}
            </div>

            {length === "detailed" ? (
              <div className="stanza-list">
                {detailedStanzas.map((stanza) => (
                  <article key={stanza.key} className="stanza-card">
                    <h4 className="stanza-title">{stanza.title}</h4>
                    <div className="stanza-lines">
                      {stanza.lines.map((line, lineIdx) => (
                        <p key={lineIdx} className="stanza-line">
                          {line}
                        </p>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="summary-text">{summaryData.summary}</p>
            )}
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

          {(onStartQuiz || onAskDoubt) && (
            <div className="card action-stack">
              {onStartQuiz && (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onStartQuiz(lesson)}
                >
                  {role === "updater"
                    ? "Preview Practice Quiz"
                    : "Take Practice Quiz"}
                </button>
              )}
              {onAskDoubt && role === "student" && (
                <button
                  type="button"
                  className="secondary-btn full-width"
                  onClick={() => onAskDoubt(lesson)}
                >
                  Ask a Doubt (Works Offline)
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
