"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function SettingsNav({ admin }: { admin: boolean }) {
  const pathname = usePathname();
  const tabs = [
    { href: "/app/settings", label: "General" },
    ...(admin
      ? [
          { href: "/app/settings/staff", label: "Staff" },
          { href: "/app/settings/email", label: "Email" },
          { href: "/app/settings/audit", label: "Audit log" },
          { href: "/app/settings/jobs", label: "Scheduled jobs" },
        ]
      : []),
  ];
  return (
    <nav aria-label="Settings" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={cx("-mb-px shrink-0 border-b-2 px-3 py-2 text-[13px] transition-colors", active ? "border-brand font-medium text-ink" : "border-transparent text-muted hover:text-ink")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
