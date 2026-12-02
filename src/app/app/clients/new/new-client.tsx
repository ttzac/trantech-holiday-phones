"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { buttonClass, cx, Notice, Panel } from "@/components/ui";
import type { DirectoryMatch, DirectoryPick } from "@/lib/staff/directory";
import { createClientAction, pickDirectoryCompanyAction, searchDirectoryAction } from "../actions";
import { ClientFields } from "../client-form";

type Values = Parameters<typeof ClientFields>[0]["values"];

export function NewClientForm({ directory, groups, templates, defaults }: { directory: "ready" | "empty" | "off"; groups: { id: string; name: string }[]; templates: { id: string; name: string }[]; defaults: Values }) {
  const [pick, setPick] = useState<DirectoryPick | null>(null);
  const values: Values = pick ? { ...defaults, businessName: pick.name, jurisdiction: pick.jurisdiction ?? defaults.jurisdiction, timezone: pick.timezone ?? defaults.timezone } : defaults;

  return (
    <div className="max-w-3xl space-y-6">
      {directory === "ready" && (
        <Panel title="Find the company in Autotask" description="Fills in the business and its contacts. You'll confirm the invitation email before saving.">
          {pick ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-ink">{pick.name}</p>
                <p className="text-[13px] text-muted">{[pick.type, pick.location, pick.number && `Autotask ${pick.number}`].filter(Boolean).join(" · ")}</p>
              </div>
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setPick(null)}>
                Choose another company
              </button>
            </div>
          ) : (
            <DirectorySearch onPick={setPick} />
          )}
        </Panel>
      )}
      {directory === "empty" && (
        <Notice title="No Autotask directory yet">
          <Link href="/app/clients/directory" className="link">
            Import the Autotask directory
          </Link>{" "}
          to search companies and contacts here, or enter the details below.
        </Notice>
      )}

      {pick?.linkedClientId && (
        <Notice tone="danger" title="Already a client">
          This Autotask company has already been added.{" "}
          <Link href={`/app/clients/${pick.linkedClientId}`} className="link">
            Open the client
          </Link>
        </Notice>
      )}
      {pick && !pick.linkedClientId && pick.sameNameClient && (
        <Notice tone="warning" title="A client with this name already exists">
          <Link href={`/app/clients/${pick.sameNameClient.id}`} className="link">
            {pick.sameNameClient.name}
          </Link>{" "}
          is already a client. Check it isn&apos;t the same business before saving.
        </Notice>
      )}

      <Panel>
        <ActionForm action={createClientAction} key={pick?.id ?? "manual"}>
          {pick && <input type="hidden" name="directoryCompanyId" value={pick.id} />}
          <ClientFields
            withContact={!pick}
            contactSection={pick ? <DirectoryContacts pick={pick} /> : undefined}
            disabled={Boolean(pick?.linkedClientId)}
            submitLabel="Save client"
            groups={groups}
            groupIds={[]}
            templates={templates}
            values={values}
          />
        </ActionForm>
      </Panel>
    </div>
  );
}

/** Combobox over the encrypted directory. Each search decrypts company names on the server. */
function DirectorySearch({ onPick }: { onPick: (p: DirectoryPick) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DirectoryMatch[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function search(value: string) {
    setQuery(value);
    setOpen(true);
    clearTimeout(timer.current);
    const q = value.trim();
    const n = ++seq.current;
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const res = await searchDirectoryAction(q);
      if (n !== seq.current) return; // a newer keystroke won
      setSearching(false);
      if ("error" in res) {
        setError(res.error);
        setResults([]);
      } else {
        setError(null);
        setResults(res.results);
        setActive(res.results.findIndex((r) => !r.linkedClientId));
      }
    }, 200);
  }

  function choose(m: DirectoryMatch | undefined) {
    if (!m || m.linkedClientId) return;
    setOpen(false);
    startLoading(async () => {
      const res = await pickDirectoryCompanyAction(m.id);
      if ("error" in res) setError(res.error);
      else onPick(res.company);
    });
  }

  const showList = open && query.trim().length >= 2;
  return (
    <div className="relative">
      <label htmlFor={`${id}-q`} className="mb-1.5 block text-[13px] font-medium text-ink-2">
        Company name or Autotask number
      </label>
      <div className="relative">
        <Search size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          id={`${id}-q`}
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={query}
          disabled={loading}
          placeholder="Start typing, e.g. Harbourside"
          className="control pl-9"
          onChange={(e) => search(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              if (!results.length) return;
              const step = e.key === "ArrowDown" ? 1 : -1;
              let i = active;
              for (let k = 0; k < results.length; k++) {
                i = (i + step + results.length) % results.length;
                if (!results[i].linkedClientId) break;
              }
              setActive(i);
            } else if (e.key === "Enter" && showList) {
              e.preventDefault();
              choose(results[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
        />
      </div>
      {showList && (
        <ul id={`${id}-list`} role="listbox" aria-label="Autotask companies" className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-[var(--radius-card)] border border-line bg-surface py-1 shadow-[var(--shadow-overlay)]">
          {searching && !results.length && <li className="px-3 py-2 text-[13px] text-muted">Searching…</li>}
          {!searching && !results.length && <li className="px-3 py-2 text-[13px] text-muted">No Autotask companies match “{query.trim()}”.</li>}
          {results.map((r, i) => (
            <li
              key={r.id}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              aria-disabled={Boolean(r.linkedClientId)}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => !r.linkedClientId && setActive(i)}
              onClick={() => choose(r)}
              className={cx("px-3 py-2", r.linkedClientId ? "cursor-not-allowed opacity-60" : "cursor-pointer", i === active && !r.linkedClientId && "bg-sunken")}
            >
              <span className="block text-[14px] text-ink">{r.name}</span>
              <span className="block text-[12px] text-muted">
                {r.linkedClientId
                  ? `Already a client${r.linkedClientName && r.linkedClientName !== r.name ? ` (${r.linkedClientName})` : ""}`
                  : [r.type, [r.city, r.state].filter(Boolean).join(" "), `${r.contacts} contact${r.contacts === 1 ? "" : "s"}`, !r.active && "Inactive in Autotask"].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {loading && <p className="mt-2 text-[13px] text-muted">Loading company…</p>}
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Choose which Autotask contacts to bring across and confirm who gets invitations. */
function DirectoryContacts({ pick }: { pick: DirectoryPick }) {
  const id = useId();
  const initialPrimary = pick.contacts.find((c) => c.primary && c.active && c.emailValid) ?? pick.contacts.find((c) => c.active && c.emailValid) ?? null;
  const [included, setIncluded] = useState(() => new Set(pick.contacts.filter((c) => c.active).map((c) => c.id)));
  const [primaryId, setPrimaryId] = useState<number | null>(initialPrimary?.id ?? null);
  const [email, setEmail] = useState(initialPrimary?.email ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const primary = pick.contacts.find((c) => c.id === primaryId) ?? null;

  function choosePrimary(cid: number | null) {
    setPrimaryId(cid);
    setEmail(pick.contacts.find((c) => c.id === cid)?.email ?? "");
    setConfirmed(false);
    if (cid !== null) setIncluded((s) => new Set(s).add(cid));
  }

  if (!pick.contacts.length) {
    return <Notice title="No contacts in Autotask">This company has no contacts to bring across. Add one on the client page after saving.</Notice>;
  }

  return (
    <fieldset className="space-y-4">
      <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Contacts from Autotask</legend>
      <div className="max-h-[360px] overflow-auto rounded-[var(--radius-card)] border border-line">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="sticky top-0 bg-sunken text-[12px] text-muted">
            <tr>
              <th className="w-14 px-3 py-2 font-medium">Add</th>
              <th className="px-3 py-2 font-medium">Contact</th>
              <th className="px-3 py-2 font-medium">Email and phone</th>
              <th className="w-20 px-3 py-2 font-medium">Primary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {pick.contacts.map((c) => (
              <tr key={c.id} className={cx(!c.active && "text-muted")}>
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    name="contactIds"
                    value={c.id}
                    aria-label={`Add ${c.name}`}
                    checked={included.has(c.id)}
                    disabled={c.id === primaryId}
                    onChange={(e) =>
                      setIncluded((s) => {
                        const next = new Set(s);
                        if (e.target.checked) next.add(c.id);
                        else next.delete(c.id);
                        return next;
                      })
                    }
                  />
                  {/* A disabled checkbox isn't submitted; the primary is always added. */}
                  {c.id === primaryId && <input type="hidden" name="contactIds" value={c.id} />}
                </td>
                <td className="px-3 py-2">
                  <span className="block text-ink">{c.name}</span>
                  <span className="block text-[12px] text-muted">{[c.title, c.primary && "Primary in Autotask", !c.active && "Inactive in Autotask"].filter(Boolean).join(" · ")}</span>
                </td>
                <td className="px-3 py-2 [overflow-wrap:anywhere]">
                  <span className="block">{c.email ?? <span className="text-muted">No email</span>}</span>
                  {c.email && !c.emailValid && <span className="block text-[12px] text-warning">Not a valid email, won&apos;t be saved</span>}
                  {c.phone && <span className="block text-[12px] text-muted">{c.phone}</span>}
                </td>
                <td className="px-3 py-2">
                  <input type="radio" name="primaryContactId" value={c.id} aria-label={`Make ${c.name} the primary contact`} checked={primaryId === c.id} onChange={() => choosePrimary(c.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="flex items-center gap-2 text-[13px] text-ink-2">
        <input type="radio" name="primaryContactId" value="" checked={primaryId === null} onChange={() => choosePrimary(null)} /> No primary contact yet
      </label>

      {primary ? (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-line-strong p-4">
          <p className="text-[14px] text-ink">
            Invitations for this client will be emailed to <strong className="font-semibold">{primary.name}</strong>. Is this the right email?
          </p>
          <div>
            <label htmlFor={`${id}-email`} className="mb-1.5 block text-[13px] font-medium text-ink-2">
              Invitation email
            </label>
            <input
              id={`${id}-email`}
              name="primaryEmail"
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setConfirmed(false);
              }}
              className="control"
            />
            {primary.email && email.trim().toLowerCase() !== primary.email && <p className="mt-1 text-[12px] text-muted">Changed from {primary.email} in Autotask. Autotask itself isn&apos;t updated.</p>}
          </div>
          <label className="flex items-start gap-2 text-[13px] text-ink">
            <input type="checkbox" name="confirmEmail" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
            <span>
              Yes, <span className="font-medium [overflow-wrap:anywhere]">{email.trim() || "this address"}</span> is the right email for {primary.name}.
            </span>
          </label>
        </div>
      ) : (
        <p className="text-[13px] text-muted">Nobody will receive invitations until you set a primary contact with an email on the client page.</p>
      )}
      <p className="text-[12px] text-muted">{included.size} of {pick.contacts.length} contacts will be added. Only the primary contact receives invitations; you can change that per contact later.</p>
    </fieldset>
  );
}
