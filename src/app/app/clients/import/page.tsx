import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { requireStaff } from "@/lib/auth/staff";
import { IMPORT_COLUMNS } from "@/lib/staff/clients";
import { ImportForm } from "./form";

export const metadata: Metadata = { title: "Import clients" };

const code = "rounded-xs bg-subtle px-1.5 py-0.5 font-mono text-sm text-fg";

export default async function ImportPage() {
  await requireStaff("admin");
  return (
    <>
      <PageHeader back={{ href: "/app/clients", label: "Clients" }} title="Import clients" description="Upload a CSV, check the preview, then import. Nothing is saved until you confirm." />
      <Panel className="max-w-5xl">
        <p className="text-base text-fg-secondary">
          Columns (first row): <code className={code}>{IMPORT_COLUMNS.join(", ")}</code>. Only <code className={code}>business_name</code> is required. State defaults to QLD and timezone to the state&apos;s capital.
        </p>
        <ImportForm />
      </Panel>
    </>
  );
}
