// IndexedDB storage helpers for offline lessons, summaries, quizzes, attempts, FAQs, and sync queue.

const DB_NAME = "pocketguru_offline_db";
const DB_VERSION = 1;

export const STORES = {
  LESSONS: "lessons",
  SUMMARIES: "summaries",
  QUIZZES: "quizzes",
  ATTEMPTS: "attempts",
  FAQS: "faqs",
  SYNC_QUEUE: "syncQueue",
};

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("IndexedDB is not supported in this environment."));
      return;
    }

    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.LESSONS)) {
        db.createObjectStore(STORES.LESSONS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORES.SUMMARIES)) {
        db.createObjectStore(STORES.SUMMARIES, { keyPath: "cacheKey" });
      }
      if (!db.objectStoreNames.contains(STORES.QUIZZES)) {
        const quizStore = db.createObjectStore(STORES.QUIZZES, {
          keyPath: "quiz_id",
        });
        quizStore.createIndex("lesson_id", "lesson_id", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.ATTEMPTS)) {
        const attemptStore = db.createObjectStore(STORES.ATTEMPTS, {
          keyPath: "local_id",
          autoIncrement: true,
        });
        attemptStore.createIndex("lesson_id", "lesson_id", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.FAQS)) {
        db.createObjectStore(STORES.FAQS, { keyPath: "lesson_id" });
      }
      if (!db.objectStoreNames.contains(STORES.SYNC_QUEUE)) {
        db.createObjectStore(STORES.SYNC_QUEUE, {
          keyPath: "id",
          autoIncrement: true,
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(storeName, mode, operation) {
  const db = await openDb();
  try {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = await operation(store, tx);
    await transactionDone(tx);
    return result;
  } finally {
    db.close();
  }
}

export async function saveLessonLocal(lesson) {
  if (!lesson || lesson.id == null) return null;
  await withStore(STORES.LESSONS, "readwrite", (store) =>
    requestToPromise(store.put(lesson))
  );
  return lesson;
}

export async function saveLessonsLocal(lessons) {
  if (!Array.isArray(lessons)) return;
  await withStore(STORES.LESSONS, "readwrite", async (store) => {
    for (const lesson of lessons) {
      if (lesson && lesson.id != null) {
        const existing = await requestToPromise(store.get(lesson.id));
        await requestToPromise(store.put({ ...(existing || {}), ...lesson }));
      }
    }
  });
}

export async function getLessonsLocal() {
  const items = await withStore(STORES.LESSONS, "readonly", (store) =>
    requestToPromise(store.getAll())
  );
  return items.sort((a, b) => Number(b.id) - Number(a.id));
}

export async function getLessonLocal(lessonId) {
  return withStore(STORES.LESSONS, "readonly", (store) =>
    requestToPromise(store.get(Number(lessonId)))
  );
}

export async function saveSummaryLocal(lessonId, length, summaryData) {
  const record = {
    cacheKey: `${Number(lessonId)}:${length}`,
    lesson_id: Number(lessonId),
    length,
    ...summaryData,
    cached: true,
  };
  await withStore(STORES.SUMMARIES, "readwrite", (store) =>
    requestToPromise(store.put(record))
  );
  return record;
}

export async function getSummaryLocal(lessonId, length) {
  const record = await withStore(STORES.SUMMARIES, "readonly", (store) =>
    requestToPromise(store.get(`${Number(lessonId)}:${length}`))
  );
  return record || null;
}

export async function saveQuizLocal(quiz) {
  if (!quiz || quiz.quiz_id == null) return null;
  await withStore(STORES.QUIZZES, "readwrite", (store) =>
    requestToPromise(store.put(quiz))
  );
  return quiz;
}

export async function getQuizLocal(quizId) {
  const quiz = await withStore(STORES.QUIZZES, "readonly", (store) =>
    requestToPromise(store.get(Number(quizId)))
  );
  return quiz || null;
}

export async function getLatestQuizForLessonLocal(lessonId) {
  const all = await withStore(STORES.QUIZZES, "readonly", (store) =>
    requestToPromise(store.index("lesson_id").getAll(Number(lessonId)))
  );
  if (!all.length) return null;
  all.sort((a, b) => Number(b.quiz_id) - Number(a.quiz_id));
  return all[0];
}

export async function saveAttemptLocal(attempt) {
  const record = {
    ...attempt,
    lesson_id: Number(attempt.lesson_id),
    quiz_id: Number(attempt.quiz_id),
    date: attempt.date || new Date().toISOString(),
  };
  const localId = await withStore(STORES.ATTEMPTS, "readwrite", (store) =>
    requestToPromise(store.put(record))
  );
  return { ...record, local_id: record.local_id ?? localId };
}

export async function getAttemptsForLessonLocal(lessonId) {
  const attempts = await withStore(STORES.ATTEMPTS, "readonly", (store) =>
    requestToPromise(store.index("lesson_id").getAll(Number(lessonId)))
  );
  attempts.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return attempts;
}

export async function getAllAttemptsLocal() {
  const attempts = await withStore(STORES.ATTEMPTS, "readonly", (store) =>
    requestToPromise(store.getAll())
  );
  attempts.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return attempts;
}

export async function saveFaqLocal(lessonId, faqData) {
  const record = {
    lesson_id: Number(lessonId),
    ...faqData,
    cached: true,
  };
  await withStore(STORES.FAQS, "readwrite", (store) =>
    requestToPromise(store.put(record))
  );
  return record;
}

export async function getFaqLocal(lessonId) {
  const record = await withStore(STORES.FAQS, "readonly", (store) =>
    requestToPromise(store.get(Number(lessonId)))
  );
  return record || null;
}

export async function addToSyncQueue(item) {
  const record = {
    ...item,
    createdAt: item.createdAt || new Date().toISOString(),
  };
  const id = await withStore(STORES.SYNC_QUEUE, "readwrite", (store) =>
    requestToPromise(store.add(record))
  );
  return { ...record, id };
}

export async function getSyncQueueItems() {
  const items = await withStore(STORES.SYNC_QUEUE, "readonly", (store) =>
    requestToPromise(store.getAll())
  );
  items.sort((a, b) => Number(a.id) - Number(b.id));
  return items;
}

export async function removeSyncQueueItem(id) {
  await withStore(STORES.SYNC_QUEUE, "readwrite", (store) =>
    requestToPromise(store.delete(id))
  );
}
