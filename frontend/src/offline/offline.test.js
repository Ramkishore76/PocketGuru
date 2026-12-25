import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";

import {
  getAllAttemptsLocal,
  getAttemptsForLessonLocal,
  getFaqLocal,
  getLessonLocal,
  getQuizLocal,
  getSummaryLocal,
  getSyncQueueItems,
  saveFaqLocal,
  saveLessonLocal,
  saveQuizLocal,
  saveSummaryLocal,
} from "./db";
import {
  analyzeQuizLocally,
  answerDoubtOffline,
  buildOfflineEncouragement,
  classifyTopic,
} from "./localEngine";
import {
  flushSyncQueue,
  getPendingSyncCount,
  queueAttemptForSync,
  queueDoubtForSync,
} from "./syncQueue";

describe("PocketGuru Offline PWA Engine", () => {
  const sampleQuiz = {
    quiz_id: 101,
    lesson_id: 1,
    num_questions: 4,
    topics: ["Photosynthesis", "Respiration"],
    questions: [
      {
        id: 1,
        topic: "Photosynthesis",
        question: "Where does photosynthesis occur?",
        options: ["Nucleus", "Chloroplast", "Mitochondria", "Ribosome"],
        correct_index: 1,
        explanation: "Photosynthesis takes place in chloroplasts.",
        difficulty: "easy",
      },
      {
        id: 2,
        topic: "Photosynthesis",
        question: "Which gas is absorbed during photosynthesis?",
        options: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"],
        correct_index: 2,
        explanation: "Plants absorb carbon dioxide during photosynthesis.",
        difficulty: "medium",
      },
      {
        id: 3,
        topic: "Respiration",
        question: "Which organelle produces cellular energy (ATP)?",
        options: ["Chloroplast", "Mitochondria", "Vacuole", "Cell wall"],
        correct_index: 1,
        explanation: "Mitochondria release energy during cellular respiration.",
        difficulty: "easy",
      },
      {
        id: 4,
        topic: "Respiration",
        question: "Which gas is used in aerobic respiration?",
        options: ["Oxygen", "Argon", "Neon", "Methane"],
        correct_index: 0,
        explanation: "Aerobic respiration requires oxygen.",
        difficulty: "medium",
      },
    ],
  };

  beforeEach(async () => {
    const dbs = await indexedDB.databases();
    for (const dbInfo of dbs) {
      if (dbInfo.name) {
        await new Promise((resolve) => {
          const req = indexedDB.deleteDatabase(dbInfo.name);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        });
      }
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores lessons, summaries, quizzes, and FAQs in IndexedDB", async () => {
    await saveLessonLocal({
      id: 1,
      title: "Plant Biology",
      chunk_count: 1,
      preview: "Plants make food using sunlight.",
    });
    await saveSummaryLocal(1, "short", {
      summary: "Plants convert sunlight into chemical energy.",
      key_terms: ["chloroplast", "glucose"],
      main_points: ["P1", "P2", "P3", "P4", "P5"],
    });
    await saveQuizLocal(sampleQuiz);
    await saveFaqLocal(1, {
      faqs: [{ question: "Q1?", answer: "A1", example: "E1" }],
    });

    expect((await getLessonLocal(1)).title).toBe("Plant Biology");
    expect((await getSummaryLocal(1, "short")).cached).toBe(true);
    expect((await getQuizLocal(101)).questions).toHaveLength(4);
    expect((await getFaqLocal(1)).faqs).toHaveLength(1);
  });

  it("runs score analysis and rule-based encouragement locally offline", () => {
    expect(classifyTopic(49)).toBe("weak");
    expect(classifyTopic(50)).toBe("improving");
    expect(classifyTopic(74)).toBe("improving");
    expect(classifyTopic(75)).toBe("strong");

    // 1/2 Photosynthesis (50% improving), 2/2 Respiration (100% strong)
    const graded = analyzeQuizLocally(sampleQuiz, {
      1: 1,
      2: 0, // wrong
      3: 1,
      4: 0,
    });
    expect(graded.score).toBe(75);
    expect(graded.topic_scores.Photosynthesis.status).toBe("improving");
    expect(graded.topic_scores.Respiration.status).toBe("strong");

    const q2Review = graded.question_review.find((q) => q.question_id === 2);
    expect(q2Review.is_correct).toBe(false);
    expect(q2Review.explanation).toBe(
      "Plants absorb carbon dioxide during photosynthesis."
    );

    const enc = buildOfflineEncouragement(
      1,
      [
        {
          score: 35,
          date: "2026-12-17T09:00:00Z",
          topic_scores: {
            Photosynthesis: { score: 40 },
            Respiration: { score: 30 },
          },
        },
        {
          score: 60,
          date: "2026-12-18T09:00:00Z",
          topic_scores: {
            Photosynthesis: { score: 50 },
            Respiration: { score: 70 },
          },
        },
        {
          score: 75,
          date: "2026-12-19T09:00:00Z",
          topic_scores: {
            Photosynthesis: { score: 65 },
            Respiration: { score: 90 },
          },
        },
      ],
      [
        { date: "2026-12-17T09:00:00Z" },
        { date: "2026-12-18T09:00:00Z" },
        { date: "2026-12-19T09:00:00Z" },
      ]
    );

    expect(enc.streak_days).toBe(3);
    expect(enc.badges).toEqual([
      "First Quiz",
      "3-Day Streak",
      "Topic Master",
      "Comeback",
    ]);
    expect(enc.rule_messages).toContain(
      "You improved Photosynthesis from 50% to 65%!"
    );
    expect(enc.message.toLowerCase()).not.toContain("fail");
  });

  it("simulates airplane mode quiz completion and doubt queueing, then syncs on reconnect", async () => {
    // 1. Pre-cache quiz while online
    await saveQuizLocal(sampleQuiz);

    // 2. Simulate airplane mode: submit quiz offline and queue a doubt
    const offlineAnswers = { 1: 1, 2: 2, 3: 0, 4: 0 }; // 75% overall
    const localGrade = analyzeQuizLocally(await getQuizLocal(101), offlineAnswers);
    expect(localGrade.score).toBe(75);

    await queueAttemptForSync({
      quizId: 101,
      lessonId: 1,
      answers: offlineAnswers,
    });
    await queueDoubtForSync({
      lessonId: 1,
      question: "Why do plants need chlorophyll?",
      level: "simpler",
    });

    expect(await getPendingSyncCount()).toBe(2);
    const queuedBeforeSync = await getSyncQueueItems();
    expect(queuedBeforeSync.map((item) => item.type)).toEqual([
      "attempt",
      "doubt",
    ]);

    // 3. Reconnect: flushSyncQueue sends both queued items and clears IndexedDB queue
    const submitAttemptRemote = vi.fn().mockResolvedValue({ attempt_id: 55 });
    const sendDoubtRemote = vi.fn().mockResolvedValue({ doubt_id: 88 });

    const syncResult = await flushSyncQueue({
      submitAttemptRemote,
      sendDoubtRemote,
    });

    expect(syncResult).toEqual({ synced: 2, remaining: 0 });
    expect(submitAttemptRemote).toHaveBeenCalledWith(101, offlineAnswers);
    expect(sendDoubtRemote).toHaveBeenCalledWith(
      1,
      "Why do plants need chlorophyll?",
      "simpler"
    );
    expect(await getPendingSyncCount()).toBe(0);
    expect(await getAttemptsForLessonLocal(1)).toHaveLength(0);
    expect(await getAllAttemptsLocal()).toHaveLength(0);
  });

  it("grades via client.submitQuiz in offline mode and auto-syncs when online event fires", async () => {
    const listeners = {};
    vi.stubGlobal("window", {
      addEventListener: (ev, fn) => {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
      removeEventListener: vi.fn(),
      dispatchEvent: (event) => {
        (listeners[event.type] || []).forEach((fn) => fn(event));
        return true;
      },
    });
    vi.stubGlobal("CustomEvent", class {
      constructor(type, opts = {}) {
        this.type = type;
        this.detail = opts.detail;
      }
    });

    const nav = { onLine: false };
    vi.stubGlobal("navigator", nav);

    const { initOfflineSync, submitQuiz } = await import("../api/client");
    await saveQuizLocal(sampleQuiz);

    // Offline quiz submission (airplane mode)
    const offlineResult = await submitQuiz(101, { 1: 1, 2: 2, 3: 1, 4: 0 });
    expect(offlineResult.offline).toBe(true);
    expect(offlineResult.queued_for_sync).toBe(true);
    expect(offlineResult.score).toBe(100);
    expect(offlineResult.encouragement.badges).toContain("First Quiz");
    expect(await getPendingSyncCount()).toBe(1);
    expect((await getAttemptsForLessonLocal(1)).length).toBe(1);

    // Reconnect: mock fetch and fire 'online' event
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "application/json" },
      json: async () => ({ attempt_id: 77, score: 100 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    nav.onLine = true;
    initOfflineSync();
    await new Promise((r) => setTimeout(r, 30));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/quizzes/101/submit");
    expect(await getPendingSyncCount()).toBe(0);

    vi.unstubAllGlobals();
  });

  it("answers student doubts offline using cached FAQ, summary, and lesson chunks", async () => {
    const context = {
      lesson: {
        chunks: [
          "Chlorophyll absorbs sunlight energy inside plant chloroplasts to make glucose.",
        ],
      },
      summary: {
        summary: "Plants convert sunlight into chemical energy called glucose.",
        key_terms: ["chlorophyll", "chloroplast", "glucose"],
        main_points: ["Chlorophyll captures sunlight for photosynthesis."],
      },
      faqs: [
        {
          question: "What is oxidation?",
          answer: "Oxidation is the gain of oxygen or loss of hydrogen. Iron rusting is common.",
          example: "Iron rusting in moist air.",
        },
      ],
    };

    const faqMatch = answerDoubtOffline("What is oxidation?", context, "normal");
    expect(faqMatch.source).toBe("offline_local");
    expect(faqMatch.matched_from).toBe("Cached FAQ");
    expect(faqMatch.explanation).toContain("gain of oxygen");

    const simplerFaq = answerDoubtOffline("What is oxidation?", context, "simpler");
    expect(simplerFaq.explanation).not.toContain("Iron rusting is common.");

    const noteMatch = answerDoubtOffline("Why is chlorophyll important?", context, "normal");
    expect(noteMatch.source).toBe("offline_local");
    expect(noteMatch.explanation.toLowerCase()).toContain("chlorophyll");

    // Out-of-lesson unrelated question must return honest not_found + suggestions (no irrelevant guess!)
    const unrelated = answerDoubtOffline("Who won the cricket match yesterday?", context, "normal");
    expect(unrelated.not_found).toBe(true);
    expect(unrelated.suggested_questions.length).toBeGreaterThan(0);

    // Code/build output lines must be ignored in favor of real explanations
    const noisyContext = {
      lesson: {
        chunks: [
          "BUILD SUCCESSFUL (total time: 1 minute 34 seconds)\nDatagramPacket sendPacket =\nUDP:\nUser Datagram Protocol (UDP) is a connectionless transport protocol that sends datagrams without guaranteeing delivery.",
          "TCP:\nTransmission Control Protocol (TCP) is a reliable, connection-oriented protocol with error-checking and recovery.",
        ],
      },
      summary: null,
      faqs: [],
      quiz: null,
    };
    const cmp = answerDoubtOffline("Difference between TCP and UDP", noisyContext, "normal");
    expect(cmp.not_found).toBeFalsy();
    expect(cmp.explanation).toContain("connection-oriented");
    expect(cmp.explanation).toContain("connectionless");
    expect(cmp.explanation).not.toContain("DatagramPacket");

    // Verify askDoubt returns an instant offline answer AND queues sync
    const nav = { onLine: false };
    vi.stubGlobal("navigator", nav);
    const { askDoubt } = await import("../api/client");
    await saveLessonLocal({ id: 1, title: "Plant Biology", ...context.lesson });
    await saveSummaryLocal(1, "short", context.summary);
    await saveFaqLocal(1, { faqs: context.faqs });

    const offlineDoubt = await askDoubt(1, "What is oxidation?", "normal");
    expect(offlineDoubt.queued).toBe(true);
    expect(offlineDoubt.source).toBe("offline_local");
    expect(offlineDoubt.explanation).toContain("gain of oxygen");
    expect(await getPendingSyncCount()).toBe(1);

    vi.unstubAllGlobals();
  });
});
