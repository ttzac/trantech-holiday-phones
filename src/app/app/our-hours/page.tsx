import type { Metadata } from "next";
import { OurHoursWorkspace } from "@/components/staff/our-hours/workspace";
import { requireStaff } from "@/lib/auth/staff";
import { timezoneLabel } from "@/lib/time";
import { getOwnPlan, listOwnRevisions } from "@/lib/staff/own-hours";

export const metadata: Metadata = { title: "Our opening hours" };

export default async function OurHoursPage() {
  const staff = await requireStaff();
  const [plan, revisions] = await Promise.all([getOwnPlan(staff), listOwnRevisions(staff)]);
  return <OurHoursWorkspace plan={plan} revisions={revisions} tzLabel={timezoneLabel(plan.timezone)} />;
}
