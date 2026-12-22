import type {
  ActivityItem,
  AgencySolicitation,
  ApiError,
  BoardStats,
  CreateSolicitationRequest,
  FollowsResponse,
  LoginRequest,
  MeResponse,
  PlanHolderAccessResponse,
  RegisterVendorRequest,
  SolicitationDetail,
  SolicitationListResponse,
  SolicitationQuery,
  VendorPortalResponse,
} from "@cc3-bboard/contracts";
import { useEffect, useState } from "react";

/** All API traffic goes through the Vite proxy, so the base is a path, not a host. */
export const API_BASE = "/api";

/** An API failure carrying the HTTP status and the server's message. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: ApiError["issues"] = [],
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  {
    method = "GET",
    body,
    signal,
  }: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    signal,
    credentials: "same-origin",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as ApiError | null;
    throw new ApiRequestError(
      response.status,
      error?.error ?? response.statusText,
      error?.issues,
    );
  }
  if (response.status === 204) return undefined as T;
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

const id = encodeURIComponent;

export const api = {
  solicitations: (query: SolicitationQuery, signal?: AbortSignal) =>
    request<SolicitationListResponse>(`/solicitations${toSearch(query)}`, {
      signal,
    }),
  solicitation: (solicitationId: string, signal?: AbortSignal) =>
    request<SolicitationDetail>(`/solicitations/${id(solicitationId)}`, {
      signal,
    }),
  stats: (signal?: AbortSignal) => request<BoardStats>("/stats", { signal }),
  activity: (signal?: AbortSignal) =>
    request<ActivityItem[]>("/activity", { signal }),
  vendorPortal: (signal?: AbortSignal) =>
    request<VendorPortalResponse>("/vendor/portal", { signal }),

  me: (signal?: AbortSignal) => request<MeResponse>("/auth/me", { signal }),
  login: (body: LoginRequest) =>
    request<MeResponse>("/auth/login", { method: "POST", body }),
  register: (body: RegisterVendorRequest) =>
    request<MeResponse>("/auth/register", { method: "POST", body }),
  logout: () => request<undefined>("/auth/logout", { method: "POST" }),

  follows: (signal?: AbortSignal) =>
    request<FollowsResponse>("/me/follows", { signal }),
  follow: (solicitationId: string) =>
    request<undefined>(`/solicitations/${id(solicitationId)}/follow`, {
      method: "PUT",
    }),
  unfollow: (solicitationId: string) =>
    request<undefined>(`/solicitations/${id(solicitationId)}/follow`, {
      method: "DELETE",
    }),
  accessDocument: (solicitationId: string, documentId: string) =>
    request<PlanHolderAccessResponse>(
      `/solicitations/${id(solicitationId)}/documents/${id(documentId)}/access`,
      {
        method: "POST",
      },
    ),

  agencySolicitations: (signal?: AbortSignal) =>
    request<AgencySolicitation[]>("/agency/solicitations", { signal }),
  createSolicitation: (body: CreateSolicitationRequest) =>
    request<AgencySolicitation>("/agency/solicitations", {
      method: "POST",
      body,
    }),
  publishSolicitation: (solicitationId: string) =>
    request<AgencySolicitation>(
      `/agency/solicitations/${id(solicitationId)}/publish`,
      { method: "POST" },
    ),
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
