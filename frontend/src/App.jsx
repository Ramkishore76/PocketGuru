import { useState } from "react";
import Summary from "./pages/Summary";
import UploadLesson from "./pages/UploadLesson";

// Root React component for PocketGuru (Page 1: UploadLesson and Summary).
export default function App() {
  const [selectedLesson, setSelectedLesson] = useState(null);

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
        </div>
      </header>

      <main className="main-container">
        {selectedLesson ? (
          <Summary
            lesson={selectedLesson}
            onBack={() => setSelectedLesson(null)}
          />
        ) : (
          <UploadLesson onLessonReady={(lesson) => setSelectedLesson(lesson)} />
        )}
      </main>
    </div>
  );
}
