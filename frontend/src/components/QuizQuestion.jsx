// Interactive multiple-choice quiz question component.
export default function QuizQuestion({
  question,
  selectedIndex,
  onSelect,
}) {
  return (
    <article className="card quiz-question-card">
      <div className="question-meta">
        <span className="badge-pill">{question.topic}</span>
        <span className={`difficulty-pill ${question.difficulty}`}>
          {question.difficulty}
        </span>
      </div>

      <h3 className="question-prompt">
        {question.id}. {question.question}
      </h3>

      <div className="options-stack" role="radiogroup" aria-label={question.question}>
        {question.options.map((option, idx) => {
          const isSelected = selectedIndex === idx;
          return (
            <button
              key={idx}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`option-btn ${isSelected ? "selected" : ""}`}
              onClick={() => onSelect(question.id, idx)}
            >
              <span className="option-letter">
                {String.fromCharCode(65 + idx)}
              </span>
              <span>{option}</span>
            </button>
          );
        })}
      </div>
    </article>
  );
}
