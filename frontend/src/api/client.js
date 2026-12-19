// Centralized HTTP client for all PocketGuru FastAPI backend calls.

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options);
  } catch {
    throw new Error(
      "Could not connect to the PocketGuru server. Make sure the backend is running."
    );
  }

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return data;
}

export async function uploadLesson({ file, text, title }) {
  const formData = new FormData();
  if (title && title.trim()) {
    formData.append("title", title.trim());
  }
  if (file) {
    formData.append("file", file);
  } else if (text && text.trim()) {
    formData.append("text", text.trim());
  }

  return requestJson("/lessons/upload", {
    method: "POST",
    body: formData,
  });
}

export async function listLessons() {
  return requestJson("/lessons", { method: "GET" });
}

export async function getLesson(lessonId) {
  return requestJson(`/lessons/${lessonId}`, { method: "GET" });
}

export async function summarizeLesson(lessonId, length = "short") {
  const query = new URLSearchParams({ length });
  return requestJson(`/lessons/${lessonId}/summarize?${query.toString()}`, {
    method: "POST",
  });
}
