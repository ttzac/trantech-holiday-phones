"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fieldBase } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { Radio, RadioGroup } from "@/components/ui/radio";
import type { DirectoryMatch, DirectoryPick } from "@/lib/staff/directory";
import { cx } from "@/utils/cx";
import { createClientAction, pickDirectoryCompanyAction, searchDirectoryAction } from "../actions";
import { ClientFields } from "../client-form";

type Values = Parameters<typeof ClientFields>[0]["values"];

export function NewClientForm({ directory, groups, templates, defaults }: { directory: "ready" | "empty" | "off"; groups: { id: string; name: string }[]; templates: { id: string; name: string }[]; defaults: Values }) {
  const [pick, setPick] = useState<DirectoryPick | null>(null);
  const values: Values = pick ? { ...defaults, businessName: pick.name, jurisdiction: pick.jurisdiction ?? defaults.jurisdiction, timezone: pick.timezone ?? defaults.timezone } : defaults;

  return (
    <div className="max-w-3xl flex flex-col gap-group">
      {directory === "ready" && (
        <Panel className="overflow-visible" bodyClassName="overflow-visible" title="Find the company in Autotask" description="Fills in the business and its contacts. You'll confirm the invitation email before saving.">
          {pick ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-medium text-fg">{pick.name}</p>
                <p className="text-base text-fg-secondary">{[pick.type, pick.location, pick.number && `Autotask ${pick.number}`].filter(Boolean).join(" · ")}</p>
              </div>
              <Button variant="secondary" size="sm" onPress={() => setPick(null)}>
                Choose another company
              </Button>
            </div>
          ) : (
            <DirectorySearch onPick={setPick} />
          )}
        </Panel>
      )}
      {directory === "empty" && (
        <Alert title="No Autotask directory yet">
          <LinkButton href="/app/clients/directory" size="sm">
            Import the Autotask directory
          </LinkButton>{" "}
          to search companies and contacts here, or enter the details below.
        </Alert>
      )}

      {pick?.linkedClientId && (
        <Alert
          tone="error"
          title="Already a client"
          actions={
            <LinkButton href={`/app/clients/${pick.linkedClientId}`} size="sm">
              Open the client
            </LinkButton>
          }
        >
          This Autotask company has already been added.
        </Alert>
      )}
      {pick && !pick.linkedClientId && pick.sameNameClient && (
        <Alert tone="warning" title="A client with this name already exists">
          <LinkButton href={`/app/clients/${pick.sameNameClient.id}`} size="sm" tone="black">
            {pick.sameNameClient.name}
          </LinkButton>{" "}
          is already a client. Check it isn&apos;t the same business before saving.
        </Alert>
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
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DirectoryMatch[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const choosing = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  function search(value: string) {
    // Picking an option makes the combobox write the option's text back as input; that isn't a search.
    if (choosing.current) return;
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
      }
    }, 200);
  }

  function choose(m: DirectoryMatch | undefined) {
    if (!m || m.linkedClientId) return;
    choosing.current = true;
    setTimeout(() => {
      choosing.current = false;
    }, 0);
    setOpen(false);
    startLoading(async () => {
      const res = await pickDirectoryCompanyAction(m.id);
      if ("error" in res) setError(res.error);
      else onPick(res.company);
    });
  }

  const showList = open && query.trim().length >= 2;
  const [active, setActive] = useState(-1);
  const inputId = useId();
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const selectable = results.map((r, i) => (r.linkedClientId ? -1 : i)).filter((i) => i >= 0);

  function move(step: 1 | -1) {
    if (!selectable.length) return;
    const at = selectable.indexOf(active);
    const next = at === -1 ? (step === 1 ? 0 : selectable.length - 1) : (at + step + selectable.length) % selectable.length;
    setActive(selectable[next]);
  }

  return (
    <div>
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-sm font-medium text-fg">
          Company name or Autotask number
        </label>
        <div className="relative">
          <div className={cx(fieldBase, "flex h-10 items-center gap-2 px-3 focus-within:border-accent focus-within:shadow-focus", loading && "opacity-60")}>
            <Search aria-hidden className="size-4 shrink-0 text-fg-muted" />
            <input
              id={inputId}
              role="combobox"
              aria-expanded={showList}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
              autoComplete="off"
              spellCheck={false}
              disabled={loading}
              value={query}
              placeholder="Start typing, e.g. Harbourside"
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-muted"
              onChange={(e) => {
                setActive(-1);
                search(e.target.value);
              }}
              onFocus={() => query.trim().length >= 2 && setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setOpen(true);
                  move(1);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  move(-1);
                } else if (e.key === "Enter" && showList) {
                  e.preventDefault();
                  const i = active >= 0 ? active : selectable[0];
                  if (i !== undefined) choose(results[i]);
                } else if (e.key === "Escape") {
                  setOpen(false);
                }
              }}
            />
          </div>
          {showList && (
            <ul id={listId} role="listbox" aria-label="Autotask companies" className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-80 overflow-auto rounded-md bg-surface p-1 shadow-popover">
              {results.length === 0 && <li role="presentation" className="px-2.5 py-2 text-base text-fg-secondary">{searching ? "Searching…" : `No Autotask companies match “${query.trim()}”.`}</li>}
              {results.map((r, i) => (
                <li
                  key={r.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={active === i}
                  aria-disabled={r.linkedClientId ? true : undefined}
                  // Keep focus in the input so a click is not swallowed by the blur that closes the list.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(r)}
                  className={cx("flex flex-col rounded-sm px-2.5 py-2", r.linkedClientId ? "cursor-not-allowed opacity-60" : "cursor-default hover:bg-muted", active === i && "bg-muted")}
                >
                  <span className="text-base text-fg">{r.name}</span>
                  <span className="text-sm text-fg-secondary">
                    {r.linkedClientId
                      ? `Already a client${r.linkedClientName && r.linkedClientName !== r.name ? ` (${r.linkedClientName})` : ""}`
                      : [r.type, [r.city, r.state].filter(Boolean).join(" "), `${r.contacts} contact${r.contacts === 1 ? "" : "s"}`, !r.active && "Inactive in Autotask"].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {loading && <p className="mt-2 text-base text-fg-secondary">Loading company…</p>}
      {error && (
        <p role="alert" className="mt-2 text-base font-medium text-error-text">
          {error}
        </p>
      )}
    </div>
  );
}

/** Choose which Autotask contacts to bring across and confirm who gets invitations. */
function DirectoryContacts({ pick }: { pick: DirectoryPick }) {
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
    return (
      <Alert title="No contacts in Autotask">
        This company has no contacts to bring across. Add one on the client page after saving.
      </Alert>
    );
  }

  const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted";
  const td = "border-b border-line-subtle px-3 py-3 align-top";

  return (
    <fieldset className="flex flex-col gap-item">
      <legend className="mb-2 text-sm font-medium text-fg">Contacts from Autotask</legend>
      <RadioGroup
        aria-label="Primary contact"
        name="primaryContactId"
        value={primaryId === null ? "" : String(primaryId)}
        onChange={(v) => choosePrimary(v === "" ? null : Number(v))}
      >
        <div className="max-h-90 overflow-auto border-y border-line-subtle">
          <table className="w-full min-w-140 border-separate border-spacing-0 text-base">
            <thead className="sticky top-0 z-10 bg-subtle">
              <tr>
                <th scope="col" className={cx(th, "w-14")}>Add</th>
                <th scope="col" className={th}>Contact</th>
                <th scope="col" className={th}>Email and phone</th>
                <th scope="col" className={cx(th, "w-20")}>Primary</th>
              </tr>
            </thead>
            <tbody>
              {pick.contacts.map((c) => (
                <tr key={c.id} className={cx("[&:last-child>td]:border-0", !c.active && "text-fg-muted")}>
                  <td className={td}>
                    <Checkbox
                      name="contactIds"
                      value={String(c.id)}
                      aria-label={`Add ${c.name}`}
                      isSelected={included.has(c.id)}
                      isDisabled={c.id === primaryId}
                      onChange={(on) =>
                        setIncluded((s) => {
                          const next = new Set(s);
                          if (on) next.add(c.id);
                          else next.delete(c.id);
                          return next;
                        })
                      }
                    />
                    {/* A disabled checkbox isn't submitted; the primary is always added. */}
                    {c.id === primaryId && <input type="hidden" name="contactIds" value={c.id} />}
                  </td>
                  <td className={td}>
                    <span className={cx("block", c.active && "text-fg")}>{c.name}</span>
                    <span className="block text-sm text-fg-muted">{[c.title, c.primary && "Primary in Autotask", !c.active && "Inactive in Autotask"].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td className={cx(td, "[overflow-wrap:anywhere]")}>
                    <span className="block">{c.email ?? <span className="text-fg-muted">No email</span>}</span>
                    {c.email && !c.emailValid && <span className="block text-sm text-warning-text">Not a valid email, won&apos;t be saved</span>}
                    {c.phone && <span className="block text-sm text-fg-muted">{c.phone}</span>}
                  </td>
                  <td className={td}>
                    <Radio value={String(c.id)} aria-label={`Make ${c.name} the primary contact`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Radio value="">No primary contact yet</Radio>
      </RadioGroup>

      {primary ? (
        <div className="flex flex-col gap-item border-l-2 border-line pl-item">
          <p className="text-base text-fg">
            Invitations for this client will be emailed to <strong className="font-semibold">{primary.name}</strong>. Is this the right email?
          </p>
          <Input
            label="Invitation email"
            name="primaryEmail"
            type="email"
            isRequired
            maxLength={254}
            value={email}
            onChange={(v) => {
              setEmail(v);
              setConfirmed(false);
            }}
            description={primary.email && email.trim().toLowerCase() !== primary.email ? `Changed from ${primary.email} in Autotask. Autotask itself isn't updated.` : undefined}
          />
          <Checkbox name="confirmEmail" validationBehavior="aria" isRequired isSelected={confirmed} onChange={setConfirmed} className="items-start [&>span:first-child]:mt-0.5">
            <span>
              Yes, <span className="font-medium [overflow-wrap:anywhere]">{email.trim() || "this address"}</span> is the right email for {primary.name}.
            </span>
          </Checkbox>
        </div>
      ) : (
        <p className="text-base text-fg-secondary">Nobody will receive invitations until you set a primary contact with an email on the client page.</p>
      )}
      <p className="text-sm text-fg-muted">{included.size} of {pick.contacts.length} contacts will be added. Only the primary contact receives invitations; you can change that per contact later.</p>
    </fieldset>
  );
}
