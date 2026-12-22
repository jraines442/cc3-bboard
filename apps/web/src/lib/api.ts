import type {
  ActivityItem,
  BoardStats,
  SolicitationDetail,
  SolicitationListResponse,
  SolicitationQuery,
  VendorPortalResponse,
} from "@cc3-bboard/contracts";
import { useEffect, useState } from "react";

/** All API traffic goes through the Vite proxy, so the base is a path, not a host. */
export const API_BASE = "/api";

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { signal });
  if (!response.ok)
    throw new Error(`${response.status} ${response.statusText}`);
  return (await response.json()) as T;
}

function toSearch(query: SolicitationQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export const api = {
  solicitations: (query: SolicitationQuery, signal?: AbortSignal) =>
    getJson<SolicitationListResponse>(
      `/solicitations${toSearch(query)}`,
      signal,
    ),
  solicitation: (id: string, signal?: AbortSignal) =>
    getJson<SolicitationDetail>(
      `/solicitations/${encodeURIComponent(id)}`,
      signal,
    ),
  stats: (signal?: AbortSignal) => getJson<BoardStats>("/stats", signal),
  activity: (signal?: AbortSignal) =>
    getJson<ActivityItem[]>("/activity", signal),
  vendorPortal: (signal?: AbortSignal) =>
    getJson<VendorPortalResponse>("/vendor/portal", signal),
};

export type AsyncState<T> =
  | { status: "loading"; data: T | undefined }
  | { status: "success"; data: T }
  | { status: "error"; data: T | undefined; error: Error };

/**
 * Minimal fetch hook: aborts stale requests and keeps the previous data while
 * reloading, so filters never flash an empty list.
 */
export function useApi<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string,
): AsyncState<T> {
  // Results are tagged with the key they answer; a stale key means "loading",
  // derived during render instead of set from the effect.
  const [settled, setSettled] = useState<{
    key: string;
    data: T | undefined;
    error?: Error;
  }>({ key: "", data: undefined });

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => setSettled({ key, data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setSettled((previous) => ({
          key,
          data: previous.data,
          error: error instanceof Error ? error : new Error(String(error)),
        }));
      });
    return () => controller.abort();
    // `key` captures every input of `load`; the closure itself changes each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (settled.key !== key) return { status: "loading", data: settled.data };
  if (settled.error) {
    return { status: "error", data: settled.data, error: settled.error };
  }
  return { status: "success", data: settled.data as T };
}
