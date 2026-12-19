import { useEffect, useState } from "react";
import { getLessonEncouragement } from "../api/client";
import BadgeList from "../components/BadgeList";
import EncouragementBanner from "../components/EncouragementBanner";

// Quiz results page showing on-device or server score analysis, topic plans, and encouragement.
export default function Results({ lesson, result, onBackToSummary, onRetake }) {
  const [encouragement, setEncouragement] = useState(
    result.encouragement || null
  );

  useEffect(() => {
    let active = true;
    if (result.encouragement) {
      setEncouragement(result.encouragement);
      return undefined;
    }

    async function loadEncouragement() {
      try {
        const data = await getLessonEncouragement(lesson.id);
        if (active) setEncouragement(data);
      } catch {
        // Encouragement fallback is optional if unavailable.
      }
    }
    loadEncouragement();
    return () => {
      active = false;
    };
  }, [lesson.id, result.encouragement]);

  return (
    <div>
      <div className="summary-toolbar">
        <button type="button" className="secondary-btn" onClick={onBackToSummary}>
          ← Back to Summary
        </button>
        {result.queued_for_sync && (
          <span className="badge-pill offline-sync-pill">
            Saved offline · queued to sync
          </span>
        )}
      </div>

      <section className="card">
        <h2 className="section-title">Quiz Results</h2>
        <p className="score-hero">
          {result.score}%{" "}
          <span className="score-fraction">
            ({result.correct_count}/{result.total_questions} correct)
          </span>
        </p>
      </section>

      <EncouragementBanner encouragement={encouragement} />
      <BadgeList badges={encouragement?.badges || []} />

      <section className="card">
        <h3 className="subsection-heading">Topic Breakdown &amp; Next Steps</h3>
        <div className="topic-grid">
          {Object.entries(result.topic_scores || {}).map(([topic, info]) => (
            <div key={topic} className={`topic-card status-${info.status}`}>
              <div className="lesson-item-header">
                <strong>{topic}</strong>
                <span className={`status-tag ${info.status}`}>
                  {info.score}% · {info.status}
                </span>
              </div>
              <p className="helper-text">{info.suggestion}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h3 className="subsection-heading">Question Review</h3>
        <div className="topic-grid">
          {(result.question_review || []).map((item) => (
            <div
              key={item.question_id}
              className={`review-item ${item.is_correct ? "correct" : "wrong"}`}
            >
              <div className="lesson-item-header">
                <strong>
                  Q{item.question_id}: {item.topic}
                </strong>
                <span>{item.is_correct ? "✓ Correct" : "✗ Review"}</span>
              </div>
              <p className="review-question">{item.question}</p>
              {!item.is_correct && item.explanation && (
                <p className="review-explanation">{item.explanation}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="card">
        <button type="button" className="primary-btn" onClick={onRetake}>
          Practice Again
        </button>
      </div>
    </div>
  );
}
