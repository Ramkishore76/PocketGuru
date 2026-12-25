import { useEffect, useState } from "react";
import { askDoubt, getLessonFaq } from "../api/client";
import useOnlineStatus from "../hooks/useOnlineStatus";

// Student Doubt Chatbot page with instant offline answers (from cached FAQ, summary & notes)
// plus "Explain simpler" and automatic online sync.
export default function DoubtChat({ lesson, onBack }) {
  const { isOnline } = useOnlineStatus();
  const [question, setQuestion] = useState("");
  const [level, setLevel] = useState("normal");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [loadingFaq, setLoadingFaq] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadFaq() {
      setLoadingFaq(true);
      try {
        const data = await getLessonFaq(lesson.id);
        if (active && Array.isArray(data?.faqs)) {
          setFaqs(data.faqs);
        }
      } catch {
        // FAQ is optional if offline and not cached yet.
      } finally {
        if (active) setLoadingFaq(false);
      }
    }
    loadFaq();
    return () => {
      active = false;
    };
  }, [lesson.id]);

  async function handleAsk(event, overrideLevel = null, overrideQuestion = null) {
    if (event) event.preventDefault();
    const q = (overrideQuestion ?? question).trim();
    const targetLevel = overrideLevel ?? level;
    if (!q) {
      setError("Please type a question about this lesson.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const resp = await askDoubt(lesson.id, q, targetLevel);
      setAnswers((prev) => [{ ...resp, askQuestion: q }, ...prev]);
      if (!overrideQuestion) {
        setQuestion("");
      }
    } catch (err) {
      setError(err.message || "Could not get an answer.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="summary-toolbar wrap-toolbar">
        <button type="button" className="secondary-btn" onClick={onBack}>
          ← Back to Summary
        </button>
        {!isOnline && (
          <span className="badge-pill offline-sync-pill">
            Offline Tutor Active
          </span>
        )}
      </div>

      <section className="card">
        <h2 className="section-title">Ask a Doubt: {lesson.title}</h2>
        <p className="section-subtitle">
          {isOnline
            ? "Questions are answered strictly from this lesson and saved in your history."
            : "You are offline — PocketGuru answers instantly from saved lesson notes & FAQs and syncs your question when online."}
        </p>

        <form onSubmit={(e) => handleAsk(e)}>
          <div className="form-field">
            <label className="field-label" htmlFor="doubt-question">
              Your Question
            </label>
            <input
              id="doubt-question"
              type="text"
              className="text-input"
              placeholder="e.g., What happens during oxidation?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={loading}
            />
          </div>

          <div className="segmented-control">
            <button
              type="button"
              className={`segment-btn ${level === "normal" ? "active" : ""}`}
              onClick={() => setLevel("normal")}
            >
              Normal Explanation
            </button>
            <button
              type="button"
              className={`segment-btn ${level === "simpler" ? "active" : ""}`}
              onClick={() => setLevel("simpler")}
            >
              Simpler &amp; Shorter
            </button>
          </div>

          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="primary-btn" disabled={loading}>
            {loading && <span className="spinner" aria-hidden="true" />}
            {loading
              ? isOnline
                ? "Thinking..."
                : "Searching saved notes..."
              : isOnline
              ? "Ask PocketGuru"
              : "Get Offline Answer"}
          </button>
        </form>
      </section>

      {answers.map((item, idx) => (
        <section key={idx} className="card">
          <div className="lesson-item-header wrap-toolbar">
            <strong>{item.question || item.askQuestion}</strong>
            <div className="inline-actions">
              {item.source === "offline_local" && (
                <span className="badge-pill offline-sync-pill">
                  Offline · {item.matched_from || "Saved notes"}
                </span>
              )}
              <span className="badge-pill">{item.level}</span>
            </div>
          </div>

          <div style={{ marginTop: "10px" }}>
            {item.explanation && (
              <p className="summary-text" style={{ whiteSpace: "pre-line" }}>
                {item.explanation}
              </p>
            )}
            {item.example && (
              <p className="helper-text" style={{ marginTop: "8px" }}>
                <strong>Example:</strong> {item.example}
              </p>
            )}
            {item.check_question && (
              <p className="helper-text" style={{ marginTop: "6px" }}>
                <strong>Quick Check:</strong> {item.check_question}
              </p>
            )}
            {Array.isArray(item.suggested_questions) &&
              item.suggested_questions.length > 0 &&
              item.not_found && (
                <div style={{ marginTop: "10px" }}>
                  <p className="helper-text" style={{ marginBottom: "6px" }}>
                    <strong>Try asking from this saved lesson:</strong>
                  </p>
                  <div className="chips-wrap">
                    {item.suggested_questions.map((sq) => (
                      <button
                        key={sq}
                        type="button"
                        className="term-chip"
                        style={{ border: "none", cursor: "pointer" }}
                        disabled={loading}
                        onClick={() => handleAsk(null, level, sq)}
                      >
                        {sq}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            {item.queued && item.message && (
              <p className="helper-text" style={{ marginTop: "8px" }}>
                {item.message}
              </p>
            )}
            {item.level === "normal" && !item.not_found && (
              <button
                type="button"
                className="secondary-btn small-btn"
                style={{ marginTop: "10px" }}
                disabled={loading}
                onClick={() =>
                  handleAsk(null, "simpler", item.question || item.askQuestion)
                }
              >
                Explain Simpler
              </button>
            )}
          </div>
        </section>
      ))}

      <section className="card">
        <h3 className="subsection-heading">Common Lesson FAQs</h3>
        {loadingFaq ? (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Loading offline FAQ...</span>
          </div>
        ) : faqs.length === 0 ? (
          <p className="helper-text">No cached FAQs available yet.</p>
        ) : (
          <div className="topic-grid">
            {faqs.map((faq, idx) => (
              <div key={idx} className="topic-card">
                <strong>{faq.question}</strong>
                <p className="summary-text" style={{ marginTop: "4px" }}>
                  {faq.answer}
                </p>
                <p className="helper-text" style={{ marginTop: "4px" }}>
                  Example: {faq.example}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
