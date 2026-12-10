import { SettingsNav } from "./nav";
import { can, requireStaff } from "@/lib/auth/staff";

export default async function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  const staff = await requireStaff();
  const admin = can(staff, "admin");
  return (
    <>
      {/* The breadcrumb above already says "Settings", so only the tabs are shown. */}
      <header className="flex flex-wrap items-end gap-x-6 border-b border-line">
        <h1 className="sr-only">Settings</h1>
        <SettingsNav admin={admin} className="min-w-0 flex-1" />
        {!admin && <span className="pb-2 text-sm text-fg-muted">Read-only. Ask an administrator to make changes.</span>}
      </header>
      <div className="mt-4">{children}</div>
    </>
  );
}
