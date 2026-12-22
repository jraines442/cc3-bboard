import type {
  SolicitationStatus,
  SolicitationSummary,
} from "@cc3-bboard/contracts";
import {
  useCallback,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  countdown,
  money,
  pad,
  shortDate,
  statusLabel,
  windowElapsed,
  type Urgency,
} from "../lib/format";
import { navigate, useFollowing, useNow } from "../lib/hooks";
import { ToastContext, useToast, type ToastFn } from "../lib/toast";
import { Icon, type IconName } from "./Icon";

/* ---------- Status & urgency ---------- */

const statusIcon: Record<SolicitationStatus, IconName> = {
  OPEN: "pulse",
  CLOSED: "lock",
  PENDING_AWARD: "clock",
  AWARDED: "award",
  CANCELED: "x",
};

export function StatusBadge({ status }: { status: SolicitationStatus }) {
  return (
    <span className={`badge badge--${status.toLowerCase()}`}>
      <Icon name={statusIcon[status]} size={13} />
      {statusLabel[status]}
    </span>
  );
}

const urgencyIcon: Record<Urgency, IconName> = {
  critical: "alert",
  warning: "clock",
  good: "clock",
  closed: "lock",
};

/** Urgency is always icon + words, never color alone. */
export function DeadlinePill({ deadline }: { deadline: string }) {
  const now = useNow();
  const c = countdown(deadline, now);
  return (
    <span
      className={`pill pill--${c.urgency}`}
      title={`Closes ${new Date(deadline).toLocaleString()}`}
    >
      <Icon name={urgencyIcon[c.urgency]} size={13} />
      <span className="tabular">{c.label}</span>
    </span>
  );
}

export function BigCountdown({ deadline }: { deadline: string }) {
  const now = useNow();
  const c = countdown(deadline, now);
  if (c.ms <= 0) {
    return (
      <div className="bigcount bigcount--closed" role="timer" aria-live="off">
        <Icon name="lock" size={22} />
        <span>Bidding closed</span>
      </div>
    );
  }
  const units: [number, string][] = [
    [c.days, "days"],
    [c.hours, "hrs"],
    [c.minutes, "min"],
    [c.seconds, "sec"],
  ];
  return (
    <div
      className={`bigcount bigcount--${c.urgency}`}
      role="timer"
      aria-label={`${c.days} days ${c.hours} hours ${c.minutes} minutes until the submission deadline`}
    >
      {units.map(([value, unit]) => (
        <div className="bigcount__unit" key={unit}>
          <span className="bigcount__value tabular">{pad(value)}</span>
          <span className="bigcount__label">{unit}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- Solicitation card ---------- */

export function SolicitationCard({
  item,
  index = 0,
}: {
  item: SolicitationSummary;
  index?: number;
}) {
  const now = useNow();
  const [following, toggleFollow] = useFollowing();
  const toast = useToast();
  const isOpen = item.status === "OPEN";
  const elapsed = windowElapsed(item.publishedAt, item.submissionDeadline, now);
  const urgency = countdown(item.submissionDeadline, now).urgency;
  const isFollowing = following.has(item.id);

  return (
    <article
      className="card"
      style={
        { "--i": index, viewTransitionName: `sol-${item.id}` } as CSSProperties
      }
    >
      <div className="card__top">
        <span className="card__number">{item.number}</span>
        <span className="tag">{item.type}</span>
        <StatusBadge status={item.status} />
        <button
          type="button"
          className={`iconbtn card__follow ${isFollowing ? "is-on" : ""}`}
          aria-pressed={isFollowing}
          aria-label={
            isFollowing
              ? `Stop following ${item.title}`
              : `Follow ${item.title}`
          }
          onClick={() => {
            const on = toggleFollow(item.id);
            toast(
              on
                ? `Following ${item.number} — you'll get every addendum.`
                : `Unfollowed ${item.number}.`,
            );
          }}
        >
          <Icon name={isFollowing ? "bellOn" : "bell"} size={16} />
        </button>
      </div>

      <h3 className="card__title">
        <a
          href={`#/s/${item.id}`}
          onClick={(e) => {
            e.preventDefault();
            navigate(`/s/${item.id}`);
          }}
        >
          {item.title}
        </a>
      </h3>
      <p className="card__agency">
        <Icon name="building" size={14} /> {item.agency.name} ·{" "}
        {item.department}
      </p>
      <p className="card__summary">{item.summary}</p>

      <div className="card__codes">
        {item.commodityCodes.map((c) => (
          <span className="code" key={c.code} title={`${c.scheme} ${c.code}`}>
            {c.title}
          </span>
        ))}
      </div>

      <footer className="card__foot">
        {isOpen ? (
          <>
            <DeadlinePill deadline={item.submissionDeadline} />
            <div
              className={`progress progress--${urgency}`}
              role="progressbar"
              aria-label="Share of bidding window elapsed"
              aria-valuenow={Math.round(elapsed * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ transform: `scaleX(${elapsed})` }} />
            </div>
          </>
        ) : item.status === "AWARDED" && item.awardAmount ? (
          <span className="card__award">
            <Icon name="award" size={14} /> {item.awardedVendor} ·{" "}
            {money(item.awardAmount)}
          </span>
        ) : (
          <span className="muted">
            Closed {shortDate(item.submissionDeadline)}
          </span>
        )}
        <span className="card__meta">
          <span title="Plan holders">
            <Icon name="users" size={14} /> {item.planHolderCount}
          </span>
          <span title="Sealed submissions">
            <Icon name="lock" size={14} /> {item.sealedSubmissionCount}
          </span>
          {item.estimatedBudget ? (
            <strong>{money(item.estimatedBudget)}</strong>
          ) : null}
        </span>
      </footer>
    </article>
  );
}

export function CardSkeleton() {
  return (
    <div className="card card--skeleton" aria-hidden="true">
      <span className="sk sk--sm" />
      <span className="sk sk--lg" />
      <span className="sk sk--md" />
      <span className="sk sk--full" />
      <span className="sk sk--full" />
    </div>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty__glyph">
        <Icon name="inbox" size={28} />
      </div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/* ---------- Toasts ---------- */

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
  const push = useCallback<ToastFn>((message) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, message }]);
    setTimeout(
      () => setToasts((list) => list.filter((t) => t.id !== id)),
      3200,
    );
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <Icon name="check" size={16} />
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
