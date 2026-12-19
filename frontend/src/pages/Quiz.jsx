import { useEffect, useState } from "react";
import { generateQuiz, submitQuiz } from "../api/client";
import QuizQuestion from "../components/QuizQuestion";

// Interactive quiz page supporting both online generation and offline IndexedDB completion.
export default function Quiz({ lesson, onBack, onComplete }) {
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadQuiz() {
      setLoading(true);
      setError("");
      try {
        const data = await generateQuiz(lesson.id, 10);
        if (active) {
          setQuiz(data);
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Could not load quiz.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    loadQuiz();
    return () => {
      active = false;
    };
  }, [lesson.id]);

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
      <div className="summary-toolbar">
        <button type="button" className="secondary-btn" onClick={onBack}>
          ← Back to Summary
        </button>
        {quiz && (
          <span className="badge-pill">
            {answeredCount}/{totalCount} answered
          </span>
        )}
      </div>

      <section className="card">
        <h2 className="section-title">Practice Quiz: {lesson.title}</h2>
        <p className="section-subtitle">
          Answer the questions below. Works even in offline mode!
        </p>

        {loading && (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Loading quiz questions...</span>
          </div>
        )}

        {error && !loading && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}
      </section>

      {quiz && !loading && (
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
              {submitting ? "Grading Quiz..." : "Submit Quiz"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
