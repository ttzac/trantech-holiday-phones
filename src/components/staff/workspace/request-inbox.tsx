"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { Inbox, RefreshCw, Search, SearchX, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { isRequestView, type RequestViewId } from "@/lib/staff/views";
import { deriveStatus } from "@/lib/staff/workflow";
import { cx } from "@/utils/cx";
import { RequestFilters } from "./request-filters";
import { RequestListItem, TABLE_COLUMNS, type InboxRow } from "./request-list-item";
import { REQUEST_CHANGED_EVENT, type RequestChange } from "./shared";

type Page = { page: number; hasMore: boolean; counts: Record<string, number>; rows: InboxRow[] };
type State = { rows: InboxRow[]; page: number; hasMore: boolean; counts: Record<string, number>; phase: "loading" | "ready" | "error"; more: boolean; refreshing: boolean };

const ROW_HEIGHT = 84;
const TABLE_ROW_HEIGHT = 52;
/** Container width at which the inbox switches from stacked rows to table columns. */
const TABLE_MIN_WIDTH = 820;
/** Loaded pages are kept per filter so going back to a view is instant, then revalidated. Cleared on reload. */
const cache = new Map<string, Omit<State, "phase" | "more" | "refreshing">>();
const EMPTY: State = { rows: [], page: 0, hasMore: false, counts: {}, phase: "loading", more: false, refreshing: false };

async function fetchPage(view: string, q: string, campaign: string | undefined, page: number, signal: AbortSignal): Promise<Page> {
  const params = new URLSearchParams({ view, page: String(page) });
  if (q) params.set("q", q);
  if (campaign) params.set("campaign", campaign);
  const res = await fetch(`/api/staff/requests?${params}`, { signal, credentials: "same-origin", cache: "no-store" });
  if (res.status === 401) {
    window.location.href = "/staff/sign-in";
    throw new Error("signed out");
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function RequestInbox({ selectedId, className }: { selectedId: string | null; className?: string }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const viewParam = search.get("view");
  const view: RequestViewId = isRequestView(viewParam) ? viewParam : "all";
  const q = search.get("q") ?? "";
  const campaign = /^[0-9a-f-]{36}$/.test(search.get("campaign") ?? "") ? (search.get("campaign") ?? undefined) : undefined;
  const key = `${view}|${campaign ?? ""}|${q.trim().toLowerCase()}`;

  const [state, setState] = useState<State>(EMPTY);
  const [draft, setDraft] = useState(q);
  const [active, setActive] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [tableMode, setTableMode] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const keyRef = useRef(key);
  keyRef.current = key;
  const stateRef = useRef(state);
  stateRef.current = state;

  /* ── URL state: replaceState keeps the layout (and this list) mounted; no server round trip ── */
  const setParams = useCallback(
    (patch: Record<string, string | undefined>) => {
      const params = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === "" || (k === "view" && v === "all")) params.delete(k);
        else params.set(k, v);
      }
      const s = params.toString();
      window.history.replaceState(null, "", `${pathname}${s ? `?${s}` : ""}`);
    },
    [pathname],
  );

  // Debounce the search box into the URL.
  useEffect(() => {
    if (draft.trim() === q.trim()) return;
    const t = window.setTimeout(() => setParams({ q: draft.trim() || undefined }), 250);
    return () => window.clearTimeout(t);
  }, [draft, q, setParams]);
  // Back/forward or a deep link changed `q`.
  useEffect(() => setDraft(q), [q]);

  /* ── Data ── */
  const load = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      abortRef.current?.abort(); // a newer query makes any older response irrelevant
      const ctl = new AbortController();
      abortRef.current = ctl;
      const forKey = keyRef.current;
      const cached = cache.get(forKey);
      if (!opts.silent) setState(cached ? { ...cached, phase: "ready", more: false, refreshing: true } : { ...EMPTY, phase: "loading" });
      try {
        const p = await fetchPage(view, q.trim(), campaign, 1, ctl.signal);
        if (ctl.signal.aborted) return;
        setState((prev) => {
          // Silent refreshes replace the first page and keep anything loaded beyond it.
          const keep = opts.silent ? prev.rows.slice(p.rows.length).filter((r) => !p.rows.some((n) => n.id === r.id)) : [];
          const rows = [...p.rows, ...keep];
          const next = { rows, page: Math.max(p.page, opts.silent ? prev.page : 1), hasMore: opts.silent && prev.page > 1 ? prev.hasMore : p.hasMore, counts: p.counts };
          cache.set(forKey, next);
          return { ...next, phase: "ready", more: false, refreshing: false };
        });
      } catch (e) {
        if (ctl.signal.aborted) return;
        setState((prev) => (prev.rows.length && opts.silent ? { ...prev, refreshing: false } : { ...EMPTY, phase: "error" }));
        void e;
      }
    },
    [view, q, campaign],
  );

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  const loadMore = useCallback(async () => {
    const s = stateRef.current;
    if (!s.hasMore || s.more || s.phase !== "ready") return;
    const forKey = keyRef.current;
    const ctl = new AbortController();
    abortRef.current = ctl;
    setState((p) => ({ ...p, more: true }));
    try {
      const p = await fetchPage(view, q.trim(), campaign, s.page + 1, ctl.signal);
      if (ctl.signal.aborted || forKey !== keyRef.current) return;
      setState((prev) => {
        const seen = new Set(prev.rows.map((r) => r.id));
        const next = { rows: [...prev.rows, ...p.rows.filter((r) => !seen.has(r.id))], page: p.page, hasMore: p.hasMore, counts: prev.counts };
        cache.set(forKey, next);
        return { ...next, phase: "ready", more: false, refreshing: false };
      });
    } catch {
      if (!ctl.signal.aborted) setState((prev) => ({ ...prev, more: false }));
    }
  }, [view, q, campaign]);

  // A request changed in the detail pane: patch its row now, then revalidate quietly.
  useEffect(() => {
    const onChange = (e: Event) => {
      const c = (e as CustomEvent<RequestChange>).detail;
      setState((prev) => {
        const rows = prev.rows.map((r) =>
          r.id === c.id ? { ...r, implementationStatus: c.implementationStatus, responseStatus: c.responseStatus, assignedName: c.assignedName, status: deriveStatus(c.implementationStatus, c.responseStatus) } : r,
        );
        cache.set(keyRef.current, { rows, page: prev.page, hasMore: prev.hasMore, counts: prev.counts });
        return { ...prev, rows };
      });
      void load({ silent: true });
    };
    const onFocus = () => void load({ silent: true });
    window.addEventListener(REQUEST_CHANGED_EVENT, onChange);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener(REQUEST_CHANGED_EVENT, onChange);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  /* ── Links keep the filters so back, refresh and sharing land in the same place ── */
  const suffix = useMemo(() => {
    const p = new URLSearchParams();
    if (view !== "all") p.set("view", view);
    if (campaign) p.set("campaign", campaign);
    if (q.trim()) p.set("q", q.trim());
    const s = p.toString();
    return s ? `?${s}` : "";
  }, [view, campaign, q]);

  /* ── Virtual list + roving keyboard focus ── */
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setTableMode((e?.contentRect.width ?? 0) >= TABLE_MIN_WIDTH));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { rows } = state;
  // TanStack Virtual returns unmemoizable functions; the compiler skips this component, which is fine.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => (tableMode ? TABLE_ROW_HEIGHT : ROW_HEIGHT), overscan: 8 });
  useEffect(() => virtual.measure(), [tableMode, virtual]);
  const items = virtual.getVirtualItems();
  const lastIndex = items.length ? items[items.length - 1]!.index : -1;
  useEffect(() => {
    if (lastIndex >= rows.length - 10) void loadMore();
  }, [lastIndex, rows.length, loadMore]);

  // Bring the selected request into view once it's in the list (deep link / refresh).
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId || scrolledFor.current === `${key}:${selectedId}`) return;
    const i = rows.findIndex((r) => r.id === selectedId);
    if (i < 0) return;
    scrolledFor.current = `${key}:${selectedId}`;
    setActive(i);
    virtual.scrollToIndex(i, { align: "center" });
  }, [rows, selectedId, key, virtual]);

  const focusIndex = useCallback(
    (i: number) => {
      const n = Math.max(0, Math.min(rows.length - 1, i));
      setActive(n);
      virtual.scrollToIndex(n);
      requestAnimationFrame(() => requestAnimationFrame(() => scrollRef.current?.querySelector<HTMLElement>(`[data-index="${n}"]`)?.focus()));
    },
    [rows.length, virtual],
  );

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!rows.length) return;
    const cur = Number((document.activeElement as HTMLElement | null)?.dataset.index ?? active);
    const keys: Record<string, number> = { ArrowDown: cur + 1, ArrowUp: cur - 1, Home: 0, End: rows.length - 1, PageDown: cur + 8, PageUp: cur - 8 };
    if (e.key in keys) {
      e.preventDefault();
      focusIndex(keys[e.key]!);
    }
  }

  const firstVisible = items[0]?.index ?? 0;
  const tabbable = active >= firstVisible && active <= lastIndex ? active : firstVisible;
  const awaiting = state.counts.review ?? 0;

  return (
    <section ref={sectionRef} aria-label="Request inbox" className={cx("flex min-h-0 flex-col border-line bg-surface lg:border-r", className)}>
      <div className="flex flex-col gap-3 px-4 pb-3 pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-xl font-semibold text-fg">Requests</h1>
          <p className="tabular text-sm text-fg-secondary" aria-live="polite">
            {state.phase === "loading" && !state.counts.review ? " " : awaiting === 0 ? "Nothing to review" : `${awaiting} need review`}
          </p>
        </div>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
          <input
            type="search"
            aria-label="Search requests"
            placeholder="Business, reference or Maxo ID"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && rows.length) {
                e.preventDefault();
                focusIndex(selectedId ? Math.max(0, rows.findIndex((r) => r.id === selectedId)) : 0);
              }
            }}
            maxLength={100}
            className="h-9 w-full rounded-sm border border-line-strong bg-surface pl-9 pr-8 text-base text-fg outline-none transition-shadow duration-100 placeholder:text-fg-muted focus:border-accent focus:shadow-focus [&::-webkit-search-cancel-button]:hidden"
          />
          {draft && (
            <button type="button" aria-label="Clear search" onClick={() => { setDraft(""); setParams({ q: undefined }); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xs p-1 text-fg-muted outline-none hover:text-fg focus-visible:shadow-focus">
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </div>
        {!selectedId && <p className="hidden text-sm text-fg-muted lg:block">Select a request to review it, set it up in Maxo, or follow its history.</p>}
        <RequestFilters view={view} counts={state.counts} onView={(v) => setParams({ view: v })} campaignId={campaign} onClearCampaign={() => setParams({ campaign: undefined })} />
      </div>

      <div className="relative min-h-0 flex-1 border-t border-line-subtle">
        {state.phase === "loading" && <ListSkeleton />}
        {state.phase === "error" && (
          <EmptyState
            icon={<RefreshCw />}
            title="Couldn't load requests"
            description="Check your connection and try again. Nothing has been changed."
            actions={<Button size="sm" onPress={() => void load()}>Try again</Button>}
            className="py-16"
          />
        )}
        {state.phase === "ready" && rows.length === 0 && (
          <EmptyState
            icon={q ? <SearchX /> : <Inbox />}
            title={q ? "No requests match that search" : view === "review" ? "Nothing waiting for review" : "Nothing here right now"}
            description={q ? "Try a business name or a TT- reference." : view === "review" ? "New submissions appear here for review." : "Requests appear once clients open their invitation."}
            className="py-16"
          />
        )}
        {state.phase === "ready" && rows.length > 0 && (
          <div className="flex h-full min-h-0 flex-col">
          {tableMode && (
            <div aria-hidden className={cx("grid gap-x-4 border-b border-line bg-subtle px-4 py-2 text-label text-fg-muted", TABLE_COLUMNS)}>
              <span>Customer</span><span>Holiday / arrangement</span><span>Closure dates</span><span>Required by</span><span>Status</span><span>Technician</span>
            </div>
          )}
          <div
            ref={scrollRef}
            onKeyDown={onKeyDown}
            className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain transition-opacity duration-150", state.refreshing && "opacity-70")}
            aria-busy={state.refreshing}
          >
            <ul role="list" aria-label={`${rows.length}${state.hasMore ? "+" : ""} requests`} className="relative" style={{ height: virtual.getTotalSize() }}>
              {items.map((v) => {
                const row = rows[v.index]!;
                return (
                  <RequestListItem
                    key={row.id}
                    row={row}
                    href={`/app/requests/${row.id}${suffix}`}
                    selected={row.id === selectedId}
                    tabbable={v.index === tabbable}
                    index={v.index}
                    layout={tableMode ? "table" : "stack"}
                    compact={Boolean(selectedId)}
                    style={{ height: v.size, transform: `translateY(${v.start}px)` }}
                  />
                );
              })}
            </ul>
            {state.more && <p className="py-3 text-center text-sm text-fg-muted">Loading more…</p>}
          </div>
          </div>
        )}
        {state.phase === "ready" && state.refreshing && <span className="sr-only">Updating list</span>}
      </div>
    </section>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="Loading requests" className="flex flex-col">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex h-[84px] flex-col justify-center gap-2 border-b border-line-subtle px-4">
          <div className="flex justify-between gap-6">
            <span className="h-3.5 animate-pulse rounded-xs bg-muted" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
            <span className="h-3 w-10 animate-pulse rounded-xs bg-muted" />
          </div>
          <span className="h-3 w-3/5 animate-pulse rounded-xs bg-muted" />
          <span className="h-3 w-1/4 animate-pulse rounded-xs bg-muted" />
        </div>
      ))}
    </div>
  );
}
