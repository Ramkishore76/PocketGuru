import { useState } from "react";
import { CloseIcon, LogoMark, MenuIcon } from "./Icons";
import OfflineIndicator from "./OfflineIndicator";

// Sticky responsive navigation bar.
// Shows dedicated console links for Lesson Updaters (Courses, Upload Status, Student History)
// and student/public navigation for Students and visitors.
export default function Navbar({
  authUser,
  updaterView = "lessons",
  onSelectUpdaterView,
  onGoHome,
  onNavigateSection,
  onGoLogin,
  onGoSignUp,
  onGoMyLearning,
  onLogout,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isUpdater = authUser?.role === "updater";

  const handleLink = (fn) => {
    setMenuOpen(false);
    if (fn) fn();
  };

  return (
    <header className="ed-navbar">
      <div className="ed-navbar-inner">
        <button
          type="button"
          className="ed-brand"
          onClick={() =>
            handleLink(
              isUpdater
                ? () => onSelectUpdaterView && onSelectUpdaterView("lessons")
                : onGoHome
            )
          }
          aria-label="PocketGuru Home"
        >
          <LogoMark size={32} />
          <span className="ed-brand-text">
            Pocket<span>Guru</span>
          </span>
          {isUpdater && (
            <span className="badge-pill updater-pill" style={{ marginLeft: "4px" }}>
              Updater
            </span>
          )}
        </button>

        {isUpdater ? (
          <nav className="ed-nav-links" aria-label="Lesson Updater navigation">
            <button
              type="button"
              className={`ed-nav-link ${
                updaterView === "lessons" || updaterView === "summary" || updaterView === "quiz"
                  ? "ed-nav-active"
                  : ""
              }`}
              onClick={() =>
                handleLink(() => onSelectUpdaterView && onSelectUpdaterView("lessons"))
              }
            >
              Courses &amp; Manage Lessons
            </button>
            <button
              type="button"
              className={`ed-nav-link ${
                updaterView === "status" ? "ed-nav-active" : ""
              }`}
              onClick={() =>
                handleLink(() => onSelectUpdaterView && onSelectUpdaterView("status"))
              }
            >
              Upload Status
            </button>
            <button
              type="button"
              className={`ed-nav-link ${
                updaterView === "history" ? "ed-nav-active" : ""
              }`}
              onClick={() =>
                handleLink(() => onSelectUpdaterView && onSelectUpdaterView("history"))
              }
            >
              Student History
            </button>
          </nav>
        ) : (
          <nav className="ed-nav-links" aria-label="Main navigation">
            <button
              type="button"
              className="ed-nav-link"
              onClick={() => handleLink(onGoHome)}
            >
              Home
            </button>
            <button
              type="button"
              className="ed-nav-link"
              onClick={() => handleLink(() => onNavigateSection("courses"))}
            >
              Explore Courses
            </button>
            <button
              type="button"
              className="ed-nav-link"
              onClick={() => handleLink(() => onNavigateSection("categories"))}
            >
              Categories
            </button>
            <button
              type="button"
              className="ed-nav-link"
              onClick={() => handleLink(onGoMyLearning)}
            >
              My Learning
            </button>
            <button
              type="button"
              className="ed-nav-link"
              onClick={() => handleLink(() => onNavigateSection("about"))}
            >
              About Us
            </button>
            <button
              type="button"
              className="ed-nav-link"
              onClick={() => handleLink(() => onNavigateSection("contact"))}
            >
              Contact
            </button>
          </nav>
        )}

        <div className="ed-nav-actions">
          <div className="ed-offline-slot">
            <OfflineIndicator />
          </div>

          {authUser ? (
            <>
              <span className="ed-user-chip">{authUser.full_name}</span>
              <button
                type="button"
                className="ed-btn ed-btn-outline"
                onClick={() => handleLink(onLogout)}
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="ed-btn ed-btn-outline"
                onClick={() => handleLink(onGoLogin)}
              >
                Login
              </button>
              <button
                type="button"
                className="ed-btn ed-btn-primary"
                onClick={() => handleLink(onGoSignUp)}
              >
                Sign Up
              </button>
            </>
          )}

          <button
            type="button"
            className="ed-mobile-toggle"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="ed-mobile-menu">
          {isUpdater ? (
            <>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() =>
                  handleLink(() => onSelectUpdaterView && onSelectUpdaterView("lessons"))
                }
              >
                Courses &amp; Manage Lessons
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() =>
                  handleLink(() => onSelectUpdaterView && onSelectUpdaterView("status"))
                }
              >
                Upload Status
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() =>
                  handleLink(() => onSelectUpdaterView && onSelectUpdaterView("history"))
                }
              >
                Student History
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() => handleLink(onGoHome)}
              >
                Home
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() => handleLink(() => onNavigateSection("courses"))}
              >
                Explore Courses
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() => handleLink(() => onNavigateSection("categories"))}
              >
                Categories
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() => handleLink(onGoMyLearning)}
              >
                My Learning
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() => handleLink(() => onNavigateSection("about"))}
              >
                About Us
              </button>
              <button
                type="button"
                className="ed-mobile-link"
                onClick={() => handleLink(() => onNavigateSection("contact"))}
              >
                Contact
              </button>
            </>
          )}

          <div className="ed-mobile-auth">
            {authUser ? (
              <button
                type="button"
                className="ed-btn ed-btn-outline full-width"
                onClick={() => handleLink(onLogout)}
              >
                Sign Out
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="ed-btn ed-btn-outline full-width"
                  onClick={() => handleLink(onGoLogin)}
                >
                  Login
                </button>
                <button
                  type="button"
                  className="ed-btn ed-btn-primary full-width"
                  onClick={() => handleLink(onGoSignUp)}
                >
                  Sign Up
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
