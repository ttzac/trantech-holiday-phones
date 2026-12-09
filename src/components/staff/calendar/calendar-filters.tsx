"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select, type SelectOption } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

/** Customer, status and own-closures filters. Changes apply immediately by rewriting the URL; the server re-renders the data. */
export function CalendarFilters({ month, view, customer, status, own, customers, statuses }: { month: string; view?: string; customer?: string; status?: string; own: boolean; customers: SelectOption[]; statuses: SelectOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const apply = (patch: { customer?: string; status?: string; own?: boolean }) => {
    const next = { customer, status, own, ...patch };
    const p = new URLSearchParams({ month });
    if (next.customer) p.set("customer", next.customer);
    if (next.status) p.set("status", next.status);
    if (next.own) p.set("own", "1");
    if (view) p.set("view", view);
    startTransition(() => router.replace(`${pathname}?${p.toString()}`, { scroll: false }));
  };

  return (
    <div className="flex flex-wrap items-center gap-item" aria-busy={pending}>
      <Select size="sm" aria-label="Customer" className="w-52" value={customer ?? ""} options={[{ value: "", label: "All customers" }, ...customers]} onChange={(v) => apply({ customer: v })} />
      <Select size="sm" aria-label="Status" className="w-48" value={status ?? ""} options={[{ value: "", label: "Any status" }, ...statuses]} onChange={(v) => apply({ status: v })} />
      <Switch isSelected={own} onChange={(v) => apply({ own: v })} className="text-base">
        TranTech&apos;s own closures
      </Switch>
    </div>
  );
}
