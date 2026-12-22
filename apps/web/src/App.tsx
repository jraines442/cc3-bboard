import { useCallback, useEffect, useState } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Icon, type IconName } from "./components/Icon";
import { ToastProvider } from "./components/ui";
import { navigate, useHotkey, useRoute, useTheme } from "./lib/hooks";
import { BoardPage } from "./pages/BoardPage";
import { BuyerPage } from "./pages/BuyerPage";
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
    if (route.path.startsWith("/s/")) window.scrollTo({ top: 0 });
  }, [route.path]);

  const solicitationId = route.path.startsWith("/s/")
    ? decodeURIComponent(route.path.slice(3))
    : null;
  const section = solicitationId ? "/" : route.path;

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
        </div>
      </header>

      <main id="content">
        {solicitationId ? (
          <SolicitationPage id={solicitationId} />
        ) : route.path === "/buyer" ? (
          <BuyerPage />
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
