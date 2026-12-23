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
          <HowSealingWorks />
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

function HowSealingWorks() {
  return (
    <section className="panel">
      <h2>
        <Icon name="shield" size={18} /> How sealing works
      </h2>
      <ol className="steps">
        <li>
          Open any solicitation and drop your bid files in{" "}
          <strong>Your sealed bid</strong>.
        </li>
        <li>
          Your browser fingerprints each file with SHA-256. That hash is your
          receipt.
        </li>
        <li>
          The server encrypts every file with its own AES-256 key the moment it
          arrives. Nobody, the buyer included, can read it early.
        </li>
        <li>
          Change or withdraw your bid until the deadline. After it, files stay
          locked until the official, audited bid opening.
        </li>
      </ol>
    </section>
  );
}
