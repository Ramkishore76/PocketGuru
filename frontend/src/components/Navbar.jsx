import { useState } from "react";
import { CloseIcon, LogoMark, MenuIcon } from "./Icons";
import OfflineIndicator from "./OfflineIndicator";

// Sticky responsive navigation bar for PocketGuru's EdTech homepage and portal views.
export default function Navbar({
  authUser,
  onGoHome,
  onNavigateSection,
  onGoLogin,
  onGoSignUp,
  onGoMyLearning,
  onLogout,
}) {
  const [menuOpen, setMenuOpen] = useState(false);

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
          onClick={() => handleLink(onGoHome)}
          aria-label="PocketGuru Home"
        >
          <LogoMark size={32} />
          <span className="ed-brand-text">
            Pocket<span>Guru</span>
          </span>
        </button>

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

        <div className="ed-nav-actions">
          <div className="ed-offline-slot">
            <OfflineIndicator />
          </div>

          {authUser ? (
            <>
              <button
                type="button"
                className="ed-btn ed-btn-ghost"
                onClick={() => handleLink(onGoMyLearning)}
              >
                {authUser.full_name}
              </button>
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
