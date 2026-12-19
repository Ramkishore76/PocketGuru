// Offline sync queue for quiz attempts and doubts, flushing automatically when online.

import {
  addToSyncQueue,
  getSyncQueueItems,
  removeSyncQueueItem,
} from "./db";

export const SYNC_EVENT = "pocketguru:sync-change";

function emitSyncChange(detail = {}) {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail }));
  }
}

async function registerBackgroundSync() {
  try {
    if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      "SyncManager" in window
    ) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.sync) {
        await reg.sync.register("pocketguru-sync");
      }
    }
  } catch {
    // Background Sync API is optional; online event listener handles fallback.
  }
}

export async function queueAttemptForSync({ quizId, lessonId, answers }) {
  const item = await addToSyncQueue({
    type: "attempt",
    payload: {
      quizId: Number(quizId),
      lessonId: Number(lessonId),
      answers,
    },
  });
  await registerBackgroundSync();
  emitSyncChange({ action: "queued" });
  return item;
}

export async function queueDoubtForSync({ lessonId, question, level = "normal" }) {
  const item = await addToSyncQueue({
    type: "doubt",
    payload: {
      lessonId: Number(lessonId),
      question,
      level,
    },
  });
  await registerBackgroundSync();
  emitSyncChange({ action: "queued" });
  return item;
}

export async function getPendingSyncCount() {
  const items = await getSyncQueueItems();
  return items.length;
}

let activeFlushPromise = null;

export async function flushSyncQueue(sender) {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    const items = await getSyncQueueItems();
    if (!items.length) {
      return { synced: 0, remaining: 0 };
    }

    emitSyncChange({ action: "syncing", total: items.length });
    let synced = 0;

    for (const item of items) {
      try {
        if (item.type === "attempt") {
          await sender.submitAttemptRemote(
            item.payload.quizId,
            item.payload.answers
          );
        } else if (item.type === "doubt") {
          await sender.sendDoubtRemote(
            item.payload.lessonId,
            item.payload.question,
            item.payload.level
          );
        }
        await removeSyncQueueItem(item.id);
        synced += 1;
      } catch {
        // Stop flushing on connectivity/server failure and retry on next reconnect.
        break;
      }
    }

    const remainingItems = await getSyncQueueItems();
    emitSyncChange({
      action: "done",
      synced,
      remaining: remainingItems.length,
    });
    return { synced, remaining: remainingItems.length };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}

export function setupAutoSync(sender) {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleTrigger = () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    flushSyncQueue(sender).catch(() => {});
  };

  const handleSwMessage = (event) => {
    if (event.data && event.data.type === "TRIGGER_SYNC") {
      handleTrigger();
    }
  };

  window.addEventListener("online", handleTrigger);
  if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
    navigator.serviceWorker.addEventListener("message", handleSwMessage);
  }

  // Attempt an initial flush on startup if already online.
  handleTrigger();

  return () => {
    window.removeEventListener("online", handleTrigger);
    if (navigator.serviceWorker && navigator.serviceWorker.removeEventListener) {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    }
  };
}
