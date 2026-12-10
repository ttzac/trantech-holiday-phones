"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/utils/cx";

export function SettingsNav({ admin, className }: { admin: boolean; className?: string }) {
  const pathname = usePathname();
  const tabs = [
    { href: "/app/settings", label: "General" },
    ...(admin
      ? [
          { href: "/app/settings/staff", label: "Staff" },
          { href: "/app/settings/email", label: "Email" },
          { href: "/app/settings/email-templates", label: "Email designs" },
          { href: "/app/settings/audit", label: "Audit log" },
          { href: "/app/settings/jobs", label: "Scheduled jobs" },
        ]
      : []),
  ];
  return (
    <nav aria-label="Settings" className={cx("flex gap-6 overflow-x-auto", className)}>
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={cx("relative -mb-px flex h-10 shrink-0 items-center gap-2 border-b-2 text-base font-medium", active ? "border-fg text-fg" : "border-transparent text-fg-secondary hover:text-fg")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
