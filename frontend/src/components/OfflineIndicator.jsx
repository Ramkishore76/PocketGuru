import { syncPendingChanges } from "../api/client";
import useOnlineStatus from "../hooks/useOnlineStatus";

// Displays an "Offline mode" badge when disconnected and pending sync status.
export default function OfflineIndicator() {
  const { isOnline, pendingCount, syncing } = useOnlineStatus();

  if (!isOnline) {
    return (
      <span className="status-badge offline" role="status" aria-live="polite">
        <span className="status-dot" aria-hidden="true" />
        Offline mode{pendingCount > 0 ? ` · ${pendingCount} queued` : ""}
      </span>
    );
  }

  if (syncing) {
    return (
      <span className="status-badge syncing" role="status" aria-live="polite">
        Syncing...
      </span>
    );
  }

  if (pendingCount > 0) {
    return (
      <button
        type="button"
        className="status-badge pending"
        onClick={() => syncPendingChanges()}
        title="Click to sync pending offline items"
      >
        Sync {pendingCount} pending
      </button>
    );
  }

  return (
    <span className="status-badge online" role="status">
      <span className="status-dot" aria-hidden="true" />
      Online
    </span>
  );
}
