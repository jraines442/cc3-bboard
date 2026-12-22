import { useServerClock } from "../hooks/useServerClock.js";

type Props = { dueDate: string | Date };

export function BidCutoffCountdown({ dueDate }: Props) {
  const { now, error } = useServerClock();
  const dueMs = new Date(dueDate).getTime();

  if (error) {
    return <p role="status">Server time is unavailable: {error}</p>;
  }
  if (!now) {
    return <p role="status">Syncing authoritative server time…</p>;
  }
  if (!Number.isFinite(dueMs)) {
    return <p role="alert">This solicitation has an invalid submission deadline.</p>;
  }

  const remainingMs = Math.max(0, dueMs - now.getTime());
  const seconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainderSeconds = seconds % 60;

  return (
    <p aria-live="polite" aria-label="Time remaining until bid cutoff">
      {remainingMs === 0
        ? "Submission deadline passed"
        : `${hours}h ${minutes}m ${remainderSeconds}s remaining`}
    </p>
  );
}
