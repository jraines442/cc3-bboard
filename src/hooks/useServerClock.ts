import { useEffect, useState } from "react";

type ClockState = {
  now: Date | null;
  error: string | null;
};

export function useServerClock(): ClockState {
  const [clock, setClock] = useState<ClockState>({ now: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let offsetMs = 0;

    async function sync() {
      const requestStartedAt = Date.now();
      try {
        const response = await fetch("/api/time", {
          cache: "no-store",
          signal: controller.signal
        });
        if (!response.ok) {
          throw new Error(`Server clock request failed (${response.status})`);
        }
        const payload: { serverTimeUtc: string; epochMs: number } =
          await response.json();
        const requestFinishedAt = Date.now();
        if (
          !Number.isFinite(payload.epochMs) ||
          Number.isNaN(Date.parse(payload.serverTimeUtc))
        ) {
          throw new Error("Server returned an invalid clock value");
        }
        const clientMidpoint =
          requestStartedAt + (requestFinishedAt - requestStartedAt) / 2;
        offsetMs = payload.epochMs - clientMidpoint;
        setClock({ now: new Date(Date.now() + offsetMs), error: null });
        timer = window.setInterval(
          () => setClock({ now: new Date(Date.now() + offsetMs), error: null }),
          250
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          setClock({
            now: null,
            error:
              error instanceof Error ? error.message : "Unable to sync server time"
          });
        }
      }
    }

    void sync();
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, []);

  return clock;
}
