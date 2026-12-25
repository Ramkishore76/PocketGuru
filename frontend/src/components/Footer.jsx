import { LogoMark, SocialIcon } from "./Icons";

// Modern EdTech footer with links, categories, contact info, and social icons.
export default function Footer({
  onGoHome,
  onNavigateSection,
  onGoStudentLogin,
  onGoUpdaterLogin,
  onSelectCategory,
}) {
  const categories = [
    "Web Development",
    "Programming",
    "Artificial Intelligence",
    "Data Science",
    "UI/UX Design",
    "Cybersecurity",
  ];

  return (
    <footer id="contact" className="ed-footer">
      <div className="ed-container">
        <div className="ed-footer-grid">
          <div className="ed-footer-brand">
            <div className="ed-brand ed-brand-light">
              <LogoMark size={34} />
              <span className="ed-brand-text">
                Pocket<span>Guru</span>
              </span>
            </div>
            <p className="ed-footer-desc">
              A smart, offline-first online learning platform helping students
              understand lessons through stanza-wise summaries, interactive
              quizzes, and instant doubt support anywhere.
            </p>
            <div className="ed-social-row">
              <a
                href="https://github.com/Ramkishore76/PocketGuru"
                target="_blank"
                rel="noreferrer"
                className="ed-social-btn"
                aria-label="PocketGuru on GitHub"
              >
                <SocialIcon name="github" />
              </a>
              <a
                href="#contact"
                className="ed-social-btn"
                aria-label="LinkedIn"
              >
                <SocialIcon name="linkedin" />
              </a>
              <a
                href="#contact"
                className="ed-social-btn"
                aria-label="YouTube"
              >
                <SocialIcon name="youtube" />
              </a>
              <a
                href="mailto:support@pocketguru.edu"
                className="ed-social-btn"
                aria-label="Email PocketGuru"
              >
                <SocialIcon name="mail" />
              </a>
            </div>
          </div>

          <div>
            <h4 className="ed-footer-heading">Quick Links</h4>
            <ul className="ed-footer-list">
              <li>
                <button type="button" onClick={onGoHome}>
                  Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateSection("courses")}
                >
                  Explore Courses
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigateSection("about")}
                >
                  About Us
                </button>
              </li>
              <li>
                <button type="button" onClick={onGoStudentLogin}>
                  Student Login
                </button>
              </li>
              <li>
                <button type="button" onClick={onGoUpdaterLogin}>
                  Lesson Updater Login
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="ed-footer-heading">Popular Categories</h4>
            <ul className="ed-footer-list">
              {categories.map((cat) => (
                <li key={cat}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(cat)}
                  >
                    {cat}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="ed-footer-heading">Contact Us</h4>
            <ul className="ed-footer-contact">
              <li>Email: support@pocketguru.edu</li>
              <li>Support: Mon – Sat, 9 AM – 6 PM IST</li>
              <li>Smart Education Platform · India</li>
            </ul>
          </div>
        </div>

        <div className="ed-footer-bottom">
          <span>© 2026 PocketGuru. All rights reserved.</span>
          <span>Built for flexible, offline-first smart education.</span>
        </div>
      </div>
    </footer>
  );
}
