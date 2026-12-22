import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

/* ---------- Shared clock: one interval drives every countdown on screen ---------- */

const clockListeners = new Set<() => void>();
let clockNow = Date.now();
let clockTimer: ReturnType<typeof setInterval> | undefined;

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (!clockTimer) {
    clockTimer = setInterval(() => {
      clockNow = Date.now();
      clockListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}

export const useNow = () =>
  useSyncExternalStore(subscribeClock, () => clockNow);

/* ---------- Hash router: #/path?query ---------- */

export interface Route {
  path: string;
  params: URLSearchParams;
}

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [path = "/", query = ""] = raw.split("?");
  return { path, params: new URLSearchParams(query) };
}

function subscribeHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

let cachedHash = "";
let cachedRoute: Route = readRoute();
function routeSnapshot(): Route {
  if (window.location.hash !== cachedHash) {
    cachedHash = window.location.hash;
    cachedRoute = readRoute();
  }
  return cachedRoute;
}

export const useRoute = () =>
  useSyncExternalStore(subscribeHash, routeSnapshot);

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

/** Navigate with a View Transition where supported, so pages morph instead of blinking. */
export function navigate(to: string, { replace = false } = {}) {
  const href = `#${to}`;
  const apply = () => {
    if (replace) window.history.replaceState(null, "", href);
    else window.location.hash = to;
    if (replace) window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const doc = document as ViewTransitionDocument;
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  if (!replace && doc.startViewTransition && !reduceMotion)
    doc.startViewTransition(apply);
  else apply();
}

/* ---------- Keyboard shortcuts ---------- */

export function useHotkey(
  match: (event: KeyboardEvent) => boolean,
  handler: () => void,
) {
  const handlerRef = useRef(handler);
  const matchRef = useRef(match);
  useEffect(() => {
    handlerRef.current = handler;
    matchRef.current = match;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (!matchRef.current(event)) return;
      event.preventDefault();
      handlerRef.current();
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

export const isTyping = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null;
  return (
    !!target &&
    (target.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
};

/* ---------- Theme ---------- */

export type Theme = "light" | "dark";
const THEME_KEY = "bidboard:theme";

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }, []);
  return [theme, toggle];
}

/* ---------- Misc ---------- */

export function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Animate a number from 0 to `target` once, respecting reduced motion. */
export function useCountUp(
  target: number | undefined,
  durationMs = 900,
): number {
  const [value, setValue] = useState(0);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (target === undefined || reduced) return;
    let frame = 0;
    const start = performance.now();
    const tick = (time: number) => {
      const t = Math.min(1, (time - start) / durationMs);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, reduced]);
  return reduced ? (target ?? 0) : value;
}

/* ---------- Followed bids (local only until accounts exist) ---------- */

const FOLLOW_KEY = "bidboard:following";
const followListeners = new Set<() => void>();
let followCache = localStorage.getItem(FOLLOW_KEY) ?? "[]";

export function useFollowing(): [Set<string>, (id: string) => boolean] {
  const raw = useSyncExternalStore(
    (listener) => {
      followListeners.add(listener);
      return () => followListeners.delete(listener);
    },
    () => followCache,
  );
  const ids = new Set<string>(JSON.parse(raw) as string[]);
  const toggle = (id: string) => {
    const next = new Set(ids);
    const nowFollowing = !next.has(id);
    if (nowFollowing) next.add(id);
    else next.delete(id);
    followCache = JSON.stringify([...next]);
    localStorage.setItem(FOLLOW_KEY, followCache);
    followListeners.forEach((l) => l());
    return nowFollowing;
  };
  return [ids, toggle];
}
