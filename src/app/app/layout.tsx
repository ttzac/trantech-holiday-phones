import { StaffNav } from "@/components/staff/nav";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { ROLE_LABEL } from "@/lib/labels";
import { signOut } from "../staff/actions";

export default async function StaffLayout({ children }: LayoutProps<"/app">) {
  const staff = await requireStaff();
  const [counts] = await asStaff(staff, (tx) => tx<{ review: number }[]>`
    select count(*)::int as review from app.requests where implementation_status = 'awaiting_review'`);
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <StaffNav name={staff.fullName} role={ROLE_LABEL[staff.role]} counts={counts} signOutAction={signOut} localMode={staff.mode === "local"} />
      <main className="min-w-0 flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-8">
        <div className="mx-auto max-w-[1280px]">{children}</div>
      </main>
    </div>
  );
}
