import type { Metadata } from "next";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button-link";
import { CopyButton } from "@/components/ui/copy-button";
import { DescriptionList } from "@/components/ui/description-list";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { directoryStatus } from "@/lib/staff/directory";
import { formatInstant } from "@/lib/time";
import { DirectoryUploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Autotask directory" };

const code = "rounded-xs bg-subtle px-1.5 py-0.5 font-mono text-sm text-fg";

export default async function DirectoryPage() {
  const staff = await requireStaff("admin");
  const [status, tz] = await Promise.all([
    directoryStatus(staff),
    asStaff(staff, async (tx) => (await tx<{ defaultTimezone: string }[]>`select default_timezone from app.settings where id = 1`)[0].defaultTimezone),
  ]);

  return (
    <>
      <PageHeader
        back={{ href: "/app/clients", label: "Clients" }}
        title="Autotask directory"
        description="Companies and contacts from Autotask, kept encrypted. They aren't clients until you add one."
        actions={
          status.configured && status.companies > 0 ? (
            <ButtonLink href="/app/clients/new" variant="primary" size="sm">
              Add a client from the directory
            </ButtonLink>
          ) : undefined
        }
      />
      {!status.configured ? (
        <Alert tone="warning" title="The directory isn't set up on this server" className="max-w-3xl">
          Set <code className={code}>DIRECTORY_ENCRYPTION_KEY</code> in the server environment (generate one with <code className={code}>npm run secrets</code>), then reload this page.
        </Alert>
      ) : (
        <div className="max-w-3xl flex flex-col gap-group">
          <Panel title="Current directory">
            {status.lastImport ? (
              <DescriptionList
                items={[
                  { label: "Companies", value: `${status.companies.toLocaleString("en-AU")}${status.linked ? ` (${status.linked.toLocaleString("en-AU")} added as clients)` : ""}` },
                  { label: "Contacts in last import", value: status.lastImport.contactCount.toLocaleString("en-AU") },
                  { label: "Exported from Autotask", value: formatInstant(status.lastImport.exportedAt, tz) },
                  { label: "Uploaded", value: `${formatInstant(status.lastImport.createdAt, tz)}${status.lastImport.importedBy ? ` by ${status.lastImport.importedBy}` : ""}` },
                ]}
              />
            ) : (
              <p className="text-base text-fg-secondary">Nothing has been imported yet.</p>
            )}
          </Panel>

          {status.companies > 0 && (
            <Panel title="Fill missing client emails" description="Look up the primary contact's email in Autotask for clients that don't have one. You review each match before anything is saved.">
              <ButtonLink href="/app/clients/directory/emails" variant="secondary" size="sm">
                Review missing emails
              </ButtonLink>
            </Panel>
          )}

          <Panel title="Refresh from Autotask" description="Uploading a new export replaces the directory. Companies you've already added as clients stay linked.">
            <ol className="list-decimal flex flex-col gap-item pl-5 text-base text-fg-secondary marker:text-fg-muted">
              <li>
                <p>Copy this server&apos;s encryption key. It can only lock files for this server, so it&apos;s safe to copy.</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-sm bg-subtle px-2.5 py-2 font-mono text-sm text-fg">{status.publicKey}</code>
                  <CopyButton text={status.publicKey} label="Copy key" />
                </div>
              </li>
              <li>
                <p>
                  On a TranTech computer with Node.js, open the <code className={code}>tools/autotask-export</code> folder from this project and double-click <strong className="font-medium text-fg">Start Autotask Export</strong>. Paste the key, enter the Autotask API user&apos;s details and click Export and encrypt. The credentials are never saved.
                </p>
              </li>
              <li>
                <p>
                  Upload the <code className={code}>.ttdir</code> file it creates, then delete the file.
                </p>
                <DirectoryUploadForm />
              </li>
            </ol>
          </Panel>
        </div>
      )}
    </>
  );
}
