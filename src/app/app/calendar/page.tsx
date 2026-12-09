import type { Metadata } from "next";
import { CalendarView } from "@/components/staff/calendar/calendar-view";
import { PageHeader } from "@/components/ui/page-header";
import { requireStaff } from "@/lib/auth/staff";
import { isCalendarStatus } from "@/lib/staff/calendar";
import { loadCalendar } from "@/lib/staff/overview";

export const metadata: Metadata = { title: "Customer calendar" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const customer = first(sp.customer) || undefined;
  const statusParam = first(sp.status);
  const status = isCalendarStatus(statusParam) ? statusParam : undefined;
  const own = first(sp.own) === "1";
  const viewParam = first(sp.view);
  const view = viewParam === "grid" || viewParam === "agenda" ? viewParam : undefined;
  const data = await loadCalendar(staff, { month: first(sp.month), customerId: customer, status, showOwn: own });
  return (
    <>
      <PageHeader title="Customer calendar" description="When customers are closed, and the date each one needs to be set up by." />
      <CalendarView q={{ month: data.month, customer, status, own, view }} data={data} />
    </>
  );
}
