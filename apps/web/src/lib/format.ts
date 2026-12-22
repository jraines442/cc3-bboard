import type {
  SolicitationStatus,
  SolicitationType,
} from "@cc3-bboard/contracts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const currencyCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const currencyFull = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

export const money = (value: number) => currencyCompact.format(value);
export const moneyFull = (value: number) => currencyFull.format(value);
export const shortDate = (iso: string) => dateFormat.format(new Date(iso));
export const longDateTime = (iso: string) =>
  dateTimeFormat.format(new Date(iso));

export function timeAgo(iso: string, now: number): string {
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  if (abs < HOUR) return relative.format(Math.round(diff / MINUTE), "minute");
  if (abs < DAY) return relative.format(Math.round(diff / HOUR), "hour");
  return relative.format(Math.round(diff / DAY), "day");
}

export type Urgency = "critical" | "warning" | "good" | "closed";

export interface Countdown {
  ms: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  urgency: Urgency;
  label: string;
}

export function countdown(deadlineIso: string, now: number): Countdown {
  const ms = Date.parse(deadlineIso) - now;
  const clamped = Math.max(ms, 0);
  const days = Math.floor(clamped / DAY);
  const hours = Math.floor((clamped % DAY) / HOUR);
  const minutes = Math.floor((clamped % HOUR) / MINUTE);
  const seconds = Math.floor((clamped % MINUTE) / 1000);
  const urgency: Urgency =
    ms <= 0
      ? "closed"
      : ms < DAY
        ? "critical"
        : ms < 3 * DAY
          ? "warning"
          : "good";
  const label =
    ms <= 0
      ? "Closed"
      : days > 0
        ? `${days}d ${hours}h left`
        : hours > 0
          ? `${hours}h ${minutes}m left`
          : `${minutes}m ${seconds}s left`;
  return { ms, days, hours, minutes, seconds, urgency, label };
}

/** Share of the bidding window already elapsed, 0–1. */
export function windowElapsed(
  publishedIso: string,
  deadlineIso: string,
  now: number,
): number {
  const start = Date.parse(publishedIso);
  const end = Date.parse(deadlineIso);
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

export const statusLabel: Record<SolicitationStatus, string> = {
  OPEN: "Open",
  CLOSED: "Closed · Sealed",
  PENDING_AWARD: "Pending award",
  AWARDED: "Awarded",
  CANCELED: "Canceled",
};

export const typeLabel: Record<SolicitationType, string> = {
  RFP: "Request for Proposals",
  RFQ: "Request for Quotes",
  ITB: "Invitation to Bid",
  RFI: "Request for Information",
};

export const pad = (n: number) => String(n).padStart(2, "0");
