import type { BusinessClassification } from "@cc3-bboard/contracts";
import { useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import { ApiRequestError } from "../lib/api";
import { navigate, type Route } from "../lib/hooks";
import { registerVendor, signIn } from "../lib/session";
import { useToast } from "../lib/toast";

const CLASSIFICATIONS: BusinessClassification[] = [
  "Small Business",
  "MBE",
  "WBE",
  "SDVOSB",
  "Local Vendor",
];

/** Seeded demo accounts (dev only). Their password is SEED_DEMO_PASSWORD in .env. */
const DEMO_ACCOUNTS = [
  {
    label: "Vendor",
    email: "vendor@bluewater.example",
    hint: "Bluewater Civil & Technology Group",
  },
  {
    label: "Buyer",
    email: "buyer@harbor-point.example",
    hint: "City of Harbor Point",
  },
  {
    label: "Admin",
    email: "admin@harbor-point.example",
    hint: "Harbor Point procurement director",
  },
];

/** Only same-app hash paths are allowed as redirect targets. */
const safeNext = (value: string | null) =>
  value && value.startsWith("/") && !value.startsWith("//") ? value : "/";

export function LoginPage({ route }: { route: Route }) {
  const [mode, setMode] = useState<"signin" | "register">(
    route.params.get("mode") === "register" ? "register" : "signin",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [classifications, setClassifications] = useState<
    BusinessClassification[]
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const rawNext = route.params.get("next");
  const next = rawNext === null ? null : safeNext(rawNext);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user =
        mode === "signin"
          ? await signIn(email, password)
          : await registerVendor({
              name,
              email,
              password,
              organizationName,
              classifications,
            });
      toast(
        mode === "signin"
          ? `Welcome back, ${user?.name ?? "there"}.`
          : "Account created. You're signed in.",
      );
      const role = user?.memberships[0]?.role;
      // Return to where sign-in was requested; otherwise go to the role's home.
      const home = role === "VENDOR" ? "/vendor" : role ? "/buyer" : "/";
      navigate(next ?? home);
    } catch (caught) {
      if (caught instanceof ApiRequestError && caught.issues?.length) {
        setError(caught.issues.map((i) => i.message).join(" "));
      } else {
        setError(
          caught instanceof Error ? caught.message : "Something went wrong.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page auth">
      <div className="auth__card panel">
        <div className="auth__mark" aria-hidden="true">
          <Icon name="shield" size={26} />
        </div>
        <h1>{mode === "signin" ? "Sign in" : "Register your business"}</h1>
        <p className="muted">
          {mode === "signin"
            ? "Vendors follow bids and download documents. Buyers publish and manage solicitations."
            : "Free for every vendor. Get matched to bids by commodity code and never miss an addendum."}
        </p>

        <div
          className="segmented auth__switch"
          role="radiogroup"
          aria-label="Account"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === "signin"}
            onClick={() => setMode("signin")}
          >
            Sign in
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "register"}
            onClick={() => setMode("register")}
          >
            Register as vendor
          </button>
        </div>

        <form className="form" onSubmit={(e) => void submit(e)} noValidate>
          {mode === "register" && (
            <>
              <label className="field">
                <span>Your name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </label>
              <label className="field">
                <span>Business name</span>
                <input
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  autoComplete="organization"
                  required
                />
              </label>
            </>
          )}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              minLength={mode === "register" ? 12 : undefined}
              required
            />
            {mode === "register" && (
              <small className="muted">At least 12 characters.</small>
            )}
          </label>
          {mode === "register" && (
            <fieldset className="field">
              <legend>Business classifications (optional)</legend>
              <div className="chips">
                {CLASSIFICATIONS.map((c) => {
                  const on = classifications.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      className="chip"
                      aria-pressed={on}
                      onClick={() =>
                        setClassifications(
                          on
                            ? classifications.filter((x) => x !== c)
                            : [...classifications, c],
                        )
                      }
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {error && (
            <p className="form__error" role="alert">
              <Icon name="alert" size={15} /> {error}
            </p>
          )}

          <button
            type="submit"
            className="btn btn--primary btn--block"
            disabled={busy}
          >
            {busy
              ? "One moment…"
              : mode === "signin"
                ? "Sign in"
                : "Create vendor account"}
          </button>
        </form>

        {import.meta.env.DEV && mode === "signin" && (
          <div className="demo-accounts">
            <p className="side__label">Demo accounts</p>
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                className="demo-account"
                onClick={() => setEmail(a.email)}
              >
                <strong>{a.label}</strong>
                <span className="muted small">{a.hint}</span>
              </button>
            ))}
            <p className="muted small">
              Password is <code>SEED_DEMO_PASSWORD</code> from your{" "}
              <code>.env</code>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
