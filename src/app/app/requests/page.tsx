import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { requireStaff } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Requests" };

/** The detail pane when nothing is selected (desktop only; on narrow screens the list takes the whole width). */
export default async function RequestsPage() {
  await requireStaff();
  return (
    <div className="flex flex-1 items-center justify-center">
      <EmptyState icon={<Inbox />} title="Select a request" description="Choose a request from the list to review it, set it up in Maxo, or follow its history." />
    </div>
  );
}
