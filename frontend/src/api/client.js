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
  answerDoubtOffline,
  buildOfflineEncouragement,
} from "../offline/localEngine";
import {
  flushSyncQueue,
  queueAttemptForSync,
  queueDoubtForSync,
  setupAutoSync,
} from "../offline/syncQueue";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.PROD ? "/api" : "http://127.0.0.1:8000")
).replace(/\/$/, "");

const AUTH_TOKEN_KEY = "pocketguru_auth_token";
const AUTH_USER_KEY = "pocketguru_auth_user";

class NetworkError extends Error {
  constructor(message) {
    super(message);
    this.name = "NetworkError";
  }
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function isBrowserOnline() {
  return typeof navigator === "undefined" ? true : navigator.onLine !== false;
}

function safeStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function getStoredAuth() {
  const storage = safeStorage();
  if (!storage) return null;
  const token = storage.getItem(AUTH_TOKEN_KEY);
  const rawUser = storage.getItem(AUTH_USER_KEY);
  if (!token || !rawUser) return null;
  try {
    const user = JSON.parse(rawUser);
    if (!user || !user.id || !user.role) return null;
    return { token, user };
  } catch {
    return null;
  }
}

export function setStoredAuth(auth) {
  const storage = safeStorage();
  if (!storage) return;
  if (!auth || !auth.token || !auth.user) {
    clearStoredAuth();
    return;
  }
  storage.setItem(AUTH_TOKEN_KEY, auth.token);
  storage.setItem(AUTH_USER_KEY, JSON.stringify(auth.user));
}

export function clearStoredAuth() {
  const storage = safeStorage();
  if (!storage) return;
  storage.removeItem(AUTH_TOKEN_KEY);
  storage.removeItem(AUTH_USER_KEY);
}

export function getAuthToken() {
  return getStoredAuth()?.token || null;
}

async function requestJson(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    ...(options.headers || {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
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
    throw new ApiError(message, response.status);
  }

  return data;
}

export async function registerAccount({ username, full_name, password, role }) {
  const result = await requestJson("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, full_name, password, role }),
  });
  setStoredAuth(result);
  return result;
}

export async function loginAccount({ username, password, role }) {
  const result = await requestJson("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, role }),
  });
  setStoredAuth(result);
  return result;
}

export async function fetchCurrentUser() {
  const stored = getStoredAuth();
  if (!stored) return null;
  if (!isBrowserOnline()) {
    return stored.user;
  }
  try {
    const user = await requestJson("/auth/me", { method: "GET" });
    setStoredAuth({ token: stored.token, user });
    return user;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clearStoredAuth();
      return null;
    }
    if (err instanceof NetworkError) {
      return stored.user;
    }
    throw err;
  }
}

export async function logoutAccount() {
  try {
    if (isBrowserOnline() && getAuthToken()) {
      await requestJson("/auth/logout", { method: "POST" });
    }
  } catch {
    // Clear local session even if server logout fails.
  } finally {
    clearStoredAuth();
  }
}

export async function uploadLesson({
  file,
  text,
  title,
  numQuestions = 10,
  prepareOffline = true,
}) {
  if (!isBrowserOnline()) {
    throw new Error(
      "Offline mode: connect to the internet briefly to upload a new lesson."
    );
  }

  const formData = new FormData();
  if (title && title.trim()) {
    formData.append("title", title.trim());
  }
  formData.append("num_questions", String(numQuestions));
  formData.append("prepare_offline", prepareOffline ? "true" : "false");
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
    has_summary: Boolean(result.summary_ready),
    has_quiz: Boolean(result.quiz_id),
    has_faq: Boolean(result.faq_ready),
  }).catch(() => {});

  // Immediately cache the prepared summary, quiz, FAQ, and full lesson text locally.
  if (prepareOffline) {
    await downloadOfflineBundle(result.lesson_id).catch(() => {});
  }

  return result;
}

export async function prepareLessonAssets(lessonId, numQuestions = 10) {
  const query = new URLSearchParams({ num_questions: String(numQuestions) });
  const result = await requestJson(
    `/lessons/${lessonId}/prepare?${query.toString()}`,
    { method: "POST" }
  );
  await downloadOfflineBundle(lessonId).catch(() => {});
  return result;
}

export async function downloadOfflineBundle(lessonId) {
  if (!isBrowserOnline()) {
    throw new Error("Connect to the internet briefly to save this lesson offline.");
  }
  const bundle = await requestJson(`/lessons/${lessonId}/offline-bundle`, {
    method: "GET",
  });

  if (bundle?.lesson) {
    await saveLessonLocal({
      ...bundle.lesson,
      has_summary: Boolean(bundle.summaries?.short),
      has_quiz: Boolean(bundle.quiz),
      has_faq: Array.isArray(bundle.faqs) && bundle.faqs.length > 0,
    }).catch(() => {});
  }
  if (bundle?.summaries?.short) {
    await saveSummaryLocal(lessonId, "short", bundle.summaries.short).catch(() => {});
  }
  if (bundle?.summaries?.detailed) {
    await saveSummaryLocal(lessonId, "detailed", bundle.summaries.detailed).catch(() => {});
  }
  if (bundle?.quiz) {
    await saveQuizLocal(bundle.quiz).catch(() => {});
  }
  if (Array.isArray(bundle?.faqs) && bundle.faqs.length > 0) {
    await saveFaqLocal(lessonId, {
      lesson_id: Number(lessonId),
      cached: true,
      faqs: bundle.faqs,
    }).catch(() => {});
  }
  return bundle;
}

export async function downloadAllOfflineBundles(lessons = []) {
  const list = Array.isArray(lessons) ? lessons : [];
  let saved = 0;
  let failed = 0;

  await Promise.all(
    list.map(async (lesson) => {
      try {
        await downloadOfflineBundle(lesson.id);
        saved += 1;
      } catch {
        failed += 1;
      }
    })
  );

  return { saved, failed, total: list.length };
}

export async function getLessonOfflineStatus(lessonId) {
  const [lesson, shortSummary, quiz, faq] = await Promise.all([
    getLessonLocal(lessonId).catch(() => null),
    getSummaryLocal(lessonId, "short").catch(() => null),
    getLatestQuizForLessonLocal(lessonId).catch(() => null),
    getFaqLocal(lessonId).catch(() => null),
  ]);
  const hasContent = Boolean(lesson && (lesson.content || lesson.chunks?.length));
  const hasSummary = Boolean(shortSummary);
  const hasQuiz = Boolean(quiz);
  const hasFaq = Boolean(faq?.faqs?.length);
  return {
    hasContent,
    hasSummary,
    hasQuiz,
    hasFaq,
    ready: hasSummary && hasQuiz && (hasContent || hasFaq),
  };
}

export async function getOfflineStatusMap(lessons = []) {
  const entries = await Promise.all(
    (lessons || []).map(async (lesson) => [
      lesson.id,
      await getLessonOfflineStatus(lesson.id),
    ])
  );
  return Object.fromEntries(entries);
}

export async function deleteLesson(lessonId) {
  return requestJson(`/lessons/${lessonId}`, {
    method: "DELETE",
  });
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

export async function summarizeLesson(
  lessonId,
  length = "short",
  forceRefresh = false
) {
  if (!isBrowserOnline()) {
    const cached = await getSummaryLocal(lessonId, length);
    if (cached) return { ...cached, cached: true };
    throw new Error(
      `Offline mode: no ${length} summary is cached for this lesson yet.`
    );
  }

  const query = new URLSearchParams({
    length,
    ...(forceRefresh ? { force_refresh: "true" } : {}),
  });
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

export async function generateQuiz(
  lessonId,
  numQuestions = 10,
  forceRefresh = false
) {
  if (!isBrowserOnline()) {
    const cachedQuiz = await getLatestQuizForLessonLocal(lessonId);
    if (cachedQuiz) return { ...cachedQuiz, cached: true };
    throw new Error(
      "Offline mode: this lesson's quiz is not saved locally yet. Save the lesson while online first."
    );
  }

  // First try the fast pre-generated quiz (GET) when not forcing a regeneration.
  if (!forceRefresh) {
    try {
      const existing = await requestJson(`/lessons/${lessonId}/quiz`, {
        method: "GET",
      });
      await saveQuizLocal(existing).catch(() => {});
      return { ...existing, cached: true };
    } catch (err) {
      if (err instanceof NetworkError) {
        const cachedQuiz = await getLatestQuizForLessonLocal(lessonId);
        if (cachedQuiz) return { ...cachedQuiz, cached: true };
        throw err;
      }
      // 404 simply means no quiz was prepared yet — fall through to POST.
    }
  }

  const query = new URLSearchParams({
    num_questions: String(numQuestions),
    force_refresh: forceRefresh ? "true" : "false",
  });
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

async function buildOfflineDoubtResponse(lessonId, question, level) {
  const [lesson, shortSummary, detailedSummary, faqRecord, quiz] = await Promise.all([
    getLessonLocal(lessonId).catch(() => null),
    getSummaryLocal(lessonId, "short").catch(() => null),
    getSummaryLocal(lessonId, "detailed").catch(() => null),
    getFaqLocal(lessonId).catch(() => null),
    getLatestQuizForLessonLocal(lessonId).catch(() => null),
  ]);

  const localAnswer = answerDoubtOffline(
    question,
    {
      lesson,
      summary: detailedSummary || shortSummary,
      faqs: faqRecord?.faqs || [],
      quiz,
    },
    level
  );

  await queueDoubtForSync({ lessonId, question, level }).catch(() => {});

  return {
    queued: true,
    lesson_id: Number(lessonId),
    question,
    level,
    ...localAnswer,
    message: localAnswer.not_found
      ? "Queued for a full AI answer when you're back online."
      : "Answered offline from saved lesson notes. Queued to sync for a full AI answer when online.",
  };
}

export async function askDoubt(lessonId, question, level = "normal") {
  if (!isBrowserOnline()) {
    return buildOfflineDoubtResponse(lessonId, question, level);
  }

  try {
    return await sendDoubtRemote(lessonId, question, level);
  } catch (err) {
    if (err instanceof NetworkError) {
      return buildOfflineDoubtResponse(lessonId, question, level);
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

export async function getMyStudentHistory() {
  return requestJson("/students/me/history", { method: "GET" });
}

export async function getAllStudentsHistory(search = "") {
  const trimmed = (search || "").trim();
  const query = trimmed
    ? `?${new URLSearchParams({ search: trimmed }).toString()}`
    : "";
  return requestJson(`/students/history${query}`, { method: "GET" });
}

export async function getStudentHistoryById(studentId) {
  return requestJson(`/students/${studentId}/history`, { method: "GET" });
}

export async function deleteStudentAttempt(studentId, attemptId) {
  return requestJson(`/students/${studentId}/attempts/${attemptId}`, {
    method: "DELETE",
  });
}

export async function deleteStudentDoubt(studentId, doubtId) {
  return requestJson(`/students/${studentId}/doubts/${doubtId}`, {
    method: "DELETE",
  });
}

export async function deleteStudentTimelineEvent(studentId, eventId) {
  return requestJson(`/students/${studentId}/timeline/${eventId}`, {
    method: "DELETE",
  });
}

export async function clearStudentHistory(studentId) {
  return requestJson(`/students/${studentId}/history`, {
    method: "DELETE",
  });
}

export async function deleteStudentAccount(studentId) {
  return requestJson(`/students/${studentId}`, {
    method: "DELETE",
  });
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
