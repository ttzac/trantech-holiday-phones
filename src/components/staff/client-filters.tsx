"use client";

import { MapPin, Search, Users, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Select } from "@/components/ui/select";

type Props = {
  q: string;
  state: string;
  group: string;
  archived: boolean;
  states: readonly string[];
  groups: { id: string; name: string; members: number }[];
};

/**
 * Search and filters for the clients list. It is a plain GET form (q, state, group, archived), so
 * pressing Enter works without JavaScript. With JavaScript it also applies as you type (debounced)
 * and when a select changes, replacing the URL so the server page re-renders in place.
 */
export function ClientFilters({ q, state, group, archived, states, groups }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState(q);
  const wrapRef = useRef<HTMLDivElement>(null);

  const apply = useCallback(
    (next: { q: string; state: string; group: string }) => {
      const p = new URLSearchParams();
      if (next.q.trim()) p.set("q", next.q.trim());
      if (next.state) p.set("state", next.state);
      if (next.group) p.set("group", next.group);
      if (archived) p.set("archived", "1");
      const s = p.toString();
      startTransition(() => router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false }));
    },
    [archived, pathname, router],
  );

  // Back/forward, a chip link or "Clear filters" changed the URL: adopt it (state adjusted during render).
  const [seenQ, setSeenQ] = useState(q);
  if (seenQ !== q) {
    setSeenQ(q);
    setDraft(q);
  }

  // Debounce typing into the URL.
  useEffect(() => {
    if (draft.trim() === q.trim()) return;
    const t = window.setTimeout(() => apply({ q: draft, state, group }), 300);
    return () => window.clearTimeout(t);
  }, [draft, q, state, group, apply]);

  // "/" focuses the search box, unless the user is already typing somewhere.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      e.preventDefault();
      wrapRef.current?.querySelector("input")?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    apply({ q: draft, state, group });
  }

  return (
    <form action="/app/clients" role="search" aria-label="Search clients" onSubmit={onSubmit} aria-busy={pending} className="flex flex-col gap-item sm:flex-row sm:items-center">
      <div ref={wrapRef} className="min-w-0 flex-1">
        <Input
          name="q"
          type="search"
          aria-label="Search clients"
          value={draft}
          onChange={setDraft}
          maxLength={100}
          placeholder="Search by business, contact, email or Maxo ID"
          icon={<Search aria-hidden />}
          inputClassName="[&::-webkit-search-cancel-button]:hidden"
          trailing={
            draft ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setDraft("");
                  apply({ q: "", state, group });
                  wrapRef.current?.querySelector("input")?.focus();
                }}
                className="-mr-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-xs text-fg-muted outline-none transition-colors hover:text-fg focus-visible:shadow-focus"
              >
                <X aria-hidden className="size-4" />
              </button>
            ) : (
              <span aria-hidden className="hidden sm:inline-flex"><Kbd>/</Kbd></span>
            )
          }
        />
      </div>
      <Select
        name="state"
        aria-label="State"
        icon={<MapPin aria-hidden />}
        className="sm:w-40"
        value={state}
        onChange={(v) => apply({ q: draft, state: v, group })}
        options={[{ value: "", label: "All states" }, ...states.map((s) => ({ value: s, label: s }))]}
      />
      {groups.length > 0 && (
        <Select
          name="group"
          aria-label="Group"
          icon={<Users aria-hidden />}
          className="sm:w-56"
          value={group}
          onChange={(v) => apply({ q: draft, state, group: v })}
          options={[{ value: "", label: "All groups" }, ...groups.map((g) => ({ value: g.id, label: `${g.name} (${g.members})` }))]}
        />
      )}
      {archived && <input type="hidden" name="archived" value="1" />}
      {/* Reachable by keyboard for people without JavaScript; hidden visually otherwise. */}
      <button type="submit" className="sr-only focus:not-sr-only focus:rounded-sm focus:border focus:border-line-strong focus:bg-surface focus:px-3 focus:py-2 focus:text-base">
        Apply filters
      </button>
    </form>
  );
}
