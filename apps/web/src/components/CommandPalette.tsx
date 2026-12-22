import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { api, useApi } from "../lib/api";
import { countdown } from "../lib/format";
import { navigate, useNow } from "../lib/hooks";
import { Icon, type IconName } from "./Icon";

interface Command {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  group: string;
  run: () => void;
}

export function CommandPalette({
  onClose,
  onToggleTheme,
}: {
  onClose: () => void;
  onToggleTheme: () => void;
}) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const all = useApi((signal) => api.solicitations({}, signal), "palette");
  const now = useNow();
  // Hints only need minute precision; keying the memo on it avoids per-second rebuilds.
  const minute = Math.floor(now / 60_000) * 60_000;

  useEffect(() => inputRef.current?.focus(), []);

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => (navigate(to), onClose());
    const base: Command[] = [
      {
        id: "board",
        label: "Go to bid board",
        hint: "Page",
        icon: "layout",
        group: "Navigate",
        run: go("/"),
      },
      {
        id: "buyer",
        label: "Go to buyer dashboard",
        hint: "Page",
        icon: "building",
        group: "Navigate",
        run: go("/buyer"),
      },
      {
        id: "vendor",
        label: "Go to vendor portal",
        hint: "Page",
        icon: "briefcase",
        group: "Navigate",
        run: go("/vendor"),
      },
      {
        id: "closing",
        label: "Show bids closing soonest",
        hint: "Filter",
        icon: "clock",
        group: "Navigate",
        run: go("/"),
      },
      {
        id: "awarded",
        label: "Show awarded contracts",
        hint: "Filter",
        icon: "award",
        group: "Navigate",
        run: go("/?status=AWARDED"),
      },
      {
        id: "theme",
        label: "Toggle dark mode",
        hint: "Theme",
        icon: "moon",
        group: "Preferences",
        run: () => (onToggleTheme(), onClose()),
      },
    ];
    const sols: Command[] = (all.data?.items ?? []).map((s) => ({
      id: s.id,
      label: s.title,
      hint:
        s.status === "OPEN"
          ? countdown(s.submissionDeadline, minute).label
          : s.number,
      icon: s.status === "OPEN" ? "pulse" : "file",
      group: "Solicitations",
      run: go(`/s/${s.id}`),
    }));
    const q = text.trim().toLowerCase();
    const pool = [...base, ...sols];
    return q
      ? pool.filter((c) => `${c.label} ${c.hint}`.toLowerCase().includes(q))
      : pool;
  }, [all.data, text, minute, onClose, onToggleTheme]);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, commands.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") commands[active]?.run();
    else if (e.key === "Escape") onClose();
  };

  let lastGroup = "";
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="palette__input">
          <Icon name="search" />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Jump to a bid, page or action…"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={
              commands[active] ? `cmd-${commands[active].id}` : undefined
            }
          />
          <kbd>esc</kbd>
        </div>
        <ul
          className="palette__list"
          id="palette-list"
          role="listbox"
          ref={listRef}
        >
          {commands.length === 0 && (
            <li className="palette__empty">No matches for “{text}”</li>
          )}
          {commands.map((c, i) => {
            const header = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <li key={c.id} role="presentation">
                {header && <p className="palette__group">{header}</p>}
                <div
                  id={`cmd-${c.id}`}
                  role="option"
                  aria-selected={i === active}
                  className="palette__item"
                  onMouseMove={() => setActive(i)}
                  onClick={c.run}
                >
                  <Icon name={c.icon} size={16} />
                  <span className="palette__label">{c.label}</span>
                  <span className="palette__hint">{c.hint}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <footer className="palette__foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> open
          </span>
        </footer>
      </div>
    </div>
  );
}
