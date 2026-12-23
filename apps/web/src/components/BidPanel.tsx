import type { SealedFile, VendorBidState } from "@cc3-bboard/contracts";
import { useState } from "react";
import {
  ApiRequestError,
  api,
  sha256Hex,
  uploadBidFile,
  useApi,
} from "../lib/api";
import { longDateTime } from "../lib/format";
import { useToast } from "../lib/toast";
import { Icon } from "./Icon";

interface Pending {
  name: string;
  phase: "hashing" | "uploading";
  progress: number;
}

const formatBytes = (n: number) =>
  n >= 1024 * 1024
    ? `${Number((n / 1024 / 1024).toFixed(1))} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

/** The signed-in vendor's sealed bid on one solicitation: upload, review receipts, withdraw. */
export function BidPanel({
  solicitationId,
  number,
}: {
  solicitationId: string;
  number: string;
}) {
  const toast = useToast();
  const loaded = useApi(
    (signal) => api.bidState(solicitationId, signal),
    `bid-${solicitationId}`,
  );
  // Local updates win over the initial load until the page changes.
  const [local, setLocal] = useState<VendorBidState | null>(null);
  const state = local ?? loaded.data;
  const [pending, setPending] = useState<Pending | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  if (loaded.status === "error" && !state) {
    return (
      <section className="panel" id="your-bid">
        <h2>Your sealed bid</h2>
        <p className="muted">Couldn't load your bid. Refresh to try again.</p>
      </section>
    );
  }
  if (!state) {
    return (
      <section className="panel" id="your-bid" aria-busy="true">
        <h2>Your sealed bid</h2>
        <p className="muted">Loading…</p>
      </section>
    );
  }

  const active = state.status === "RECEIVED";
  const room = state.maxFiles - (active ? state.files.length : 0);
  const canAdd = state.canModify && room > 0 && !pending;

  async function seal(files: File[]) {
    if (!state || !canAdd) return;
    const batch = files.slice(0, room);
    if (files.length > room)
      toast(
        `A bid holds up to ${state.maxFiles} files. Extra files were skipped.`,
      );
    for (const file of batch) {
      if (file.size > state.maxFileBytes) {
        toast(
          `${file.name} is over the ${formatBytes(state.maxFileBytes)} limit.`,
        );
        continue;
      }
      if (file.size === 0) {
        toast(`${file.name} is empty.`);
        continue;
      }
      try {
        setPending({ name: file.name, phase: "hashing", progress: 0 });
        const hash = await sha256Hex(file);
        setPending({ name: file.name, phase: "uploading", progress: 0 });
        const next = await uploadBidFile(solicitationId, file, hash, (p) =>
          setPending({ name: file.name, phase: "uploading", progress: p }),
        );
        setLocal(next);
        toast(`${file.name} sealed. Receipt fingerprint saved.`);
      } catch (error) {
        toast(message(error));
        if (error instanceof ApiRequestError && error.status === 409) break;
      }
    }
    setPending(null);
  }

  const remove = (file: SealedFile) => {
    api
      .removeBidFile(solicitationId, file.id)
      .then((next) => {
        setLocal(next);
        toast(`${file.name} removed from your bid.`);
      })
      .catch((error: unknown) => toast(message(error)));
  };

  const withdraw = () => {
    setConfirmWithdraw(false);
    api
      .withdrawBid(solicitationId)
      .then((next) => {
        setLocal(next);
        toast(`Bid on ${number} withdrawn. Its files were destroyed unopened.`);
      })
      .catch((error: unknown) => toast(message(error)));
  };

  return (
    <section
      className="panel bid-panel"
      id="your-bid"
      aria-labelledby="bid-heading"
    >
      <div className="panel__head">
        <h2 id="bid-heading">
          <Icon name="lock" size={18} /> Your sealed bid
        </h2>
        {state.receipt && state.status !== "WITHDRAWN" && (
          <code className="receipt" title="Your bid receipt number">
            {state.receipt}
          </code>
        )}
      </div>

      <p className="bid-panel__status" role="status">
        {state.status === "OPENED" ? (
          <>
            <Icon name="unlock" size={15} /> Opened at the official bid opening.
          </>
        ) : active ? (
          <>
            <Icon name="shield" size={15} /> Sealed{" "}
            {state.submittedAt ? longDateTime(state.submittedAt) : ""}.{" "}
            {state.canModify
              ? "You can add files, replace them, or withdraw until the deadline."
              : "The deadline has passed. Your bid is locked until the opening."}
          </>
        ) : state.canModify ? (
          state.status === "WITHDRAWN" ? (
            "You withdrew your bid. You can submit a new one until the deadline."
          ) : (
            "No bid submitted yet."
          )
        ) : (
          "Submissions are closed."
        )}
      </p>

      {active && state.files.length > 0 && (
        <ul className="sealed-files">
          {state.files.map((f) => (
            <li key={f.id}>
              <Icon name="file" size={16} />
              <div className="sealed-files__body">
                <span className="sealed-files__name">
                  {f.name}{" "}
                  <span className="muted small">
                    · {formatBytes(f.sizeBytes)}
                  </span>
                </span>
                <code className="hash" title="SHA-256 of the file you uploaded">
                  {f.sha256}
                </code>
              </div>
              {state.canModify && state.files.length > 1 && (
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => remove(f)}
                >
                  <Icon name="x" size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {pending && (
        <div className="upload-progress" role="status" aria-live="polite">
          <span>
            {pending.phase === "hashing"
              ? "Fingerprinting"
              : "Encrypting and uploading"}{" "}
            <strong>{pending.name}</strong>
          </span>
          <progress
            max={1}
            value={pending.phase === "hashing" ? undefined : pending.progress}
            aria-label={`Upload progress for ${pending.name}`}
          />
        </div>
      )}

      {canAdd && (
        <label
          className={`drop ${dragging ? "is-dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void seal([...e.dataTransfer.files]);
          }}
        >
          <input
            type="file"
            multiple
            className="sr-only"
            onChange={(e) => {
              void seal([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <span className="drop__icon">
            <Icon name="lock" size={24} />
          </span>
          <strong>
            {active ? "Add another file" : "Drop your bid files, or browse"}
          </strong>
          <span className="muted small">
            Up to {room} more · {formatBytes(state.maxFileBytes)} each. Your
            browser fingerprints each file with SHA-256, then the server
            encrypts it with AES-256 on arrival. Nobody can open it before the
            official opening.
          </span>
        </label>
      )}

      {active && state.canModify && !pending && (
        <div className="bid-panel__withdraw">
          {confirmWithdraw ? (
            <>
              <span>Withdraw and destroy all files?</span>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={withdraw}
              >
                Withdraw bid
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmWithdraw(false)}
              >
                Keep it
              </button>
            </>
          ) : (
            <button
              type="button"
              className="linkbtn muted small"
              onClick={() => setConfirmWithdraw(true)}
            >
              Withdraw this bid
            </button>
          )}
        </div>
      )}
    </section>
  );
}
