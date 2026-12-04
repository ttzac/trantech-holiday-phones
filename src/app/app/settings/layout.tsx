import { SettingsNav } from "./nav";
import { can, requireStaff } from "@/lib/auth/staff";
import { PageHeader } from "@/components/ui/page-header";

export default async function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  const staff = await requireStaff();
  return (
    <>
      <PageHeader title="Settings" description={can(staff, "admin") ? "Operational settings, staff and system health." : "Read-only. Ask an administrator to make changes."} />
      <SettingsNav admin={can(staff, "admin")} />
      <div className="mt-6">{children}</div>
    </>
  );
}
