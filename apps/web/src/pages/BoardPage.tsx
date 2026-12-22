import type {
  Facet,
  SolicitationQuery,
  SolicitationStatus,
  SolicitationType,
  SortKey,
} from "@cc3-bboard/contracts";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { CardSkeleton, EmptyState, SolicitationCard } from "../components/ui";
import { api, useApi } from "../lib/api";
import { money, statusLabel, timeAgo } from "../lib/format";
import {
  isTyping,
  navigate,
  useCountUp,
  useDebounced,
  useHotkey,
  useNow,
  type Route,
} from "../lib/hooks";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "deadline", label: "Closing soon" },
  { value: "newest", label: "Newest" },
  { value: "budget", label: "Largest" },
];

function readQuery(params: URLSearchParams): SolicitationQuery {
  return {
    q: params.get("q") ?? undefined,
    status: (params.get("status") as SolicitationQuery["status"]) ?? "ACTIVE",
    type: (params.get("type") as SolicitationType | null) ?? undefined,
    department: params.get("department") ?? undefined,
    sort: (params.get("sort") as SortKey | null) ?? "deadline",
  };
}

function writeQuery(query: SolicitationQuery) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status && query.status !== "ACTIVE")
    params.set("status", query.status);
  if (query.type) params.set("type", query.type);
  if (query.department) params.set("department", query.department);
  if (query.sort && query.sort !== "deadline") params.set("sort", query.sort);
  const text = params.toString();
  navigate(text ? `/?${text}` : "/", { replace: true });
}

export function BoardPage({ route }: { route: Route }) {
  const query = readQuery(route.params);
  const [text, setText] = useState(query.q ?? "");
  const debouncedText = useDebounced(text, 140);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if ((query.q ?? "") !== debouncedText)
      writeQuery({ ...query, q: debouncedText || undefined });
    // Only the debounced text should trigger this write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedText]);

  useHotkey(
    (e) => e.key === "/" && !isTyping(e),
    () => searchRef.current?.focus(),
  );

  const list = useApi(
    (signal) => api.solicitations(query, signal),
    JSON.stringify(query),
  );
  const update = (patch: Partial<SolicitationQuery>) =>
    writeQuery({ ...query, ...patch });
  const filtersActive = !!(
    query.q ||
    query.type ||
    query.department ||
    query.status !== "ACTIVE"
  );

  return (
    <>
      <Hero />
      <section className="board" aria-labelledby="board-heading">
        <div className="board__head">
          <h2 id="board-heading">Opportunities</h2>
          <p className="muted" aria-live="polite">
            {list.data
              ? `${list.data.total} ${list.data.total === 1 ? "result" : "results"}`
              : "Loading…"}
          </p>
        </div>

        <div className="toolbar">
          <label className="search">
            <Icon name="search" />
            <span className="sr-only">Search solicitations</span>
            <input
              ref={searchRef}
              type="search"
              placeholder="Search by title, agency, number or commodity code…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Escape" && (setText(""), e.currentTarget.blur())
              }
            />
            <kbd>/</kbd>
          </label>
          <div className="segmented" role="radiogroup" aria-label="Sort">
            {SORTS.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={query.sort === s.value}
                onClick={() => update({ sort: s.value })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="facets">
          <ChipRow
            label="Status"
            options={[
              { value: "ACTIVE", label: "Open now" },
              ...(list.data?.facets.status ?? [])
                .filter((f) => f.value !== "OPEN")
                .map((f) => ({
                  value: f.value,
                  label: statusLabel[f.value as SolicitationStatus],
                  count: f.count,
                })),
            ]}
            selected={query.status ?? "ACTIVE"}
            onSelect={(value) =>
              update({
                status: (value ?? "ACTIVE") as SolicitationQuery["status"],
              })
            }
            allowClear={false}
          />
          <ChipRow
            label="Type"
            options={toOptions(list.data?.facets.type)}
            selected={query.type}
            onSelect={(value) =>
              update({ type: value as SolicitationType | undefined })
            }
          />
          <ChipRow
            label="Department"
            options={toOptions(list.data?.facets.department)}
            selected={query.department}
            onSelect={(value) => update({ department: value })}
          />
          {filtersActive && (
            <button
              type="button"
              className="linkbtn"
              onClick={() => (setText(""), writeQuery({ sort: query.sort }))}
            >
              Reset filters
            </button>
          )}
        </div>

        {list.status === "error" && !list.data ? (
          <EmptyState title="The bid board is unreachable">
            <p className="muted">
              Start the API with <code>npm run dev</code> and refresh.
            </p>
          </EmptyState>
        ) : !list.data ? (
          <div className="grid">
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : list.data.items.length === 0 ? (
          <EmptyState title="No solicitations match">
            <p className="muted">
              Try a broader search, or follow a commodity code to hear about new
              bids first.
            </p>
          </EmptyState>
        ) : (
          <div
            className={`grid ${list.status === "loading" ? "is-refreshing" : ""}`}
          >
            {list.data.items.map((item, index) => (
              <SolicitationCard key={item.id} item={item} index={index} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

const toOptions = (facets: Facet[] | undefined) =>
  (facets ?? []).map((f) => ({
    value: f.value,
    label: f.value,
    count: f.count,
  }));

function ChipRow({
  label,
  options,
  selected,
  onSelect,
  allowClear = true,
}: {
  label: string;
  options: { value: string; label: string; count?: number }[];
  selected: string | undefined;
  onSelect: (value: string | undefined) => void;
  allowClear?: boolean;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      <span className="chips__label">{label}</span>
      {options.map((o) => {
        const on = selected === o.value;
        return (
          <button
            key={o.value}
            type="button"
            className="chip"
            aria-pressed={on}
            onClick={() => onSelect(on && allowClear ? undefined : o.value)}
          >
            {o.label}
            {o.count !== undefined && (
              <span className="chip__count">{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Hero() {
  const stats = useApi((signal) => api.stats(signal), "stats");
  const activity = useApi((signal) => api.activity(signal), "activity");
  const feed = activity.data;
  const now = useNow();
  const openValue = useCountUp(stats.data?.openValue);
  const openCount = useCountUp(stats.data?.openCount);
  const vendors = useCountUp(stats.data?.registeredVendors);
  const awarded = useCountUp(stats.data?.awardedYtdValue);

  return (
    <section className="hero" aria-labelledby="hero-heading">
      <div className="hero__glow" aria-hidden="true" />
      <p className="eyebrow">
        <span className="live-dot" aria-hidden="true" /> Live public bid board
      </p>
      <h1 id="hero-heading">
        Every public dollar,
        <br />
        <span className="gradient-text">out in the open.</span>
      </h1>
      <p className="hero__lede">
        Find, follow and bid on city, county, transit and school district
        contracts, with sealed bids that stay locked until the official opening.
      </p>

      <dl className="stats">
        <div>
          <dt>Open opportunities</dt>
          <dd className="tabular">{Math.round(openCount)}</dd>
        </div>
        <div>
          <dt>Open contract value</dt>
          <dd className="tabular">{money(openValue)}</dd>
        </div>
        <div>
          <dt>Awarded this year</dt>
          <dd className="tabular">{money(awarded)}</dd>
        </div>
        <div>
          <dt>Registered vendors</dt>
          <dd className="tabular">{Math.round(vendors).toLocaleString()}</dd>
        </div>
      </dl>
      {stats.data && stats.data.closingThisWeek > 0 && (
        <p className="hero__callout">
          <Icon name="alert" size={15} /> {stats.data.closingThisWeek} bids
          close within 7 days
        </p>
      )}

      {feed && (
        <div className="ticker" aria-label="Recent activity">
          <div className="ticker__track">
            {[...feed, ...feed].map((a, i) => (
              <button
                type="button"
                key={`${a.id}-${i}`}
                className="ticker__item"
                aria-hidden={i >= feed.length}
                tabIndex={i >= feed.length ? -1 : 0}
                onClick={() => navigate(`/s/${a.solicitationId}`)}
              >
                <span className={`ticker__kind ticker__kind--${a.kind}`}>
                  {a.kind}
                </span>
                {a.message}
                <span className="muted">{timeAgo(a.at, now)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
