import { StaffShell } from "@/components/staff/nav";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { ROLE_LABEL } from "@/lib/labels";
import { signOut } from "../staff/actions";

export default async function StaffLayout({ children }: LayoutProps<"/app">) {
  const staff = await requireStaff();
  const [counts] = await asStaff(staff, (tx) => tx<{ review: number }[]>`
    select count(*)::int as review from app.requests where implementation_status = 'awaiting_review' or revision_count > staff_seen_revision`);
  return (
    <StaffShell name={staff.fullName} role={ROLE_LABEL[staff.role]} counts={counts} signOutAction={signOut} localMode={staff.mode === "local"}>
      {children}
    </StaffShell>
  );
}
