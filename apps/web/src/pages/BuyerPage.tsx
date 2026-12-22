import { AgencyWorkspace } from "../components/AgencyWorkspace";
import { Gate } from "../components/Gate";
import type {
  SolicitationStatus,
  SolicitationSummary,
} from "@cc3-bboard/contracts";
import { Icon, type IconName } from "../components/Icon";
import { DeadlinePill, EmptyState, StatusBadge } from "../components/ui";
import { api, useApi } from "../lib/api";
import { countdown, money, shortDate, timeAgo } from "../lib/format";
import { navigate, useNow } from "../lib/hooks";
import { membershipFor, useSession } from "../lib/session";

const DAY = 86_400_000;
const RADAR_DAYS = 30;

const COLUMNS: { status: SolicitationStatus; title: string }[] = [
  { status: "OPEN", title: "Open for bids" },
  { status: "CLOSED", title: "Awaiting opening" },
  { status: "PENDING_AWARD", title: "Evaluation" },
  { status: "AWARDED", title: "Awarded" },
];

export function BuyerPage() {
  return (
    <Gate
      roles={["BUYER", "AGENCY_ADMIN"]}
      title="Agency workspace"
      description="Sign in with an agency buyer account to draft, publish and manage solicitations."
    >
      <BuyerDashboard />
    </Gate>
  );
}

function BuyerDashboard() {
  const { user } = useSession();
  const agencyName =
    membershipFor(user, "BUYER", "AGENCY_ADMIN")?.organizationName ??
    "Your agency";
  const list = useApi((signal) => api.solicitations({}, signal), "buyer-all");
  const activity = useApi((signal) => api.activity(signal), "activity");
  const now = useNow();

  if (list.status === "error")
    return <EmptyState title="Dashboard unavailable" />;
  // The public list spans every agency; this workspace shows only the caller's.
  const items = (list.data?.items ?? []).filter(
    (s) => s.agency.name === agencyName,
  );
  const open = items.filter((s) => s.status === "OPEN");
  const awaiting = items.filter((s) => s.status === "CLOSED");
  const sealed = open.reduce((n, s) => n + s.sealedSubmissionCount, 0);
  const holders = open.reduce((n, s) => n + s.planHolderCount, 0);

  return (
    <div className="page">
      <header className="page__head">
        <p className="eyebrow">Agency workspace · {agencyName}</p>
        <h1>Procurement command center</h1>
        <p className="muted">
          Everything closing, everything sealed, everything that needs a
          decision.
        </p>
      </header>

      <div className="kpis">
        <Kpi
          icon="pulse"
          label="Open solicitations"
          value={String(open.length)}
        />
        <Kpi icon="lock" label="Sealed bids in vault" value={String(sealed)} />
        <Kpi icon="users" label="Active plan holders" value={String(holders)} />
        <Kpi
          icon="alert"
          label="Needs bid opening"
          value={String(awaiting.length)}
          tone={awaiting.length ? "warning" : undefined}
        />
      </div>

      {awaiting.map((s) => (
        <div className="callout" key={s.id} role="note">
          <Icon name="unlock" size={18} />
          <div>
            <strong>{s.number} is ready for its official bid opening.</strong>
            <p className="muted">
              {s.sealedSubmissionCount} sealed bids · deadline passed{" "}
              {timeAgo(s.submissionDeadline, now)}. Opening is logged with your
              user ID, IP and UTC timestamp.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate(`/buyer/s/${s.id}`)}
          >
            Open bids
          </button>
        </div>
      ))}

      <AgencyWorkspace agencyName={agencyName} />

      <section className="panel">
        <div className="panel__head">
          <h2>Deadline radar</h2>
          <span className="muted">Next {RADAR_DAYS} days</span>
        </div>
        <Radar items={open} now={now} />
      </section>

      <div className="split">
        <section className="pipeline" aria-label="Pipeline">
          {COLUMNS.map((col) => {
            const colItems = items.filter((s) => s.status === col.status);
            return (
              <div className="pipeline__col" key={col.status}>
                <h3>
                  {col.title} <span className="count">{colItems.length}</span>
                </h3>
                {colItems.map((s) => (
                  <button
                    type="button"
                    className="mini"
                    key={s.id}
                    onClick={() => navigate(`/s/${s.id}`)}
                  >
                    <span className="mini__number">{s.number}</span>
                    <span className="mini__title">{s.title}</span>
                    <span className="mini__foot">
                      {s.status === "OPEN" ? (
                        <DeadlinePill deadline={s.submissionDeadline} />
                      ) : (
                        <StatusBadge status={s.status} />
                      )}
                      {s.estimatedBudget ? (
                        <span className="muted">
                          {money(s.estimatedBudget)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
        </section>

        <section className="panel feed" aria-labelledby="feed-heading">
          <h2 id="feed-heading">Live activity</h2>
          <ol>
            {(activity.data ?? []).map((a) => (
              <li key={a.id}>
                <span
                  className={`feed__dot ticker__kind--${a.kind}`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  className="linkbtn"
                  onClick={() => navigate(`/s/${a.solicitationId}`)}
                >
                  {a.message}
                </button>
                <span className="muted small">{timeAgo(a.at, now)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  tone,
}: {
  icon: IconName;
  label: string;
  value: string;
  tone?: "warning";
}) {
  return (
    <div className={`kpi ${tone ? `kpi--${tone}` : ""}`}>
      <Icon name={icon} size={18} />
      <span className="kpi__value tabular">{value}</span>
      <span className="kpi__label">{label}</span>
    </div>
  );
}

/** One series on a time axis: position = deadline, labels carry identity. */
function Radar({ items, now }: { items: SolicitationSummary[]; now: number }) {
  const inWindow = items
    .filter((s) => Date.parse(s.submissionDeadline) - now < RADAR_DAYS * DAY)
    .sort((a, b) => a.submissionDeadline.localeCompare(b.submissionDeadline));
  const ticks = [0, 7, 14, 21, 28];

  return (
    <div className="radar">
      <div className="radar__axis" aria-hidden="true">
        {ticks.map((d) => (
          <span key={d} style={{ left: `${(d / RADAR_DAYS) * 100}%` }}>
            {d === 0
              ? "Today"
              : shortDate(new Date(now + d * DAY).toISOString())}
          </span>
        ))}
      </div>
      <ol className="radar__rows">
        {inWindow.map((s) => {
          const c = countdown(s.submissionDeadline, now);
          const left = Math.max(0, (c.ms / (RADAR_DAYS * DAY)) * 100);
          return (
            <li key={s.id}>
              <button
                type="button"
                className="radar__row"
                onClick={() => navigate(`/s/${s.id}`)}
              >
                <span className="radar__name">{s.number}</span>
                <span className="radar__lane">
                  <span className="radar__stem" style={{ width: `${left}%` }} />
                  <span
                    className={`radar__dot radar__dot--${c.urgency}`}
                    style={{ left: `${left}%` }}
                    title={`${s.title}: ${c.label}`}
                  />
                </span>
                <span className={`radar__when urgency--${c.urgency}`}>
                  {c.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
