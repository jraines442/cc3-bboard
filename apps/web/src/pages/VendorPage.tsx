import { useState } from "react";
import { Gate } from "../components/Gate";
import { Icon } from "../components/Icon";
import {
  DeadlinePill,
  EmptyState,
  SolicitationCard,
  StatusBadge,
} from "../components/ui";
import { api, useApi } from "../lib/api";
import { longDateTime } from "../lib/format";
import { navigate } from "../lib/hooks";
import { useToast } from "../lib/toast";

interface Receipt {
  file: string;
  sizeKb: number;
  sha256: string;
  at: string;
}

async function fingerprint(file: File): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function VendorPage() {
  return (
    <Gate
      roles={["VENDOR"]}
      title="Vendor portal"
      description="Sign in with a vendor account to see bids matched to your commodity codes and track your sealed bids."
    >
      <VendorPortal />
    </Gate>
  );
}

function VendorPortal() {
  const portal = useApi((signal) => api.vendorPortal(signal), "vendor");

  if (portal.status === "error")
    return <EmptyState title="Vendor portal unavailable" />;
  if (!portal.data) return <div className="page" aria-busy="true" />;
  const { vendor, matches, bids } = portal.data;

  return (
    <div className="page">
      <header className="page__head vendor-head">
        <div className="avatar" aria-hidden="true">
          {vendor.name
            .split(" ")
            .slice(0, 2)
            .map((w) => w[0])
            .join("")}
        </div>
        <div>
          <p className="eyebrow">Vendor portal</p>
          <h1>{vendor.name}</h1>
          <div className="card__codes">
            {vendor.classifications.map((c) => (
              <span className="tag tag--accent" key={c}>
                {c}
              </span>
            ))}
            {vendor.commodityCodes.map((c) => (
              <span className="code" key={c.code}>
                {c.scheme} {c.code}
              </span>
            ))}
          </div>
        </div>
      </header>

      <div className="split split--vendor">
        <section aria-labelledby="matches-heading">
          <div className="panel__head">
            <h2 id="matches-heading">
              <Icon name="spark" size={18} /> Matched to your commodity codes
            </h2>
            <span className="count">{matches.length}</span>
          </div>
          <div className="grid grid--single">
            {matches.map((m, i) => (
              <SolicitationCard item={m} index={i} key={m.id} />
            ))}
          </div>
        </section>

        <aside className="vendor-side">
          <SealedDrop />
          <section className="panel">
            <h2>Your sealed bids</h2>
            <ul className="bids">
              {bids.map((b) => (
                <li key={b.receipt}>
                  <button
                    type="button"
                    className="linkbtn"
                    onClick={() => navigate(`/s/${b.solicitationId}`)}
                  >
                    {b.solicitation.title}
                  </button>
                  <div className="bids__row">
                    {b.solicitation.status === "OPEN" ? (
                      <DeadlinePill
                        deadline={b.solicitation.submissionDeadline}
                      />
                    ) : (
                      <StatusBadge status={b.solicitation.status} />
                    )}
                    <code className="receipt">{b.receipt}</code>
                  </div>
                  <p className="muted small">
                    <Icon name="lock" size={12} /> Sealed{" "}
                    {longDateTime(b.submittedAt)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function SealedDrop() {
  const toast = useToast();
  const [dragging, setDragging] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  async function seal(file: File | undefined) {
    if (!file) return;
    setSealing(true);
    const [sha256] = await Promise.all([
      fingerprint(file),
      new Promise((r) => setTimeout(r, 900)),
    ]);
    setReceipt({
      file: file.name,
      sizeKb: Math.ceil(file.size / 1024),
      sha256,
      at: new Date().toISOString(),
    });
    setSealing(false);
    toast("Bid sealed. Your receipt fingerprint is saved.");
  }

  return (
    <section className="panel">
      <h2>Seal a bid</h2>
      <label
        className={`drop ${dragging ? "is-dragging" : ""} ${sealing ? "is-sealing" : ""}`}
        onDragOver={(e) => (e.preventDefault(), setDragging(true))}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void seal(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          className="sr-only"
          onChange={(e) => void seal(e.target.files?.[0])}
        />
        <span className="drop__icon">
          <Icon name={sealing ? "shield" : "lock"} size={26} />
        </span>
        <strong>{sealing ? "Sealing…" : "Drop your proposal PDF"}</strong>
        <span className="muted small">
          Fingerprinted in your browser with SHA-256. Demo only: nothing is
          uploaded.
        </span>
      </label>
      {receipt && (
        <div className="sealed-receipt" role="status">
          <Icon name="shield" size={18} />
          <div>
            <strong>{receipt.file}</strong> · {receipt.sizeKb} KB
            <code className="hash">{receipt.sha256}</code>
            <span className="muted small">
              Sealed {longDateTime(receipt.at)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
