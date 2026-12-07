import type { Metadata } from "next";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { requireStaff } from "@/lib/auth/staff";
import { directoryConfigured } from "@/lib/directory/crypto";
import { proposeMissingEmails } from "@/lib/staff/directory";
import { FillEmailsForm } from "./fill-emails-form";

export const metadata: Metadata = { title: "Fill emails from Autotask" };

export default async function FillEmailsPage() {
  const staff = await requireStaff("admin");
  const { proposals, unmatched, directorySize } = directoryConfigured() ? await proposeMissingEmails(staff) : { proposals: [], unmatched: [], directorySize: 0 };

  return (
    <>
      <PageHeader
        back={{ href: "/app/clients/directory", label: "Autotask directory" }}
        title="Fill missing emails from Autotask"
        description="Clients whose primary contact has no email, matched to an Autotask company by name, with every contact Autotask has for it. Nothing is saved until you save."
      />
      {!directoryConfigured() || directorySize === 0 ? (
        <Alert tone="warning" title="The Autotask directory is empty or isn't set up" className="max-w-3xl">
          Upload an export on the Autotask directory page first.
        </Alert>
      ) : (
        <div className="flex max-w-5xl flex-col gap-group">
          <FillEmailsForm proposals={proposals} />
          {unmatched.length > 0 && (
            <Panel title={`No Autotask match (${unmatched.length})`} description="Nothing in the directory has a similar name. Add their email on the client's page.">
              <ul className="columns-1 gap-8 text-base text-fg-secondary sm:columns-2">
                {unmatched.map((u) => (
                  <li key={u.clientId} className="break-inside-avoid py-0.5">
                    {u.businessName}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
