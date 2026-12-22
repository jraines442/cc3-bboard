import type {
  AgencySolicitation,
  SolicitationType,
} from "@cc3-bboard/contracts";
import { useState, type FormEvent } from "react";
import { ApiRequestError, api, useApi } from "../lib/api";
import { longDateTime } from "../lib/format";
import { navigate } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { Icon } from "./Icon";
import { StatusBadge } from "./ui";

const DAY = 86_400_000;
const TYPES: SolicitationType[] = ["RFP", "RFQ", "ITB", "RFI"];

/** `datetime-local` value for a date, in the browser's time zone. */
const toLocalInput = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);

export function AgencyWorkspace({ agencyName }: { agencyName: string }) {
  const [version, setVersion] = useState(0);
  const list = useApi(
    (signal) => api.agencySolicitations(signal),
    `agency-${version}`,
  );
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const reload = () => setVersion((v) => v + 1);

  const publish = (s: AgencySolicitation) => {
    api
      .publishSolicitation(s.id)
      .then(() => {
        toast(`${s.number} is live on the public board.`);
        reload();
      })
      .catch((error: unknown) =>
        toast(error instanceof Error ? error.message : "Publish failed."),
      );
  };

  return (
    <section className="panel" aria-labelledby="agency-heading">
      <div className="panel__head">
        <h2 id="agency-heading">
          <Icon name="building" size={18} /> {agencyName} solicitations
        </h2>
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => setCreating((c) => !c)}
        >
          {creating ? "Close" : "New draft"}
        </button>
      </div>

      {creating && (
        <DraftForm
          onCreated={(s) => {
            setCreating(false);
            toast(`${s.number} saved as a draft. Publish it when it's ready.`);
            reload();
          }}
        />
      )}

      {!list.data ? (
        <p className="muted">Loading…</p>
      ) : list.data.length === 0 ? (
        <p className="muted">No solicitations yet. Start a draft.</p>
      ) : (
        <ul className="agency-list">
          {list.data.map((s) => (
            <li key={s.id}>
              <span className="mini__number">{s.number}</span>
              <span className="agency-list__title">{s.title}</span>
              {s.status === "DRAFT" ? (
                <span className="badge">Draft</span>
              ) : (
                <StatusBadge status={s.status} />
              )}
              <span className="muted small">
                {s.submissionDeadline
                  ? `Due ${longDateTime(s.submissionDeadline)}`
                  : "No deadline"}
              </span>
              {s.status === "DRAFT" ? (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => publish(s)}
                >
                  Publish
                </button>
              ) : s.status === "CLOSED" && !s.openedAt ? (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => navigate(`/buyer/s/${s.id}`)}
                >
                  <Icon name="unlock" size={14} /> Open {s.sealedCount}{" "}
                  {s.sealedCount === 1 ? "bid" : "bids"}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => navigate(`/buyer/s/${s.id}`)}
                >
                  {s.openedAt ? "Bid tab" : `${s.sealedCount} sealed`}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DraftForm({
  onCreated,
}: {
  onCreated: (s: AgencySolicitation) => void;
}) {
  const [form, setForm] = useState(() => ({
    number: "",
    title: "",
    type: "RFP" as SolicitationType,
    department: "",
    summary: "",
    budget: "",
    deadline: toLocalInput(new Date(Date.now() + 21 * DAY)),
  }));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const deadline = new Date(form.deadline);
    try {
      const created = await api.createSolicitation({
        number: form.number,
        title: form.title,
        type: form.type,
        department: form.department,
        summary: form.summary,
        description: form.summary,
        scope: [],
        estimatedBudget: form.budget ? Number(form.budget) : null,
        questionDeadline: new Date(deadline.getTime() - 5 * DAY).toISOString(),
        submissionDeadline: deadline.toISOString(),
        commodityCodes: [],
      });
      onCreated(created);
    } catch (caught) {
      setError(
        caught instanceof ApiRequestError && caught.issues?.length
          ? caught.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join(" · ")
          : caught instanceof Error
            ? caught.message
            : "Couldn't save the draft.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form form--grid" onSubmit={(e) => void submit(e)}>
      <label className="field">
        <span>Number</span>
        <input
          value={form.number}
          onChange={set("number")}
          placeholder="HP-PW-2027-001"
          required
        />
      </label>
      <label className="field">
        <span>Type</span>
        <select value={form.type} onChange={set("type")}>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="field field--wide">
        <span>Title</span>
        <input value={form.title} onChange={set("title")} required />
      </label>
      <label className="field">
        <span>Department</span>
        <input value={form.department} onChange={set("department")} required />
      </label>
      <label className="field">
        <span>Estimated budget (USD)</span>
        <input
          type="number"
          min="0"
          step="1000"
          value={form.budget}
          onChange={set("budget")}
        />
      </label>
      <label className="field field--wide">
        <span>Summary</span>
        <textarea
          rows={3}
          value={form.summary}
          onChange={set("summary")}
          required
        />
      </label>
      <label className="field">
        <span>Submission deadline</span>
        <input
          type="datetime-local"
          value={form.deadline}
          onChange={set("deadline")}
          required
        />
      </label>
      {error && (
        <p className="form__error field--wide" role="alert">
          <Icon name="alert" size={15} /> {error}
        </p>
      )}
      <div className="field--wide">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? "Saving…" : "Save draft"}
        </button>
      </div>
    </form>
  );
}
