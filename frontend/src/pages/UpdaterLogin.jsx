import { useState } from "react";
import { loginAccount, registerAccount } from "../api/client";

// Separate Lesson Updater Login / Registration page (role="updater").
export default function UpdaterLogin({ onAuthenticated, onSwitchToStudent }) {
  const [authMode, setAuthMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError("Please enter your username and password.");
      return;
    }
    if (authMode === "register" && !fullName.trim()) {
      setError("Please enter your full name.");
      return;
    }

    setLoading(true);
    try {
      const result =
        authMode === "login"
          ? await loginAccount({
              username: cleanUser,
              password,
              role: "updater",
            })
          : await registerAccount({
              username: cleanUser,
              full_name: fullName.trim(),
              password,
              role: "updater",
            });
      onAuthenticated(result);
    } catch (err) {
      setError(err.message || "Lesson Updater login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrapper">
      <section className="card updater-card">
        <div className="role-header">
          <span className="badge-pill updater-pill">Lesson Updater Portal</span>
        </div>
        <h2 className="section-title">Lesson Updater Login</h2>
        <p className="section-subtitle">
          Sign in to upload lessons, manage study material, and review every
          student&apos;s learning history.
        </p>

        <div className="segmented-control" role="tablist" aria-label="Updater auth mode">
          <button
            type="button"
            role="tab"
            aria-selected={authMode === "login"}
            className={`segment-btn ${authMode === "login" ? "active" : ""}`}
            onClick={() => {
              setAuthMode("login");
              setError("");
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === "register"}
            className={`segment-btn ${authMode === "register" ? "active" : ""}`}
            onClick={() => {
              setAuthMode("register");
              setError("");
            }}
          >
            New Updater
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {authMode === "register" && (
            <div className="form-field">
              <label className="field-label" htmlFor="updater-fullname">
                Full Name
              </label>
              <input
                id="updater-fullname"
                type="text"
                className="text-input"
                placeholder="e.g., Prof. Kavitha Nair"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={loading}
              />
            </div>
          )}

          <div className="form-field">
            <label className="field-label" htmlFor="updater-username">
              Updater Username
            </label>
            <input
              id="updater-username"
              type="text"
              className="text-input"
              placeholder="e.g., kavitha_teacher"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
              autoComplete="username"
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="updater-password">
              Password
            </label>
            <input
              id="updater-password"
              type="password"
              className="text-input"
              placeholder="Enter password (min 4 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              autoComplete={
                authMode === "login" ? "current-password" : "new-password"
              }
            />
          </div>

          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="primary-btn" disabled={loading}>
            {loading && <span className="spinner" aria-hidden="true" />}
            {loading
              ? "Signing in..."
              : authMode === "login"
              ? "Sign In as Lesson Updater"
              : "Create Updater Account"}
          </button>
        </form>
      </section>

      <div className="auth-switch-card">
        <span>Are you a Student?</span>
        <button
          type="button"
          className="link-btn"
          onClick={onSwitchToStudent}
        >
          Go to Student Login →
        </button>
      </div>
    </div>
  );
}
