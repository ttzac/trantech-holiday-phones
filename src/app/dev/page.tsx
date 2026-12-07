import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { asStaff, getStaffState } from "@/lib/auth/staff";
import { localDevAuthEnabled } from "@/lib/env";

export const metadata: Metadata = { title: "Screen index (local development)" };

type Screen = { label: string; href?: string; note?: string };
type Group = { title: string; description?: string; screens: Screen[] };

/**
 * Local development helper: one page that links to every screen.
 * It 404s unless local developer auth is enabled (never on Vercel or a production build), so it is not part of the product.
 * Sample ids for detail pages are read under RLS as the signed-in staff member, and only when one is signed in.
 */
export default async function ScreenIndex() {
  if (!localDevAuthEnabled()) notFound();

  const state = await getStaffState();
  const signedIn = state.status === "ok";
  const sample = signedIn
    ? await asStaff(state.staff, async (tx) => {
        const [campaign] = await tx<{ id: string }[]>`select id from app.campaigns order by created_at desc limit 1`;
        const [client] = await tx<{ id: string }[]>`select id from app.clients order by created_at desc limit 1`;
        const [request] = await tx<{ id: string }[]>`select id from app.requests order by created_at desc limit 1`;
        return { campaign: campaign?.id, client: client?.id, request: request?.id };
      })
    : null;

  const needsSample = (id: string | undefined, what: string, path: (id: string) => string): Pick<Screen, "href" | "note"> =>
    id ? { href: path(id) } : { note: signedIn ? `No ${what} in the local database yet.` : "Sign in as staff to resolve a sample." };

  const groups: Group[] = [
    {
      title: "Public and client",
      screens: [
        { label: "Home", href: "/" },
        { label: "Portal (client request flow)", href: "/portal", note: "Needs a client session; opens the “open your link again” screen without one." },
        { label: "Invitation landing", href: "/r", note: "Real invitation links look like /r#k=… and are created from a campaign." },
      ],
    },
    {
      title: "Staff sign-in",
      screens: [
        { label: "Sign in", href: "/staff/sign-in" },
        { label: "Multi-factor authentication", href: "/staff/mfa" },
      ],
    },
    {
      title: "Staff workspace",
      description: signedIn ? undefined : "These redirect to sign-in until a staff member is signed in.",
      screens: [
        { label: "Overview", href: "/app" },
        { label: "Requests", href: "/app/requests" },
        { label: "Request detail", ...needsSample(sample?.request, "request", (id) => `/app/requests/${id}`) },
        { label: "Campaigns", href: "/app/campaigns" },
        { label: "New campaign", href: "/app/campaigns/new" },
        { label: "Campaign detail", ...needsSample(sample?.campaign, "campaign", (id) => `/app/campaigns/${id}`) },
        { label: "Edit campaign", ...needsSample(sample?.campaign, "campaign", (id) => `/app/campaigns/${id}/edit`) },
        { label: "Clients", href: "/app/clients" },
        { label: "New client", href: "/app/clients/new" },
        { label: "Import clients", href: "/app/clients/import" },
        { label: "Client directory", href: "/app/clients/directory" },
        { label: "Client detail", ...needsSample(sample?.client, "client", (id) => `/app/clients/${id}`) },
        { label: "Holidays", href: "/app/holidays" },
        { label: "Templates", href: "/app/templates" },
        { label: "Activity", href: "/app/activity" },
      ],
    },
    {
      title: "Settings",
      screens: [
        { label: "Settings", href: "/app/settings" },
        { label: "Email", href: "/app/settings/email" },
        { label: "Staff", href: "/app/settings/staff" },
        { label: "Scheduled jobs", href: "/app/settings/jobs" },
        { label: "Audit log", href: "/app/settings/audit" },
      ],
    },
  ];

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold text-fg">Screen index</h1>
        <p className="mt-2 text-fg-secondary">Local development only. Jump to any screen in the app.</p>
      </div>
      {!signedIn && (
        <Alert tone="info" title="You're not signed in as staff">
          <LinkButton href="/staff/sign-in">Sign in</LinkButton> to open the workspace screens and resolve sample records.
        </Alert>
      )}
      {groups.map((group) => (
        <Panel key={group.title} title={group.title} description={group.description}>
          <ul className="divide-y divide-line">
            {group.screens.map((s) => (
              <li key={s.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                <span className="text-fg">{s.label}</span>
                <span className="flex flex-col items-end text-sm">
                  {s.href ? <LinkButton href={s.href}>{s.href}</LinkButton> : null}
                  {s.note && <span className="text-fg-muted">{s.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </main>
  );
}
