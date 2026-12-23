import type { BidOpeningView, OpenedBid } from "@cc3-bboard/contracts";
import { useState } from "react";
import { Gate } from "../components/Gate";
import { Icon } from "../components/Icon";
import { BigCountdown, EmptyState } from "../components/ui";
import { api, useApi } from "../lib/api";
import { longDateTime, moneyFull } from "../lib/format";
import { navigate, useNow } from "../lib/hooks";
import { membershipFor, useSession } from "../lib/session";
import { useToast } from "../lib/toast";

const formatBytes = (n: number) =>
  n >= 1024 * 1024
    ? `${Number((n / 1024 / 1024).toFixed(1))} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

export function BidOpeningPage({ id }: { id: string }) {
  return (
    <Gate
      roles={["BUYER", "AGENCY_ADMIN"]}
      title="Bid opening"
      description="Sign in with an agency buyer account to run bid openings and publish bid tabs."
    >
      <Opening id={id} />
    </Gate>
  );
}

function Opening({ id }: { id: string }) {
  const loaded = useApi(
    (signal) => api.bidOpening(id, signal),
    `opening-${id}`,
  );
  const [local, setLocal] = useState<BidOpeningView | null>(null);
  const view = local ?? loaded.data;
  const { user } = useSession();
  const agency =
    membershipFor(user, "BUYER", "AGENCY_ADMIN")?.organizationName ?? "";

  if (loaded.status === "error" && !view) {
    return (
      <div className="page">
        <Back />
        <EmptyState title="Solicitation not found">
          <p className="muted">
            It doesn't exist or belongs to another agency.
          </p>
        </EmptyState>
      </div>
    );
  }
  if (!view) return <div className="page" aria-busy="true" />;

  return (
    <div className="page">
      <Back />
      <header className="page__head">
        <p className="eyebrow">
          Bid opening · {agency} · {view.number}
        </p>
        <h1>{view.title}</h1>
        <p className="muted">
          <button
            type="button"
            className="linkbtn"
            onClick={() => navigate(`/s/${view.id}`)}
          >
            View public page
          </button>
        </p>
      </header>

      {view.openedAt && view.bids ? (
        <Tabulation key={view.openedAt} view={view} onSaved={setLocal} />
      ) : (
        <Sealed view={view} onOpened={setLocal} />
      )}
    </div>
  );
}

function Back() {
  return (
    <button type="button" className="back" onClick={() => navigate("/buyer")}>
      <Icon name="arrowLeft" size={16} /> Agency workspace
    </button>
  );
}

function Sealed({
  view,
  onOpened,
}: {
  view: BidOpeningView;
  onOpened: (v: BidOpeningView) => void;
}) {
  const now = useNow();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const deadline = view.submissionDeadline;
  const closed = !!deadline && Date.parse(deadline) <= now;
  const plural = view.sealedCount === 1 ? "bid" : "bids";

  const open = () => {
    setBusy(true);
    api
      .openBids(view.id)
      .then((v) => {
        onOpened(v);
        toast(`${v.number}: ${v.bids?.length ?? 0} sealed ${plural} opened.`);
      })
      .catch((error: unknown) => toast(message(error)))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
      });
  };

  if (view.status === "DRAFT") {
    return (
      <section className="panel">
        <p className="muted">Publish this draft before it can receive bids.</p>
      </section>
    );
  }

  return (
    <section className="panel opening">
      <div className="vault">
        <div className="vault__icon">
          <Icon name="lock" size={22} />
        </div>
        <div>
          <p className="vault__title">
            {view.sealedCount} sealed {plural}
          </p>
          <p className="vault__text">
            Encrypted at rest. Vendor names, files and amounts stay hidden until
            the official opening.
          </p>
        </div>
      </div>

      {!closed && deadline ? (
        <div className="opening__wait">
          <p className="side__label">
            Opening unlocks when submissions close in
          </p>
          <BigCountdown deadline={deadline} />
          <p className="side__deadline">{longDateTime(deadline)}</p>
        </div>
      ) : confirming ? (
        <div
          className="callout"
          role="alertdialog"
          aria-labelledby="confirm-open"
        >
          <Icon name="alert" size={18} />
          <div>
            <strong id="confirm-open">Run the official bid opening?</strong>
            <p className="muted">
              This decrypts all {view.sealedCount} {plural} for your agency and
              is recorded publicly with your name, IP address and UTC time. It
              can't be undone.
            </p>
          </div>
          <div className="callout__actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy}
              onClick={open}
            >
              <Icon name="unlock" size={16} />{" "}
              {busy ? "Opening…" : `Open ${view.sealedCount} sealed ${plural}`}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="opening__ready">
          <p>
            Submissions closed {deadline ? longDateTime(deadline) : ""}. The
            bids are ready for their official opening.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setConfirming(true)}
          >
            <Icon name="unlock" size={16} /> Run the official bid opening
          </button>
        </div>
      )}
    </section>
  );
}

interface Row {
  amount: string;
  responsive: boolean;
}

const initialRows = (bids: OpenedBid[]) =>
  Object.fromEntries(
    bids.map((b) => [
      b.submissionId,
      {
        amount: b.bidAmount === null ? "" : String(b.bidAmount),
        responsive: b.responsive ?? true,
      },
    ]),
  ) as Record<string, Row>;

function Tabulation({
  view,
  onSaved,
}: {
  view: BidOpeningView;
  onSaved: (v: BidOpeningView) => void;
}) {
  const toast = useToast();
  const bids = view.bids ?? [];
  const [rows, setRows] = useState(() => initialRows(bids));
  const [busy, setBusy] = useState(false);
  const published = !!view.tabulationPublishedAt;

  const update = (id: string, patch: Partial<Row>) =>
    setRows((r) => {
      const current = r[id] ?? { amount: "", responsive: true };
      return { ...r, [id]: { ...current, ...patch } };
    });

  const invalid = bids.some((b) => {
    const value = rows[b.submissionId]?.amount ?? "";
    return value !== "" && !(Number(value) >= 0);
  });

  const save = (publish: boolean) => {
    setBusy(true);
    api
      .saveTabulation(view.id, {
        publish,
        entries: bids.map((b) => {
          const row = rows[b.submissionId] ?? { amount: "", responsive: true };
          return {
            submissionId: b.submissionId,
            bidAmount: row.amount === "" ? null : Number(row.amount),
            responsive: row.responsive,
          };
        }),
      })
      .then((v) => {
        onSaved(v);
        toast(
          publish && !published
            ? "Bid tab published on the public page."
            : published
              ? "Public bid tab updated."
              : "Saved. Publish when the tab is final.",
        );
      })
      .catch((error: unknown) => toast(message(error)))
      .finally(() => setBusy(false));
  };

  return (
    <section className="panel" aria-labelledby="tab-heading">
      <div className="panel__head">
        <h2 id="tab-heading">
          <Icon name="unlock" size={18} /> Opened bids{" "}
          <span className="count">{bids.length}</span>
        </h2>
        <span className="muted small">
          Opened {view.openedAt ? longDateTime(view.openedAt) : ""}
          {view.openedBy ? ` by ${view.openedBy}` : ""}
        </span>
      </div>

      {bids.length === 0 ? (
        <p className="muted">No bids were received.</p>
      ) : (
        <div className="table-scroll">
          <table className="opening-table">
            <thead>
              <tr>
                <th scope="col">Vendor</th>
                <th scope="col">Files</th>
                <th scope="col">Bid amount (USD)</th>
                <th scope="col">Responsive</th>
              </tr>
            </thead>
            <tbody>
              {bids.map((b) => {
                const row = rows[b.submissionId] ?? {
                  amount: "",
                  responsive: true,
                };
                return (
                  <tr key={b.submissionId}>
                    <th scope="row">
                      {b.vendor}
                      <span className="tab__classes">
                        <code className="receipt">{b.receipt}</code> · sealed{" "}
                        {longDateTime(b.submittedAt)}
                      </span>
                      {b.classifications.length > 0 && (
                        <span className="tab__classes">
                          {b.classifications.join(" · ")}
                        </span>
                      )}
                    </th>
                    <td>
                      {b.files.length === 0 ? (
                        <span className="muted small">
                          No electronic files on record
                        </span>
                      ) : (
                        <ul className="opening-files">
                          {b.files.map((f) => (
                            <li key={f.id}>
                              <a
                                href={api.bidFileUrl(b.submissionId, f.id)}
                                download={f.name}
                                title={`SHA-256 ${f.sha256}`}
                              >
                                <Icon name="download" size={14} /> {f.name}
                              </a>{" "}
                              <span className="muted small">
                                {formatBytes(f.sizeBytes)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>
                      <input
                        className="input input--amount"
                        inputMode="decimal"
                        aria-label={`Bid amount for ${b.vendor}`}
                        value={row.amount}
                        placeholder="0.00"
                        onChange={(e) =>
                          update(b.submissionId, { amount: e.target.value })
                        }
                      />
                      {row.amount !== "" && Number(row.amount) >= 0 && (
                        <span className="muted small tabular">
                          {moneyFull(Number(row.amount))}
                        </span>
                      )}
                    </td>
                    <td>
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={row.responsive}
                          onChange={(e) =>
                            update(b.submissionId, {
                              responsive: e.target.checked,
                            })
                          }
                        />
                        <span>
                          {row.responsive ? "Responsive" : "Non-responsive"}
                        </span>
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {bids.length > 0 && (
        <div className="opening__actions">
          <p className="muted small" role="status">
            {published && view.tabulationPublishedAt
              ? `Public since ${longDateTime(view.tabulationPublishedAt)}. Changes publish immediately and are logged.`
              : "Amounts stay private until you publish the bid tab."}
          </p>
          {invalid && (
            <p className="form__error" role="alert">
              <Icon name="alert" size={15} /> Amounts must be positive numbers.
            </p>
          )}
          {!published && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy || invalid}
              onClick={() => save(false)}
            >
              Save draft
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy || invalid}
            onClick={() => save(true)}
          >
            {published ? "Update public bid tab" : "Publish bid tab"}
          </button>
        </div>
      )}
    </section>
  );
}
