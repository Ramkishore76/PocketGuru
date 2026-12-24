import { useCallback, useEffect, useState } from "react";
import { generateQuiz, submitQuiz } from "../api/client";
import QuizQuestion from "../components/QuizQuestion";
import useOnlineStatus from "../hooks/useOnlineStatus";

// Interactive quiz page: loads the upload-prepared quiz instantly (online or offline).
export default function Quiz({ lesson, onBack, onComplete }) {
  const { isOnline } = useOnlineStatus();
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const loadQuiz = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setRegenerating(true);
      } else {
        setLoading(true);
      }
      setError("");
      try {
        const data = await generateQuiz(lesson.id, 10, forceRefresh);
        setQuiz(data);
        setAnswers({});
      } catch (err) {
        setError(err.message || "Could not load quiz.");
      } finally {
        setLoading(false);
        setRegenerating(false);
      }
    },
    [lesson.id]
  );

  useEffect(() => {
    loadQuiz(false);
  }, [loadQuiz]);

  function handleSelect(questionId, optionIndex) {
    setAnswers((prev) => ({ ...prev, [String(questionId)]: optionIndex }));
  }

  async function handleSubmit() {
    if (!quiz) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await submitQuiz(quiz.quiz_id, answers, quiz);
      onComplete(result);
    } catch (err) {
      setError(err.message || "Failed to submit quiz.");
    } finally {
      setSubmitting(false);
    }
  }

  const answeredCount = Object.keys(answers).length;
  const totalCount = quiz?.questions?.length || 0;

  return (
    <div>
      <div className="summary-toolbar wrap-toolbar">
        <button type="button" className="secondary-btn" onClick={onBack}>
          ← Back to Summary
        </button>
        <div className="inline-actions">
          {quiz?.cached && (
            <span className="badge-pill cached">
              {isOnline ? "Pre-generated quiz" : "Offline quiz"}
            </span>
          )}
          {quiz && (
            <span className="badge-pill">
              {answeredCount}/{totalCount} answered
            </span>
          )}
        </div>
      </div>

      <section className="card">
        <div className="lesson-item-header wrap-toolbar">
          <div>
            <h2 className="section-title">Practice Quiz: {lesson.title}</h2>
            <p className="section-subtitle" style={{ marginBottom: 0 }}>
              Answer the questions below. Works completely offline and syncs your
              score automatically when back online!
            </p>
          </div>
          {isOnline && quiz && (
            <button
              type="button"
              className="secondary-btn small-btn"
              disabled={regenerating || submitting}
              onClick={() => loadQuiz(true)}
            >
              {regenerating ? "Generating..." : "New Quiz"}
            </button>
          )}
        </div>

        {(loading || regenerating) && (
          <div className="loading-box" role="status" style={{ marginTop: "12px" }}>
            <span className="spinner" aria-hidden="true" />
            <span>
              {regenerating
                ? "Generating a fresh set of questions..."
                : "Loading prepared quiz..."}
            </span>
          </div>
        )}

        {error && !loading && !regenerating && (
          <div className="alert-error" role="alert" style={{ marginTop: "12px" }}>
            {error}
          </div>
        )}
      </section>

      {quiz && !loading && !regenerating && (
        <>
          {quiz.questions.map((question) => (
            <QuizQuestion
              key={question.id}
              question={question}
              selectedIndex={answers[String(question.id)]}
              onSelect={handleSelect}
            />
          ))}

          <div className="card">
            <button
              type="button"
              className="primary-btn"
              disabled={submitting || answeredCount === 0}
              onClick={handleSubmit}
            >
              {submitting && <span className="spinner" aria-hidden="true" />}
              {submitting
                ? "Grading Quiz..."
                : isOnline
                ? "Submit Quiz"
                : "Grade Offline & Queue Sync"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
