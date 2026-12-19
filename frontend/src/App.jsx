import { useEffect, useState } from "react";
import { initOfflineSync } from "./api/client";
import OfflineIndicator from "./components/OfflineIndicator";
import Quiz from "./pages/Quiz";
import Results from "./pages/Results";
import Summary from "./pages/Summary";
import UploadLesson from "./pages/UploadLesson";

// Root React component with offline sync setup and mobile-first navigation.
export default function App() {
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [view, setView] = useState("upload");
  const [quizResult, setQuizResult] = useState(null);

  useEffect(() => {
    const cleanup = initOfflineSync();
    return cleanup;
  }, []);

  function openLessonSummary(lesson) {
    setSelectedLesson(lesson);
    setQuizResult(null);
    setView("summary");
  }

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
      </header>

      <main className="main-container">
        {view === "summary" && selectedLesson && (
          <Summary
            lesson={selectedLesson}
            onBack={() => {
              setSelectedLesson(null);
              setView("upload");
            }}
            onStartQuiz={() => setView("quiz")}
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

        {(view === "upload" || !selectedLesson) && (
          <UploadLesson onLessonReady={openLessonSummary} />
        )}
      </main>
    </div>
  );
}
