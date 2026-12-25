import { useCallback, useEffect, useState } from "react";
import {
  fetchCurrentUser,
  getStoredAuth,
  initOfflineSync,
  listLessons,
  logoutAccount,
} from "./api/client";
import Footer from "./components/Footer";
import Navbar from "./components/Navbar";
import DoubtChat from "./pages/DoubtChat";
import HomePage from "./pages/HomePage";
import Quiz from "./pages/Quiz";
import Results from "./pages/Results";
import StudentHistory from "./pages/StudentHistory";
import StudentLogin from "./pages/StudentLogin";
import Summary from "./pages/Summary";
import UpdaterLogin from "./pages/UpdaterLogin";
import UploadLesson from "./pages/UploadLesson";
import UploadStatus from "./pages/UploadStatus";
import UpdaterHome from "./pages/UpdaterHome";

function getInitialRoute() {
  if (typeof window === "undefined") return "home";
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  if (path.includes("updater-login") || hash.includes("updater-login")) {
    return "updater-login";
  }
  if (path.includes("student-login") || hash.includes("student-login")) {
    return "student-login";
  }
  if (path.startsWith("/student") || path.startsWith("/updater")) {
    return "workspace";
  }
  return "home";
}

function pushRoute(routePath) {
  if (typeof window === "undefined" || !window.history?.pushState) return;
  if (window.location.pathname !== routePath) {
    window.history.pushState({}, "", routePath);
  }
}

// Root React component combining the modern EdTech homepage with PocketGuru's
// dedicated Student workspace and isolated Lesson Updater Console
// (Courses & Manage Lessons, Upload Status, Student History).
export default function App() {
  const [authUser, setAuthUser] = useState(() => getStoredAuth()?.user || null);
  const [checkingSession, setCheckingSession] = useState(() =>
    Boolean(getStoredAuth())
  );
  const [route, setRoute] = useState(() => {
    const stored = getStoredAuth()?.user;
    if (stored?.role === "updater") return "workspace";
    return getInitialRoute();
  });
  const [studentAuthInitialMode, setStudentAuthInitialMode] = useState("login");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [liveLessons, setLiveLessons] = useState([]);

  const [selectedLesson, setSelectedLesson] = useState(null);
  const [view, setView] = useState("lessons");
  const [quizResult, setQuizResult] = useState(null);
  const [lastUploadResult, setLastUploadResult] = useState(null);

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
          if (verifiedUser?.role === "updater") {
            setRoute("workspace");
          }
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

  // Load real uploaded lessons for the public/student homepage Featured Courses section.
  useEffect(() => {
    if (authUser?.role === "updater") return undefined;
    let active = true;
    listLessons()
      .then((items) => {
        if (active && Array.isArray(items)) {
          setLiveLessons(items);
        }
      })
      .catch(() => {
        // Homepage falls back cleanly to curated showcase courses if offline.
      });
    return () => {
      active = false;
    };
  }, [authUser]);

  useEffect(() => {
    function handlePopState() {
      if (authUser?.role === "updater") {
        setRoute("workspace");
        return;
      }
      setRoute(getInitialRoute());
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [authUser]);

  const scrollToTop = () => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const goHome = useCallback(() => {
    if (authUser?.role === "updater") {
      setRoute("workspace");
      setView("lessons");
      setSelectedLesson(null);
      setQuizResult(null);
      pushRoute("/updater");
      scrollToTop();
      return;
    }
    setRoute("home");
    pushRoute("/");
    scrollToTop();
  }, [authUser]);

  const navigateToSection = useCallback((sectionId) => {
    setRoute("home");
    pushRoute("/");
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  }, []);

  const openStudentAuth = useCallback((mode = "login") => {
    setStudentAuthInitialMode(mode);
    setRoute("student-login");
    pushRoute("/student-login");
    scrollToTop();
  }, []);

  const openUpdaterAuth = useCallback(() => {
    setRoute("updater-login");
    pushRoute("/updater-login");
    scrollToTop();
  }, []);

  const selectUpdaterView = useCallback((nextView) => {
    setRoute("workspace");
    setView(nextView);
    setSelectedLesson(null);
    setQuizResult(null);
    pushRoute("/updater");
    scrollToTop();
  }, []);

  const goMyLearning = useCallback(() => {
    if (authUser) {
      setRoute("workspace");
      setView("lessons");
      setSelectedLesson(null);
      setQuizResult(null);
      pushRoute(authUser.role === "updater" ? "/updater" : "/student");
      scrollToTop();
    } else {
      openStudentAuth("login");
    }
  }, [authUser, openStudentAuth]);

  const handleAuthenticated = useCallback((result) => {
    const user = result?.user || null;
    setAuthUser(user);
    setSelectedLesson(null);
    setQuizResult(null);
    setView("lessons");
    setRoute("workspace");
    pushRoute(user?.role === "updater" ? "/updater" : "/student");
    scrollToTop();
  }, []);

  const handleLogout = useCallback(async () => {
    const lastRole = authUser?.role;
    await logoutAccount();
    setAuthUser(null);
    setSelectedLesson(null);
    setQuizResult(null);
    setLastUploadResult(null);
    setView("lessons");
    const target = lastRole === "updater" ? "updater-login" : "student-login";
    setStudentAuthInitialMode("login");
    setRoute(target);
    pushRoute(target === "updater-login" ? "/updater-login" : "/student-login");
    scrollToTop();
  }, [authUser]);

  const handleOpenCourse = useCallback(
    (course) => {
      if (authUser && course?.lessonObj) {
        setSelectedLesson(course.lessonObj);
        setQuizResult(null);
        setView("summary");
        setRoute("workspace");
        pushRoute(authUser.role === "updater" ? "/updater" : "/student");
        scrollToTop();
        return;
      }
      if (authUser) {
        goMyLearning();
        return;
      }
      openStudentAuth("login");
    },
    [authUser, goMyLearning, openStudentAuth]
  );

  function openLessonSummary(lesson) {
    if (lesson?.prepSummary) {
      setLastUploadResult({
        title: lesson.title,
        summary_ready: lesson.prepSummary.summaryReady,
        quiz_id: lesson.prepSummary.quizQuestionCount > 0 ? true : null,
        quiz_question_count: lesson.prepSummary.quizQuestionCount,
        faq_ready: lesson.prepSummary.faqReady,
        warnings: lesson.prepSummary.warnings || [],
      });
    }
    setSelectedLesson(lesson);
    setQuizResult(null);
    setView("summary");
    scrollToTop();
  }

  const isUpdater = authUser?.role === "updater";
  const isHistoryView = view === "history";
  const isStatusView = view === "status";
  const showHome =
    !isUpdater &&
    (route === "home" || (!authUser && route === "workspace" && !checkingSession));
  const showAuth =
    !authUser && (route === "student-login" || route === "updater-login");
  const showWorkspace = authUser && (route === "workspace" || isUpdater);

  return (
    <div className="app-shell">
      <Navbar
        authUser={authUser}
        updaterView={view}
        onSelectUpdaterView={selectUpdaterView}
        onGoHome={goHome}
        onNavigateSection={navigateToSection}
        onGoLogin={() => openStudentAuth("login")}
        onGoSignUp={() => openStudentAuth("register")}
        onGoMyLearning={goMyLearning}
        onLogout={handleLogout}
      />

      {showHome ? (
        <main className="ed-main">
          <HomePage
            liveLessons={liveLessons}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            onStartLearning={goMyLearning}
            onExploreCourses={() => navigateToSection("courses")}
            onOpenCourse={handleOpenCourse}
            onSignUpFree={() => openStudentAuth("register")}
          />
          <Footer
            onGoHome={goHome}
            onNavigateSection={navigateToSection}
            onGoStudentLogin={() => openStudentAuth("login")}
            onGoUpdaterLogin={openUpdaterAuth}
            onSelectCategory={(cat) => {
              setSelectedCategory(cat);
              navigateToSection("courses");
            }}
          />
        </main>
      ) : (
        <main className={`main-container ${isUpdater ? "updater-container" : ""}`}>
          {checkingSession ? (
            <section className="card">
              <div className="loading-box" role="status">
                <span className="spinner" aria-hidden="true" />
                <span>Checking your session...</span>
              </div>
            </section>
          ) : showAuth ? (
            <>
              <nav className="portal-switcher" aria-label="Choose login portal">
                <button
                  type="button"
                  className={`portal-tab ${
                    route === "student-login" ? "active student" : ""
                  }`}
                  onClick={() => openStudentAuth("login")}
                >
                  Student Login
                </button>
                <button
                  type="button"
                  className={`portal-tab ${
                    route === "updater-login" ? "active updater" : ""
                  }`}
                  onClick={openUpdaterAuth}
                >
                  Lesson Updater Login
                </button>
              </nav>

              {route === "updater-login" ? (
                <UpdaterLogin
                  onAuthenticated={handleAuthenticated}
                  onSwitchToStudent={() => openStudentAuth("login")}
                />
              ) : (
                <StudentLogin
                  key={studentAuthInitialMode}
                  initialMode={studentAuthInitialMode}
                  onAuthenticated={handleAuthenticated}
                  onSwitchToUpdater={openUpdaterAuth}
                />
              )}
            </>
          ) : showWorkspace ? (
            <>
              {isUpdater ? (
                <nav
                  className="top-nav updater-top-nav"
                  aria-label="Lesson Updater console"
                >
                  <button
                    type="button"
                    className={`nav-tab ${
                      !isHistoryView && !isStatusView ? "active updater-active" : ""
                    }`}
                    onClick={() => selectUpdaterView("lessons")}
                  >
                    Courses &amp; Manage Lessons
                  </button>
                  <button
                    type="button"
                    className={`nav-tab ${
                      isStatusView ? "active updater-active" : ""
                    }`}
                    onClick={() => selectUpdaterView("status")}
                  >
                    Upload Status
                  </button>
                  <button
                    type="button"
                    className={`nav-tab ${
                      isHistoryView ? "active updater-active" : ""
                    }`}
                    onClick={() => selectUpdaterView("history")}
                  >
                    Student History
                  </button>
                </nav>
              ) : (
                <>
                  <div className="workspace-banner">
                    <div className="user-pill">
                      <span className="role-dot student" aria-hidden="true" />
                      <span className="user-name">{authUser.full_name}</span>
                      <span className="badge-pill">Student</span>
                    </div>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={goHome}
                    >
                      ← Back to Home
                    </button>
                  </div>

                  <nav className="top-nav" aria-label="Student navigation">
                    <button
                      type="button"
                      className={`nav-tab ${!isHistoryView ? "active" : ""}`}
                      onClick={() => {
                        setView("lessons");
                        setSelectedLesson(null);
                        setQuizResult(null);
                      }}
                    >
                      Lessons
                    </button>
                    <button
                      type="button"
                      className={`nav-tab ${isHistoryView ? "active" : ""}`}
                      onClick={() => setView("history")}
                    >
                      My History
                    </button>
                  </nav>
                </>
              )}

              {view === "status" && isUpdater && (
                <UploadStatus
                  lastUploadResult={lastUploadResult}
                  onOpenLesson={openLessonSummary}
                />
              )}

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

              {view === "doubts" && selectedLesson && !isUpdater && (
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

              {(view === "lessons" ||
                (!isHistoryView && !isStatusView && !selectedLesson)) &&
                (isUpdater ? (
                  <UpdaterHome
                    updaterName={authUser.full_name}
                    onLessonReady={openLessonSummary}
                    onOpenStatus={() => selectUpdaterView("status")}
                    onOpenHistory={() => selectUpdaterView("history")}
                  />
                ) : (
                  <UploadLesson
                    role={authUser.role}
                    onLessonReady={openLessonSummary}
                  />
                ))}
            </>
          ) : null}
        </main>
      )}
    </div>
  );
}
