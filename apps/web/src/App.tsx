import { useCallback, useEffect, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Icon, type IconName } from "./components/Icon";
import { ToastProvider } from "./components/ui";
import { navigate, useHotkey, useRoute, useTheme } from "./lib/hooks";
import { signOut, useSession } from "./lib/session";
import { useToast } from "./lib/toast";
import { BidOpeningPage } from "./pages/BidOpeningPage";
import { BoardPage } from "./pages/BoardPage";
import { BuyerPage } from "./pages/BuyerPage";
import { LoginPage } from "./pages/LoginPage";
import { SolicitationPage } from "./pages/SolicitationPage";
import { VendorPage } from "./pages/VendorPage";

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: "/", label: "Bid board", icon: "layout" },
  { to: "/buyer", label: "Buyer", icon: "building" },
  { to: "/vendor", label: "Vendor", icon: "briefcase" },
];

export function App() {
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useHotkey(
    (e) => (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k",
    () => setPaletteOpen((o) => !o),
  );

  useEffect(() => {
    if (route.path.startsWith("/s/") || route.path.startsWith("/buyer/s/"))
      window.scrollTo({ top: 0 });
  }, [route.path]);

  const solicitationId = route.path.startsWith("/s/")
    ? decodeURIComponent(route.path.slice(3))
    : null;
  const openingId = route.path.startsWith("/buyer/s/")
    ? decodeURIComponent(route.path.slice("/buyer/s/".length))
    : null;
  const section = solicitationId ? "/" : openingId ? "/buyer" : route.path;

  return (
    <ToastProvider>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="topbar">
        <a
          className="brand"
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            navigate("/");
          }}
        >
          <span className="brand__mark" aria-hidden="true">
            <Icon name="shield" size={18} />
          </span>
          <span>
            Public <strong>Bid Board</strong>
          </span>
        </a>
        <nav aria-label="Primary">
          {NAV.map((n) => (
            <a
              key={n.to}
              href={`#${n.to}`}
              aria-current={section === n.to ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(n.to);
              }}
            >
              <Icon name={n.icon} size={16} />
              <span>{n.label}</span>
            </a>
          ))}
        </nav>
        <div className="topbar__actions">
          <button
            type="button"
            className="kbd-btn"
            onClick={() => setPaletteOpen(true)}
          >
            <Icon name="search" size={15} />
            <span>Jump to…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            type="button"
            className="iconbtn"
            onClick={toggleTheme}
            aria-label={
              theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
            }
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
          <AccountMenu />
        </div>
      </header>

      <main id="content">
        {solicitationId ? (
          <SolicitationPage id={solicitationId} />
        ) : openingId ? (
          <BidOpeningPage id={openingId} />
        ) : route.path === "/buyer" ? (
          <BuyerPage />
        ) : route.path === "/login" ? (
          <LoginPage route={route} />
        ) : route.path === "/vendor" ? (
          <VendorPage />
        ) : (
          <BoardPage route={route} />
        )}
      </main>

      <footer className="sitefoot">
        <p>
          Open-source, self-hosted eProcurement for cities, counties, transit
          and schools. Demo data is fictional.
        </p>
      </footer>

      {paletteOpen && (
        <CommandPalette onClose={closePalette} onToggleTheme={toggleTheme} />
      )}
    </ToastProvider>
  );
}

function AccountMenu() {
  const { status, user } = useSession();
  const toast = useToast();
  if (status === "loading") return null;
  if (!user) {
    return (
      <a
        className="btn btn--primary btn--sm"
        href="#/login"
        onClick={(e) => {
          e.preventDefault();
          navigate("/login");
        }}
      >
        Sign in
      </a>
    );
  }
  const membership = user.memberships[0];
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className="account">
      <span className="account__avatar" aria-hidden="true">
        {initials}
      </span>
      <span className="account__text">
        <strong>{user.name}</strong>
        <span className="muted small">{membership?.organizationName}</span>
      </span>
      <button
        type="button"
        className="iconbtn"
        aria-label="Sign out"
        title="Sign out"
        onClick={() => {
          void signOut().then(() => {
            toast("Signed out.");
            navigate("/");
          });
        }}
      >
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
