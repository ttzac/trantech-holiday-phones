import { RequestWorkspace } from "@/components/staff/workspace/request-workspace";
import { requireStaff } from "@/lib/auth/staff";

export default async function RequestsLayout({ children }: LayoutProps<"/app/requests">) {
  await requireStaff();
  return <RequestWorkspace>{children}</RequestWorkspace>;
}
