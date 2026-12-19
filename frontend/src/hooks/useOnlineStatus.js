import { useEffect, useState } from "react";
import { getPendingSyncCount, SYNC_EVENT } from "../offline/syncQueue";

// Tracks browser online/offline state and pending offline sync queue count.
export default function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;

    async function refreshPending() {
      try {
        const count = await getPendingSyncCount();
        if (active) setPendingCount(count);
      } catch {
        // Ignore IndexedDB errors during unmount or unsupported contexts.
      }
    }

    const handleOnline = () => {
      setIsOnline(true);
      refreshPending();
    };
    const handleOffline = () => {
      setIsOnline(false);
      refreshPending();
    };
    const handleSyncEvent = (event) => {
      const action = event?.detail?.action;
      if (action === "syncing") {
        setSyncing(true);
      } else if (action === "done") {
        setSyncing(false);
      }
      refreshPending();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(SYNC_EVENT, handleSyncEvent);
    refreshPending();

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(SYNC_EVENT, handleSyncEvent);
    };
  }, []);

  return { isOnline, pendingCount, syncing };
}
