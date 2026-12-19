// Displays earned learning badges.
export default function BadgeList({ badges = [] }) {
  if (!badges.length) return null;

  return (
    <section className="card" aria-label="Earned badges">
      <h3 className="subsection-heading">Badges Earned</h3>
      <div className="chips-wrap">
        {badges.map((badge) => (
          <span key={badge} className="badge-chip">
            ★ {badge}
          </span>
        ))}
      </div>
    </section>
  );
}
