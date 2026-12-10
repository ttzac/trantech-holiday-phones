import type { Metadata } from "next";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { TEMPLATE_SPECS } from "@/lib/email/custom";
import { defaultTemplateSource } from "@/lib/email/templates";
import { env } from "@/lib/env";
import { TemplateDesigner, type DesignerTemplate } from "./designer";

export const metadata: Metadata = { title: "Email designs" };

export default async function EmailTemplatesPage() {
  const staff = await requireStaff("admin");
  const [rows, versions] = await asStaff(staff, async (tx) => [
    await tx<{ kind: string; subject: string; html: string; enabled: boolean; updatedAt: Date; updatedByName: string | null }[]>`
      select t.kind, t.subject, t.html, t.enabled, t.updated_at, p.full_name as updated_by_name
        from app.email_templates t left join app.staff_profiles p on p.id = t.updated_by`,
    await tx<{ id: string; kind: string; subject: string; html: string; createdAt: Date; savedByName: string | null }[]>`
      select v.id, v.kind, v.subject, v.html, v.created_at, p.full_name as saved_by_name
        from app.email_template_versions v left join app.staff_profiles p on p.id = v.saved_by
       order by v.created_at desc`,
  ]);

  const templates: DesignerTemplate[] = TEMPLATE_SPECS.map((spec) => {
    const custom = rows.find((r) => r.kind === spec.kind);
    return {
      spec,
      defaultHtml: defaultTemplateSource(spec.kind) ?? "",
      custom: custom ? { subject: custom.subject, html: custom.html, enabled: custom.enabled, updatedAt: custom.updatedAt.toISOString(), updatedBy: custom.updatedByName } : null,
      versions: versions
        .filter((v) => v.kind === spec.kind)
        .slice(0, 15)
        .map((v) => ({ id: v.id, subject: v.subject, html: v.html, createdAt: v.createdAt.toISOString(), savedBy: v.savedByName })),
    };
  });

  return <TemplateDesigner templates={templates} baseUrl={env().APP_BASE_URL} />;
}
