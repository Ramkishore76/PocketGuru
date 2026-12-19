// Displays personalized encouragement messages and study streak.
export default function EncouragementBanner({ encouragement }) {
  if (!encouragement) return null;

  return (
    <section className="card encouragement-card" aria-label="Encouragement">
      <div className="encouragement-header">
        <span className="badge-pill">
          {encouragement.streak_days}{" "}
          {encouragement.streak_days === 1 ? "day streak" : "day streak"}
        </span>
        <span className="helper-text">
          {encouragement.source === "rule_based" ? "On-device coach" : "AI coach"}
        </span>
      </div>
      <p className="encouragement-message">{encouragement.message}</p>
      {Array.isArray(encouragement.rule_messages) &&
        encouragement.rule_messages.length > 1 && (
          <ul className="encouragement-details">
            {encouragement.rule_messages.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
        )}
    </section>
  );
}
