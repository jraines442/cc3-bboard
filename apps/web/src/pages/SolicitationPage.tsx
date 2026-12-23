import type { SolicitationDetail, TimelineEvent } from "@cc3-bboard/contracts";
import { BidPanel } from "../components/BidPanel";
import { Icon } from "../components/Icon";
import { BigCountdown, EmptyState, StatusBadge } from "../components/ui";
import { useState } from "react";
import { ApiRequestError, api, useApi } from "../lib/api";
import {
  longDateTime,
  money,
  moneyFull,
  shortDate,
  timeAgo,
  typeLabel,
} from "../lib/format";
import { loginHref, useFollow } from "../lib/follow";
import { navigate, useNow } from "../lib/hooks";
import { hasRole, membershipFor, useSession } from "../lib/session";
import { useToast } from "../lib/toast";

export function SolicitationPage({ id }: { id: string }) {
  const detail = useApi((signal) => api.solicitation(id, signal), id);

  if (detail.status === "error") {
    return (
      <div className="page">
        <BackLink />
        <EmptyState title="Solicitation not found">
          <p className="muted">
            It may have been withdrawn or the link is mistyped.
          </p>
        </EmptyState>
      </div>
    );
  }
  if (!detail.data) {
    return (
      <div className="page">
        <BackLink />
        <div className="detail-skeleton" aria-busy="true">
          <span className="sk sk--sm" />
          <span className="sk sk--xl" />
          <span className="sk sk--md" />
        </div>
      </div>
    );
  }
  return <Detail s={detail.data} />;
}

function BackLink() {
  return (
    <button
      type="button"
      className="back"
      onClick={() => (history.length > 1 ? history.back() : navigate("/"))}
    >
      <Icon name="arrowLeft" size={16} /> All opportunities
    </button>
  );
}

function Detail({ s }: { s: SolicitationDetail }) {
  const now = useNow();
  const toast = useToast();
  const { isFollowing, toggle } = useFollow(s.id, s.number);
  const [planHolders, setPlanHolders] = useState(s.planHolderCount);
  const { user } = useSession();
  const isVendor = hasRole(user, "VENDOR");
  const ownsIt =
    membershipFor(user, "BUYER", "AGENCY_ADMIN")?.organizationName ===
    s.agency.name;

  const download = (documentId: string) => {
    api
      .accessDocument(s.id, documentId)
      .then((result) => {
        setPlanHolders(result.planHolderCount);
        toast(
          result.url
            ? "Download starting."
            : `You're a plan holder on ${s.number}. File downloads arrive with document storage.`,
        );
        if (result.url) window.location.assign(result.url);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiRequestError && error.status === 401) {
          toast("Sign in with a vendor account to download bid documents.");
          navigate(loginHref());
        } else {
          toast(error instanceof Error ? error.message : "Download failed.");
        }
      });
  };
  const deadlinePassed = Date.parse(s.submissionDeadline) <= now;

  return (
    <div className="page detail">
      <BackLink />

      <header
        className="detail__head"
        style={{ viewTransitionName: `sol-${s.id}` }}
      >
        <div className="detail__badges">
          <span className="card__number">{s.number}</span>
          <span className="tag" title={typeLabel[s.type]}>
            {s.type}
          </span>
          <StatusBadge status={s.status} />
        </div>
        <h1>{s.title}</h1>
        <p className="detail__agency">
          <Icon name="building" size={16} /> {s.agency.name}, {s.agency.region}{" "}
          · {s.department}
        </p>
        <div className="detail__actions">
          <button
            type="button"
            className={`btn ${isFollowing ? "btn--ghost" : "btn--primary"}`}
            aria-pressed={isFollowing}
            onClick={toggle}
          >
            <Icon name={isFollowing ? "bellOn" : "bell"} size={16} />
            {isFollowing ? "Following" : "Follow this bid"}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              void navigator.clipboard?.writeText(window.location.href);
              toast("Link copied.");
            }}
          >
            <Icon name="link" size={16} /> Copy link
          </button>
        </div>
      </header>

      <div className="detail__layout">
        <div className="detail__main">
          {isVendor && (
            <BidPanel key={s.id} solicitationId={s.id} number={s.number} />
          )}

          <section className="panel">
            <h2>Overview</h2>
            <p>{s.description}</p>
            <ul className="scope">
              {s.scope.map((line) => (
                <li key={line}>
                  <Icon name="check" size={16} /> {line}
                </li>
              ))}
            </ul>
            <div className="card__codes">
              {s.commodityCodes.map((c) => (
                <span className="code" key={c.code}>
                  {c.scheme} {c.code} · {c.title}
                </span>
              ))}
            </div>
          </section>

          <section className="panel">
            <h2>Timeline</h2>
            <Timeline events={s.timeline} now={now} />
          </section>

          {s.tabulation && (
            <section className="panel">
              <h2>Bid tabulation</h2>
              <Tabulation rows={s.tabulation} />
            </section>
          )}

          <section className="panel">
            <h2>
              Documents <span className="count">{s.documents.length}</span>
            </h2>
            <ul className="docs">
              {s.documents.map((d) => (
                <li key={d.id}>
                  <span className={`doc-ext doc-ext--${d.kind}`}>{d.kind}</span>
                  <span className="docs__name">
                    {d.name}
                    {d.addendum && (
                      <span className="tag tag--warn">
                        Addendum {d.addendum}
                      </span>
                    )}
                  </span>
                  <span className="muted tabular">{formatSize(d.sizeKb)}</span>
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={`Download ${d.name}`}
                    onClick={() => download(d.id)}
                  >
                    <Icon name="download" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {s.addenda.length > 0 && (
            <section className="panel">
              <h2>
                Addenda <span className="count">{s.addenda.length}</span>
              </h2>
              <ol className="addenda">
                {s.addenda.map((a) => (
                  <li key={a.number}>
                    <strong>Addendum {a.number}</strong>
                    <span className="muted"> · {timeAgo(a.issuedAt, now)}</span>
                    <p>{a.summary}</p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="panel">
            <h2>
              Questions &amp; answers{" "}
              <span className="count">{s.questions.length}</span>
            </h2>
            {s.questions.length === 0 ? (
              <p className="muted">
                No questions published yet. Answers are posted to every vendor
                at once.
              </p>
            ) : (
              <div className="qa">
                {s.questions.map((q, i) => (
                  <details key={q.id} open={i === 0}>
                    <summary>
                      <Icon name="chevron" size={16} />
                      {q.question}
                    </summary>
                    <p>{q.answer}</p>
                    <p className="muted small">
                      Answered {timeAgo(q.answeredAt, now)} · asker anonymized
                    </p>
                  </details>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="detail__side">
          <div className="panel panel--sticky">
            <p className="side__label">
              {deadlinePassed
                ? "Submission deadline passed"
                : "Submissions close in"}
            </p>
            <BigCountdown deadline={s.submissionDeadline} />
            <p className="side__deadline">
              {longDateTime(s.submissionDeadline)}
            </p>

            <Vault s={s} deadlinePassed={deadlinePassed} />

            <dl className="facts">
              <div>
                <dt>Estimated value</dt>
                <dd>
                  {s.estimatedBudget
                    ? moneyFull(s.estimatedBudget)
                    : "Not disclosed"}
                </dd>
              </div>
              <div>
                <dt>Plan holders</dt>
                <dd>{planHolders} vendors</dd>
              </div>
              {s.questionDeadline && (
                <div>
                  <dt>Q&amp;A cutoff</dt>
                  <dd>{shortDate(s.questionDeadline)}</dd>
                </div>
              )}
              {s.preBid && (
                <div>
                  <dt>
                    {s.preBid.mandatory
                      ? "Mandatory pre-bid"
                      : "Pre-bid conference"}
                  </dt>
                  <dd>
                    {shortDate(s.preBid.at)} · {s.preBid.location}
                  </dd>
                </div>
              )}
              {s.awardedVendor && s.awardAmount && (
                <div>
                  <dt>Awarded to</dt>
                  <dd>
                    {s.awardedVendor} · {money(s.awardAmount)}
                  </dd>
                </div>
              )}
            </dl>

            {ownsIt ? (
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={() => navigate(`/buyer/s/${s.id}`)}
              >
                <Icon name="unlock" size={16} /> Bid opening &amp; tabulation
              </button>
            ) : s.status === "OPEN" && !deadlinePassed ? (
              isVendor ? (
                <a
                  className="btn btn--primary btn--block"
                  href="#your-bid"
                  onClick={(e) => {
                    e.preventDefault();
                    document
                      .getElementById("your-bid")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Submit a sealed bid <Icon name="arrowRight" size={16} />
                </a>
              ) : !user ? (
                <button
                  type="button"
                  className="btn btn--primary btn--block"
                  onClick={() => navigate(loginHref())}
                >
                  Sign in to submit a sealed bid{" "}
                  <Icon name="arrowRight" size={16} />
                </button>
              ) : null
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Vault({
  s,
  deadlinePassed,
}: {
  s: SolicitationDetail;
  deadlinePassed: boolean;
}) {
  const opened = s.status === "PENDING_AWARD" || s.status === "AWARDED";
  return (
    <div className={`vault ${opened ? "vault--open" : ""}`}>
      <div className="vault__icon">
        <Icon name={opened ? "unlock" : "lock"} size={22} />
      </div>
      <div>
        <p className="vault__title">
          {s.sealedSubmissionCount} sealed{" "}
          {s.sealedSubmissionCount === 1 ? "bid" : "bids"}
        </p>
        <p className="vault__text">
          {opened
            ? "Opened at the official public bid opening. Logged in the audit trail."
            : deadlinePassed
              ? "Deadline passed. Files stay locked until a buyer runs the official opening."
              : "Encrypted and time-locked. Nobody, including the buyer, can open them before the deadline."}
        </p>
      </div>
    </div>
  );
}

const formatSize = (kb: number) =>
  kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;

function Timeline({ events, now }: { events: TimelineEvent[]; now: number }) {
  const first = events[0];
  const last = events[events.length - 1];
  if (!first || !last) return null;
  const start = Date.parse(first.at);
  const end = Math.max(Date.parse(last.at), now);
  const span = Math.max(end - start, 1);
  const pos = (iso: string) => ((Date.parse(iso) - start) / span) * 100;
  const nowPos = Math.min(100, ((now - start) / span) * 100);

  return (
    <div className="timeline">
      <div className="timeline__track" aria-hidden="true">
        <span className="timeline__fill" style={{ width: `${nowPos}%` }} />
        {events.map((e) => (
          <span
            key={`${e.kind}-${e.at}`}
            className={`timeline__dot ${Date.parse(e.at) <= now ? "is-past" : ""} timeline__dot--${e.kind}`}
            style={{ left: `${pos(e.at)}%` }}
            title={`${e.label} · ${longDateTime(e.at)}`}
          />
        ))}
        <span className="timeline__now" style={{ left: `${nowPos}%` }}>
          Now
        </span>
      </div>
      <ol className="timeline__list">
        {events.map((e) => {
          const past = Date.parse(e.at) <= now;
          return (
            <li key={`${e.kind}-${e.at}`} className={past ? "is-past" : ""}>
              <span className="timeline__marker" aria-hidden="true">
                {past ? <Icon name="check" size={12} /> : null}
              </span>
              <span className="timeline__label">{e.label}</span>
              <span className="muted tabular">{shortDate(e.at)}</span>
              <span className="sr-only">{past ? "completed" : "upcoming"}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Single-series bar table: the table is the chart's own accessible table view. */
function Tabulation({
  rows,
}: {
  rows: NonNullable<SolicitationDetail["tabulation"]>;
}) {
  const sorted = [...rows].sort((a, b) => a.amount - b.amount);
  const max = Math.max(...sorted.map((r) => r.amount));
  return (
    <table className="tab">
      <thead>
        <tr>
          <th scope="col">Vendor</th>
          <th scope="col" className="tab__barcol">
            Bid amount
          </th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr
            key={r.vendor}
            className={
              r.awarded ? "is-awarded" : r.compliant ? "" : "is-nonresponsive"
            }
          >
            <th scope="row">
              {r.vendor}
              {r.classifications.length > 0 && (
                <span className="tab__classes">
                  {r.classifications.join(" · ")}
                </span>
              )}
            </th>
            <td className="tab__barcol">
              <span
                className="tab__bar"
                title={`${r.vendor}: ${moneyFull(r.amount)}`}
              >
                <span style={{ width: `${(r.amount / max) * 100}%` }} />
              </span>
              <span className="tabular">{moneyFull(r.amount)}</span>
            </td>
            <td>
              {r.awarded ? (
                <span className="pill pill--good">
                  <Icon name="award" size={13} /> Awarded
                </span>
              ) : r.compliant ? (
                <span className="muted">Responsive</span>
              ) : (
                <span className="pill pill--critical">
                  <Icon name="alert" size={13} /> Non-responsive
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
