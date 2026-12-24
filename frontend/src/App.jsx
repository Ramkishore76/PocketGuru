import { useCallback, useEffect, useState } from "react";
import {
  fetchCurrentUser,
  getStoredAuth,
  initOfflineSync,
  logoutAccount,
} from "./api/client";
import OfflineIndicator from "./components/OfflineIndicator";
import DoubtChat from "./pages/DoubtChat";
import Quiz from "./pages/Quiz";
import Results from "./pages/Results";
import StudentHistory from "./pages/StudentHistory";
import StudentLogin from "./pages/StudentLogin";
import Summary from "./pages/Summary";
import UpdaterLogin from "./pages/UpdaterLogin";
import UploadLesson from "./pages/UploadLesson";

function getInitialAuthRoute() {
  if (typeof window === "undefined") return "student-login";
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path.includes("updater-login") || hash.includes("updater-login")) {
    return "updater-login";
  }
  return "student-login";
}

function pushRoute(routePath) {
  if (typeof window === "undefined" || !window.history?.pushState) return;
  if (window.location.pathname !== routePath) {
    window.history.pushState({}, "", routePath);
  }
}

// Root React component with separate Student / Lesson Updater logins,
// offline sync setup, and per-student history management.
export default function App() {
  const [authUser, setAuthUser] = useState(() => getStoredAuth()?.user || null);
  const [checkingSession, setCheckingSession] = useState(() =>
    Boolean(getStoredAuth())
  );
  const [authPage, setAuthPage] = useState(() => getInitialAuthRoute());

  const [selectedLesson, setSelectedLesson] = useState(null);
  const [view, setView] = useState("lessons");
  const [quizResult, setQuizResult] = useState(null);

  useEffect(() => {
    const cleanup = initOfflineSync();
    return cleanup;
  }, []);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      const stored = getStoredAuth();
      if (!stored) {
        if (active) setCheckingSession(false);
        return;
      }
      try {
        const verifiedUser = await fetchCurrentUser();
        if (active) {
          setAuthUser(verifiedUser);
        }
      } catch {
        // Keep stored profile if unreachable so offline mode keeps working.
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handlePopState() {
      if (!authUser) {
        setAuthPage(getInitialAuthRoute());
      }
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [authUser]);

  const switchAuthPage = useCallback((page) => {
    setAuthPage(page);
    pushRoute(page === "updater-login" ? "/updater-login" : "/student-login");
  }, []);

  const handleAuthenticated = useCallback((result) => {
    const user = result?.user || null;
    setAuthUser(user);
    setSelectedLesson(null);
    setQuizResult(null);
    setView("lessons");
    pushRoute(user?.role === "updater" ? "/updater" : "/student");
  }, []);

  const handleLogout = useCallback(async () => {
    const lastRole = authUser?.role;
    await logoutAccount();
    setAuthUser(null);
    setSelectedLesson(null);
    setQuizResult(null);
    setView("lessons");
    const target = lastRole === "updater" ? "updater-login" : "student-login";
    setAuthPage(target);
    pushRoute(target === "updater-login" ? "/updater-login" : "/student-login");
  }, [authUser]);

  function openLessonSummary(lesson) {
    setSelectedLesson(lesson);
    setQuizResult(null);
    setView("summary");
  }

  const isUpdater = authUser?.role === "updater";
  const isHistoryView = view === "history";

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div>
            <h1 className="brand-title">PocketGuru</h1>
            <p className="brand-tagline">
              A tutor in every student&apos;s pocket, with or without internet.
            </p>
          </div>
          <OfflineIndicator />
        </div>

        {authUser && (
          <div className="header-subbar">
            <div className="user-pill">
              <span
                className={`role-dot ${isUpdater ? "updater" : "student"}`}
                aria-hidden="true"
              />
              <span className="user-name">{authUser.full_name}</span>
              <span className={`badge-pill ${isUpdater ? "updater-pill" : ""}`}>
                {isUpdater ? "Lesson Updater" : "Student"}
              </span>
            </div>

            <div className="header-actions">
              <button
                type="button"
                className="ghost-btn"
                onClick={handleLogout}
              >
                Sign Out
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="main-container">
        {checkingSession ? (
          <section className="card">
            <div className="loading-box" role="status">
              <span className="spinner" aria-hidden="true" />
              <span>Checking your session...</span>
            </div>
          </section>
        ) : !authUser ? (
          <>
            <nav className="portal-switcher" aria-label="Choose login portal">
              <button
                type="button"
                className={`portal-tab ${
                  authPage === "student-login" ? "active student" : ""
                }`}
                onClick={() => switchAuthPage("student-login")}
              >
                Student Login
              </button>
              <button
                type="button"
                className={`portal-tab ${
                  authPage === "updater-login" ? "active updater" : ""
                }`}
                onClick={() => switchAuthPage("updater-login")}
              >
                Lesson Updater Login
              </button>
            </nav>

            {authPage === "updater-login" ? (
              <UpdaterLogin
                onAuthenticated={handleAuthenticated}
                onSwitchToStudent={() => switchAuthPage("student-login")}
              />
            ) : (
              <StudentLogin
                onAuthenticated={handleAuthenticated}
                onSwitchToUpdater={() => switchAuthPage("updater-login")}
              />
            )}
          </>
        ) : (
          <>
            <nav className="top-nav" aria-label="Workspace navigation">
              <button
                type="button"
                className={`nav-tab ${!isHistoryView ? "active" : ""}`}
                onClick={() => {
                  setView("lessons");
                  setSelectedLesson(null);
                  setQuizResult(null);
                }}
              >
                {isUpdater ? "Manage Lessons" : "Lessons"}
              </button>
              <button
                type="button"
                className={`nav-tab ${isHistoryView ? "active" : ""}`}
                onClick={() => setView("history")}
              >
                {isUpdater ? "Student History" : "My History"}
              </button>
            </nav>

            {view === "history" && <StudentHistory role={authUser.role} />}

            {view === "summary" && selectedLesson && (
              <Summary
                lesson={selectedLesson}
                role={authUser.role}
                onBack={() => {
                  setSelectedLesson(null);
                  setView("lessons");
                }}
                onStartQuiz={() => setView("quiz")}
                onAskDoubt={() => setView("doubts")}
              />
            )}

            {view === "doubts" && selectedLesson && (
              <DoubtChat
                lesson={selectedLesson}
                onBack={() => setView("summary")}
              />
            )}

            {view === "quiz" && selectedLesson && (
              <Quiz
                lesson={selectedLesson}
                onBack={() => setView("summary")}
                onComplete={(result) => {
                  setQuizResult(result);
                  setView("results");
                }}
              />
            )}

            {view === "results" && selectedLesson && quizResult && (
              <Results
                lesson={selectedLesson}
                result={quizResult}
                onBackToSummary={() => setView("summary")}
                onRetake={() => {
                  setQuizResult(null);
                  setView("quiz");
                }}
              />
            )}

            {(view === "lessons" || (!isHistoryView && !selectedLesson)) && (
              <UploadLesson
                role={authUser.role}
                onLessonReady={openLessonSummary}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
