// Centralized HTTP + offline IndexedDB client for PocketGuru.

import {
  getAllAttemptsLocal,
  getAttemptsForLessonLocal,
  getFaqLocal,
  getLatestQuizForLessonLocal,
  getLessonLocal,
  getLessonsLocal,
  getQuizLocal,
  getSummaryLocal,
  saveAttemptLocal,
  saveFaqLocal,
  saveLessonLocal,
  saveLessonsLocal,
  saveQuizLocal,
  saveSummaryLocal,
} from "../offline/db";
import {
  analyzeQuizLocally,
  buildOfflineEncouragement,
} from "../offline/localEngine";
import {
  flushSyncQueue,
  queueAttemptForSync,
  queueDoubtForSync,
  setupAutoSync,
} from "../offline/syncQueue";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

class NetworkError extends Error {
  constructor(message) {
    super(message);
    this.name = "NetworkError";
  }
}

function isBrowserOnline() {
  return typeof navigator === "undefined" ? true : navigator.onLine !== false;
}

async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options);
  } catch {
    throw new NetworkError(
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
  if (!isBrowserOnline()) {
    throw new Error(
      "Offline mode: connect to the internet briefly to upload a new lesson."
    );
  }

  const formData = new FormData();
  if (title && title.trim()) {
    formData.append("title", title.trim());
  }
  if (file) {
    formData.append("file", file);
  } else if (text && text.trim()) {
    formData.append("text", text.trim());
  }

  const result = await requestJson("/lessons/upload", {
    method: "POST",
    body: formData,
  });

  await saveLessonLocal({
    id: result.lesson_id,
    title: result.title,
    source_type: result.source_type,
    chunk_count: result.chunk_count,
    preview: result.preview,
  }).catch(() => {});

  return result;
}

export async function listLessons() {
  if (!isBrowserOnline()) {
    return getLessonsLocal();
  }

  try {
    const items = await requestJson("/lessons", { method: "GET" });
    await saveLessonsLocal(items).catch(() => {});
    return items;
  } catch (err) {
    if (err instanceof NetworkError) {
      const local = await getLessonsLocal();
      if (local.length > 0) return local;
    }
    throw err;
  }
}

export async function getLesson(lessonId) {
  if (!isBrowserOnline()) {
    const cached = await getLessonLocal(lessonId);
    if (cached) return cached;
    throw new Error("Offline mode: this lesson is not saved locally yet.");
  }

  try {
    const lesson = await requestJson(`/lessons/${lessonId}`, { method: "GET" });
    await saveLessonLocal(lesson).catch(() => {});
    return lesson;
  } catch (err) {
    if (err instanceof NetworkError) {
      const cached = await getLessonLocal(lessonId);
      if (cached) return cached;
    }
    throw err;
  }
}

export async function summarizeLesson(lessonId, length = "short") {
  if (!isBrowserOnline()) {
    const cached = await getSummaryLocal(lessonId, length);
    if (cached) return { ...cached, cached: true };
    throw new Error(
      `Offline mode: no ${length} summary is cached for this lesson yet.`
    );
  }

  const query = new URLSearchParams({ length });
  try {
    const data = await requestJson(
      `/lessons/${lessonId}/summarize?${query.toString()}`,
      { method: "POST" }
    );
    await saveSummaryLocal(lessonId, length, data).catch(() => {});
    return data;
  } catch (err) {
    if (err instanceof NetworkError) {
      const cached = await getSummaryLocal(lessonId, length);
      if (cached) return { ...cached, cached: true };
    }
    throw err;
  }
}

export async function generateQuiz(lessonId, numQuestions = 10) {
  if (!isBrowserOnline()) {
    const cachedQuiz = await getLatestQuizForLessonLocal(lessonId);
    if (cachedQuiz) return { ...cachedQuiz, cached: true };
    throw new Error(
      "Offline mode: no quiz is saved locally for this lesson yet."
    );
  }

  const query = new URLSearchParams({ num_questions: String(numQuestions) });
  try {
    const quiz = await requestJson(
      `/lessons/${lessonId}/quiz?${query.toString()}`,
      { method: "POST" }
    );
    await saveQuizLocal(quiz).catch(() => {});
    return quiz;
  } catch (err) {
    if (err instanceof NetworkError) {
      const cachedQuiz = await getLatestQuizForLessonLocal(lessonId);
      if (cachedQuiz) return { ...cachedQuiz, cached: true };
    }
    throw err;
  }
}

export async function getQuiz(quizId) {
  if (!isBrowserOnline()) {
    const cached = await getQuizLocal(quizId);
    if (cached) return { ...cached, cached: true };
    throw new Error("Offline mode: quiz not found in local storage.");
  }

  try {
    const quiz = await requestJson(`/quizzes/${quizId}`, { method: "GET" });
    await saveQuizLocal(quiz).catch(() => {});
    return quiz;
  } catch (err) {
    if (err instanceof NetworkError) {
      const cached = await getQuizLocal(quizId);
      if (cached) return { ...cached, cached: true };
    }
    throw err;
  }
}

export async function submitAttemptRemote(quizId, answers) {
  return requestJson(`/quizzes/${quizId}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answers }),
  });
}

async function gradeAndQueueOffline(quizId, answers, quizOverride = null) {
  const quiz = quizOverride || (await getQuizLocal(quizId));
  if (!quiz) {
    throw new Error(
      "Offline mode: quiz questions are not available locally to grade."
    );
  }

  const analyzed = analyzeQuizLocally(quiz, answers);
  await saveAttemptLocal({ ...analyzed, synced: false });

  const lessonAttempts = await getAttemptsForLessonLocal(quiz.lesson_id);
  const allAttempts = await getAllAttemptsLocal();
  const encouragement = buildOfflineEncouragement(
    quiz.lesson_id,
    lessonAttempts,
    allAttempts
  );

  await queueAttemptForSync({
    quizId: quiz.quiz_id,
    lessonId: quiz.lesson_id,
    answers,
  });

  return {
    ...analyzed,
    queued_for_sync: true,
    encouragement,
  };
}

export async function submitQuiz(quizId, answers, quizOverride = null) {
  if (!isBrowserOnline()) {
    return gradeAndQueueOffline(quizId, answers, quizOverride);
  }

  try {
    const result = await submitAttemptRemote(quizId, answers);
    await saveAttemptLocal({ ...result, synced: true }).catch(() => {});
    return { ...result, offline: false, queued_for_sync: false };
  } catch (err) {
    if (err instanceof NetworkError) {
      return gradeAndQueueOffline(quizId, answers, quizOverride);
    }
    throw err;
  }
}

export async function getLessonEncouragement(lessonId) {
  if (!isBrowserOnline()) {
    const lessonAttempts = await getAttemptsForLessonLocal(lessonId);
    const allAttempts = await getAllAttemptsLocal();
    return buildOfflineEncouragement(lessonId, lessonAttempts, allAttempts);
  }

  try {
    return await requestJson(`/lessons/${lessonId}/encouragement`, {
      method: "POST",
    });
  } catch (err) {
    if (err instanceof NetworkError) {
      const lessonAttempts = await getAttemptsForLessonLocal(lessonId);
      const allAttempts = await getAllAttemptsLocal();
      return buildOfflineEncouragement(lessonId, lessonAttempts, allAttempts);
    }
    throw err;
  }
}

export async function sendDoubtRemote(lessonId, question, level = "normal") {
  return requestJson(`/lessons/${lessonId}/doubts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, level }),
  });
}

export async function askDoubt(lessonId, question, level = "normal") {
  if (!isBrowserOnline()) {
    await queueDoubtForSync({ lessonId, question, level });
    return {
      queued: true,
      lesson_id: Number(lessonId),
      question,
      level,
      message:
        "Offline mode: your doubt was queued and will be sent automatically when online.",
    };
  }

  try {
    return await sendDoubtRemote(lessonId, question, level);
  } catch (err) {
    if (err instanceof NetworkError) {
      await queueDoubtForSync({ lessonId, question, level });
      return {
        queued: true,
        lesson_id: Number(lessonId),
        question,
        level,
        message:
          "Connection lost: your doubt was queued and will sync automatically when online.",
      };
    }
    throw err;
  }
}

export async function getLessonFaq(lessonId) {
  if (!isBrowserOnline()) {
    const cached = await getFaqLocal(lessonId);
    if (cached) return cached;
    throw new Error("Offline mode: FAQ is not cached for this lesson yet.");
  }

  try {
    const data = await requestJson(`/lessons/${lessonId}/faq`, {
      method: "GET",
    });
    await saveFaqLocal(lessonId, data).catch(() => {});
    return data;
  } catch (err) {
    if (err instanceof NetworkError) {
      const cached = await getFaqLocal(lessonId);
      if (cached) return cached;
    }
    throw err;
  }
}

const syncSender = {
  submitAttemptRemote,
  sendDoubtRemote,
};

export function syncPendingChanges() {
  return flushSyncQueue(syncSender);
}

export function initOfflineSync() {
  return setupAutoSync(syncSender);
}
