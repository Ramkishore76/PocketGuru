import { useMemo, useState } from "react";
import {
  CategoryIcon,
  ClockIcon,
  FeatureIcon,
  SearchIcon,
} from "../components/Icons";

const CATEGORIES = [
  {
    id: "Web Development",
    title: "Web Development",
    subtitle: "HTML, CSS, React & full-stack apps",
    icon: "web",
    tone: "blue",
  },
  {
    id: "Programming",
    title: "Programming",
    subtitle: "Python, Java, C++ & logic building",
    icon: "programming",
    tone: "purple",
  },
  {
    id: "Artificial Intelligence",
    title: "Artificial Intelligence",
    subtitle: "LLMs, ML models & smart tutors",
    icon: "ai",
    tone: "indigo",
  },
  {
    id: "Data Science",
    title: "Data Science",
    subtitle: "Analytics, SQL & data visualization",
    icon: "data",
    tone: "sky",
  },
  {
    id: "UI/UX Design",
    title: "UI/UX Design",
    subtitle: "Wireframes, Figma & modern interfaces",
    icon: "design",
    tone: "lavender",
  },
  {
    id: "Cybersecurity",
    title: "Cybersecurity",
    subtitle: "Networks, protocols & ethical defense",
    icon: "cyber",
    tone: "teal",
  },
];

const WHY_CHOOSE_US = [
  {
    icon: "pace",
    title: "Learn at Your Own Pace",
    desc: "Save lessons offline and study stanza-wise summaries anytime, even without an internet connection.",
    tone: "blue",
  },
  {
    icon: "expert",
    title: "Expert Instructors",
    desc: "Lesson updaters upload curated PDFs and notes structured into easy-to-follow topics and FAQs.",
    tone: "purple",
  },
  {
    icon: "interactive",
    title: "Interactive Learning",
    desc: "Attempt topic-tagged practice quizzes immediately and ask doubts with normal or simpler explanations.",
    tone: "indigo",
  },
  {
    icon: "certificate",
    title: "Certificates of Completion",
    desc: "Earn motivating skill badges, streaks, and completion milestones as you master every lesson.",
    tone: "sky",
  },
  {
    icon: "progress",
    title: "Track Your Learning Progress",
    desc: "Personal history dashboards track every quiz score, topic breakdown, doubt asked, and study streak.",
    tone: "lavender",
  },
  {
    icon: "affordable",
    title: "Affordable Courses",
    desc: "Accessible, student-first smart education built to stay lightweight, mobile-friendly, and free to start.",
    tone: "teal",
  },
];

function CourseArtwork({ variant }) {
  const configs = {
    pdf: { icon: "cyber", label: "PDF Lesson", cls: "art-cyber" },
    text: { icon: "programming", label: "Text Notes", cls: "art-prog" },
    image: { icon: "design", label: "Image Notes", cls: "art-design" },
  };
  const cfg = configs[variant] || configs.pdf;
  return (
    <div className={`ed-course-art ${cfg.cls}`} aria-hidden="true">
      <div className="ed-art-orb ed-art-orb-1" />
      <div className="ed-art-orb ed-art-orb-2" />
      <div className="ed-art-icon-wrap">
        <CategoryIcon name={cfg.icon} size={34} />
      </div>
      <span className="ed-art-label">{cfg.label}</span>
    </div>
  );
}

// Modern, responsive EdTech homepage displaying ONLY real manually uploaded courses/lessons.
// Contains no demo courses, no demo user testimonials, and no statistics/counters section.
export default function HomePage({
  liveLessons = [],
  onStartLearning,
  onExploreCourses,
  onOpenCourse,
  onSignUpFree,
  selectedCategory,
  onSelectCategory,
}) {
  const [searchQuery, setSearchQuery] = useState("");

  // Strictly display real courses/lessons stored in the database.
  const courses = useMemo(
    () =>
      (Array.isArray(liveLessons) ? liveLessons : []).map((lesson) => ({
        id: `live-${lesson.id}`,
        lessonObj: lesson,
        title: lesson.title,
        preview: lesson.preview || "",
        sourceType: String(lesson.source_type || "text").toLowerCase(),
        sectionsLabel: `${Math.max(1, Number(lesson.chunk_count || 1))} ${
          Number(lesson.chunk_count || 1) === 1 ? "Section" : "Sections"
        }`,
        readyLabel:
          lesson.has_summary && lesson.has_quiz && lesson.has_faq
            ? "Offline Ready"
            : lesson.has_quiz
            ? "Quiz Ready"
            : "Lesson Available",
      })),
    [liveLessons]
  );

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cat = (selectedCategory || "").trim().toLowerCase();
    return courses.filter((course) => {
      const hay = `${course.title} ${course.preview}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (cat && !hay.includes(cat)) {
        // Match closely related keywords for common categories.
        if (
          cat === "cybersecurity" &&
          /(network|protocol|tcp|udp|security|arp|dns|http|crc)/.test(hay)
        ) {
          return true;
        }
        return false;
      }
      return true;
    });
  }, [courses, searchQuery, selectedCategory]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    if (onExploreCourses) onExploreCourses();
  }

  return (
    <div className="ed-home">
      {/* Hero Section */}
      <section id="home" className="ed-hero">
        <div className="ed-hero-glow ed-hero-glow-1" aria-hidden="true" />
        <div className="ed-hero-glow ed-hero-glow-2" aria-hidden="true" />

        <div className="ed-container ed-hero-grid">
          <div className="ed-hero-content">
            <span className="ed-eyebrow">
              Smart Education · Online &amp; Offline Learning
            </span>
            <h1 className="ed-hero-title">
              Unlock Your Potential{" "}
              <span className="ed-gradient-text">Through Learning</span>
            </h1>
            <p className="ed-hero-subtitle">
              Learn new skills, explore exciting courses, and build your future
              with our interactive online learning platform.
            </p>

            <form className="ed-search-bar" onSubmit={handleSearchSubmit}>
              <span className="ed-search-icon">
                <SearchIcon size={18} />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search uploaded courses or topics..."
                aria-label="Search courses"
              />
              <button type="submit" className="ed-btn ed-btn-primary">
                Search
              </button>
            </form>

            <div className="ed-hero-actions">
              <button
                type="button"
                className="ed-btn ed-btn-primary ed-btn-lg"
                onClick={onExploreCourses}
              >
                Explore Courses
              </button>
              <button
                type="button"
                className="ed-btn ed-btn-outline ed-btn-lg"
                onClick={onStartLearning}
              >
                Start Learning
              </button>
            </div>
          </div>

          <div className="ed-hero-visual">
            <div className="ed-hero-image-card">
              <img
                src="/images/hero-students.jpg"
                alt="Students learning together with laptops on PocketGuru"
                className="ed-hero-img"
              />
            </div>

            <div className="ed-float-chip ed-float-1" aria-hidden="true">
              <span className="ed-float-dot dot-blue" />
              <span>Offline Ready Study</span>
            </div>
            <div className="ed-float-chip ed-float-2" aria-hidden="true">
              <span className="ed-float-dot dot-purple" />
              <span>4-Line Stanza Notes</span>
            </div>
            <div className="ed-float-chip ed-float-3" aria-hidden="true">
              <span className="ed-float-dot dot-indigo" />
              <span>Instant Quiz &amp; Doubt Tutor</span>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Course Categories */}
      <section id="categories" className="ed-section ed-section-alt">
        <div className="ed-container">
          <div className="ed-section-header">
            <span className="ed-section-tag">Discover Topics</span>
            <h2 className="ed-section-title">Popular Course Categories</h2>
            <p className="ed-section-subtitle">
              Filter uploaded courses by subject area.
            </p>
          </div>

          <div className="ed-category-grid">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`ed-category-card cat-${cat.tone} ${
                    active ? "active" : ""
                  }`}
                  onClick={() => {
                    onSelectCategory(active ? "" : cat.id);
                    if (onExploreCourses) onExploreCourses();
                  }}
                >
                  <div className="ed-category-icon">
                    <CategoryIcon name={cat.icon} size={24} />
                  </div>
                  <h3 className="ed-category-title">{cat.title}</h3>
                  <p className="ed-category-sub">{cat.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Published Courses (Strictly real manually uploaded lessons) */}
      <section id="courses" className="ed-section">
        <div className="ed-container">
          <div className="ed-section-header ed-header-row">
            <div>
              <span className="ed-section-tag">Available Now</span>
              <h2 className="ed-section-title">Published Courses</h2>
              <p className="ed-section-subtitle">
                Courses and lessons uploaded by your Lesson Updaters.
              </p>
            </div>

            {(selectedCategory || searchQuery.trim()) && (
              <button
                type="button"
                className="ed-btn ed-btn-outline"
                onClick={() => {
                  onSelectCategory("");
                  setSearchQuery("");
                }}
              >
                Clear Filter
              </button>
            )}
          </div>

          {filteredCourses.length === 0 ? (
            <div className="ed-empty-courses">
              <p>
                {courses.length === 0
                  ? "No courses have been uploaded yet. Once a Lesson Updater adds a lesson, it will appear here automatically."
                  : "No uploaded courses matched your search or category filter."}
              </p>
              {courses.length > 0 && (
                <button
                  type="button"
                  className="ed-btn ed-btn-primary"
                  onClick={() => {
                    onSelectCategory("");
                    setSearchQuery("");
                  }}
                >
                  Show All Uploaded Courses
                </button>
              )}
            </div>
          ) : (
            <div className="ed-courses-grid">
              {filteredCourses.map((course) => (
                <article key={course.id} className="ed-course-card">
                  <div className="ed-course-thumb">
                    <CourseArtwork variant={course.sourceType} />
                    <span className="ed-course-badge">
                      {course.sourceType.toUpperCase()}
                    </span>
                  </div>

                  <div className="ed-course-body">
                    <h3 className="ed-course-title">{course.title}</h3>
                    <p className="ed-course-instructor">
                      {course.preview
                        ? `${course.preview.slice(0, 110)}${
                            course.preview.length > 110 ? "..." : ""
                          }`
                        : "Manually uploaded lesson"}
                    </p>

                    <div className="ed-course-meta">
                      <span>
                        <ClockIcon size={14} /> {course.sectionsLabel}
                      </span>
                      <span>{course.readyLabel}</span>
                    </div>

                    <div className="ed-course-footer">
                      <span className="ed-course-price free">Free</span>
                      <button
                        type="button"
                        className="ed-btn ed-btn-primary ed-btn-sm"
                        onClick={() => onOpenCourse(course)}
                      >
                        Start Lesson
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Why Choose Us */}
      <section id="about" className="ed-section ed-section-alt">
        <div className="ed-container">
          <div className="ed-section-header">
            <span className="ed-section-tag">Why PocketGuru</span>
            <h2 className="ed-section-title">Why Choose Us</h2>
            <p className="ed-section-subtitle">
              Designed for modern learners to study effectively, efficiently,
              flexibly, and comfortably.
            </p>
          </div>

          <div className="ed-features-grid">
            {WHY_CHOOSE_US.map((item) => (
              <div key={item.title} className="ed-feature-card">
                <div className={`ed-feature-icon tone-${item.tone}`}>
                  <FeatureIcon name={item.icon} size={24} />
                </div>
                <h3 className="ed-feature-title">{item.title}</h3>
                <p className="ed-feature-desc">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Call to Action */}
      <section className="ed-cta-section">
        <div className="ed-container">
          <div className="ed-cta-card">
            <div className="ed-cta-orb ed-cta-orb-1" aria-hidden="true" />
            <div className="ed-cta-orb ed-cta-orb-2" aria-hidden="true" />
            <h2 className="ed-cta-title">Your Learning Journey Starts Here!</h2>
            <p className="ed-cta-desc">
              Sign in or create your free student account to access uploaded
              courses, practice quizzes, and saved study history.
            </p>
            <button
              type="button"
              className="ed-btn ed-btn-white ed-btn-lg"
              onClick={onSignUpFree}
            >
              Get Started for Free
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
