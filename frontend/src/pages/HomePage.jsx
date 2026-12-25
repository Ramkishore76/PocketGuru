import { useMemo, useState } from "react";
import {
  CategoryIcon,
  ClockIcon,
  FeatureIcon,
  SearchIcon,
  StarIcon,
  UsersIcon,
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

const FEATURED_COURSES = [
  {
    id: "featured-web",
    title: "Modern Web Development & React",
    instructor: "Prof. Kavitha Nair",
    category: "Web Development",
    rating: "4.9",
    duration: "8 Weeks",
    enrolled: "1,420 students",
    price: "Free",
    isFree: true,
    image: "/images/course-web.jpg",
    artVariant: "web",
  },
  {
    id: "featured-cn",
    title: "Computer Networks & Protocols Lab",
    instructor: "Dr. Arjun Subramanian",
    category: "Cybersecurity",
    rating: "4.8",
    duration: "6 Weeks",
    enrolled: "980 students",
    price: "Free",
    isFree: true,
    image: null,
    artVariant: "cyber",
  },
  {
    id: "featured-ai",
    title: "Foundations of Artificial Intelligence",
    instructor: "Meera Krishnan",
    category: "Artificial Intelligence",
    rating: "4.9",
    duration: "7 Weeks",
    enrolled: "1,850 students",
    price: "Free",
    isFree: true,
    image: null,
    artVariant: "ai",
  },
  {
    id: "featured-ds",
    title: "Data Science & Practical Analytics",
    instructor: "Rohan Deshmukh",
    category: "Data Science",
    rating: "4.7",
    duration: "6 Weeks",
    enrolled: "1,120 students",
    price: "Free",
    isFree: true,
    image: null,
    artVariant: "data",
  },
  {
    id: "featured-prog",
    title: "Python & Problem Solving Mastery",
    instructor: "Ananya Iyer",
    category: "Programming",
    rating: "4.8",
    duration: "5 Weeks",
    enrolled: "2,040 students",
    price: "Free",
    isFree: true,
    image: null,
    artVariant: "programming",
  },
  {
    id: "featured-ux",
    title: "UI/UX Design for Modern Apps",
    instructor: "Siddharth Menon",
    category: "UI/UX Design",
    rating: "4.8",
    duration: "4 Weeks",
    enrolled: "790 students",
    price: "Free",
    isFree: true,
    image: null,
    artVariant: "design",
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

const TESTIMONIALS = [
  {
    name: "Priya Dharshini",
    course: "Computer Networks & Protocols",
    initials: "PD",
    avatarTone: "blue",
    rating: 5,
    quote:
      "The 4-line topic stanzas made huge PDF manuals so easy to revise before exams, even when my hostel Wi-Fi dropped.",
  },
  {
    name: "Aarav Sharma",
    course: "Modern Web Development",
    initials: "AS",
    avatarTone: "purple",
    rating: 5,
    quote:
      "Quizzes being ready right after lesson upload saves so much time. Seeing weak and strong topics keeps me focused.",
  },
  {
    name: "Keerthana Raj",
    course: "Foundations of Artificial Intelligence",
    initials: "KR",
    avatarTone: "indigo",
    rating: 5,
    quote:
      "Asking doubts offline and getting instant explanations straight from the saved lesson notes feels like a real pocket tutor.",
  },
];

function CourseArtwork({ variant }) {
  const configs = {
    cyber: { icon: "cyber", label: "Networks & Security", cls: "art-cyber" },
    ai: { icon: "ai", label: "Smart AI Learning", cls: "art-ai" },
    data: { icon: "data", label: "Analytics & Insights", cls: "art-data" },
    programming: { icon: "programming", label: "Code & Logic", cls: "art-prog" },
    design: { icon: "design", label: "Creative UI/UX", cls: "art-design" },
    web: { icon: "web", label: "Modern Web", cls: "art-web" },
  };
  const cfg = configs[variant] || configs.web;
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

// Modern, responsive EdTech homepage preserving PocketGuru's existing logic, auth, and live lessons.
// Note: intentionally omits any statistics section or numerical achievement counters.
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

  // Blend real uploaded PocketGuru lessons (when available) with curated showcase courses.
  const allCourses = useMemo(() => {
    const mappedLive = (Array.isArray(liveLessons) ? liveLessons : [])
      .slice(0, 3)
      .map((lesson, idx) => ({
        id: `live-${lesson.id}`,
        lessonObj: lesson,
        title: lesson.title,
        instructor: "PocketGuru Faculty",
        category:
          lesson.source_type === "pdf"
            ? "Cybersecurity"
            : "Programming",
        rating: "4.9",
        duration: `${Math.max(1, Number(lesson.chunk_count || 1))} ${
          Number(lesson.chunk_count || 1) === 1 ? "Section" : "Sections"
        }`,
        enrolled: lesson.has_quiz ? "Quiz Ready" : "Interactive",
        price: "Free",
        isFree: true,
        image: idx === 0 ? "/images/course-web.jpg" : null,
        artVariant: idx % 2 === 0 ? "cyber" : "ai",
        isLiveLesson: true,
      }));

    // Keep grid clean with unique titles (show live uploaded lessons first if any).
    const seen = new Set(mappedLive.map((c) => c.title.toLowerCase()));
    const rest = FEATURED_COURSES.filter(
      (c) => !seen.has(c.title.toLowerCase())
    );
    return [...mappedLive, ...rest].slice(0, 6);
  }, [liveLessons]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allCourses.filter((course) => {
      const catMatch =
        !selectedCategory || course.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        course.title.toLowerCase().includes(q) ||
        course.instructor.toLowerCase().includes(q) ||
        course.category.toLowerCase().includes(q)
      );
    });
  }, [allCourses, searchQuery, selectedCategory]);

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
                placeholder="Search courses, topics, or skills..."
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
              Choose a learning path designed to build practical skills step by
              step.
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

      {/* Featured Courses */}
      <section id="courses" className="ed-section">
        <div className="ed-container">
          <div className="ed-section-header ed-header-row">
            <div>
              <span className="ed-section-tag">Top Picks</span>
              <h2 className="ed-section-title">Featured Courses</h2>
              <p className="ed-section-subtitle">
                Interactive lessons complete with summaries, quizzes, and doubt
                support.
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
                No courses matched your filter. Try another search term or view
                all courses.
              </p>
              <button
                type="button"
                className="ed-btn ed-btn-primary"
                onClick={() => {
                  onSelectCategory("");
                  setSearchQuery("");
                }}
              >
                Show All Courses
              </button>
            </div>
          ) : (
            <div className="ed-courses-grid">
              {filteredCourses.map((course) => (
                <article key={course.id} className="ed-course-card">
                  <div className="ed-course-thumb">
                    {course.image ? (
                      <img
                        src={course.image}
                        alt={course.title}
                        className="ed-course-img"
                        loading="lazy"
                      />
                    ) : (
                      <CourseArtwork variant={course.artVariant} />
                    )}
                    <span className="ed-course-badge">
                      {course.isLiveLesson ? "Uploaded Lesson" : course.category}
                    </span>
                  </div>

                  <div className="ed-course-body">
                    <h3 className="ed-course-title">{course.title}</h3>
                    <p className="ed-course-instructor">{course.instructor}</p>

                    <div className="ed-course-rating">
                      <span className="ed-rating-num">{course.rating}</span>
                      <span className="ed-stars" aria-label={`${course.rating} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <StarIcon key={s} size={14} filled />
                        ))}
                      </span>
                    </div>

                    <div className="ed-course-meta">
                      <span>
                        <ClockIcon size={14} /> {course.duration}
                      </span>
                      <span>
                        <UsersIcon size={14} /> {course.enrolled}
                      </span>
                    </div>

                    <div className="ed-course-footer">
                      <span
                        className={`ed-course-price ${
                          course.isFree ? "free" : ""
                        }`}
                      >
                        {course.price}
                      </span>
                      <button
                        type="button"
                        className="ed-btn ed-btn-primary ed-btn-sm"
                        onClick={() => onOpenCourse(course)}
                      >
                        Enroll Now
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

      {/* Student Testimonials */}
      <section className="ed-section">
        <div className="ed-container">
          <div className="ed-section-header">
            <span className="ed-section-tag">Learner Voices</span>
            <h2 className="ed-section-title">Student Testimonials</h2>
            <p className="ed-section-subtitle">
              Hear how students use PocketGuru to revise faster and build real
              confidence.
            </p>
          </div>

          <div className="ed-testimonials-grid">
            {TESTIMONIALS.map((t) => (
              <article key={t.name} className="ed-testimonial-card">
                <div className="ed-stars" aria-label={`${t.rating} stars`}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <StarIcon key={s} size={15} filled={s <= t.rating} />
                  ))}
                </div>
                <p className="ed-testimonial-quote">&ldquo;{t.quote}&rdquo;</p>
                <div className="ed-testimonial-author">
                  <div className={`ed-avatar avatar-${t.avatarTone}`} aria-hidden="true">
                    {t.initials}
                  </div>
                  <div>
                    <strong>{t.name}</strong>
                    <span>{t.course}</span>
                  </div>
                </div>
              </article>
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
              Join thousands of learners and start building the skills you need
              for tomorrow.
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
