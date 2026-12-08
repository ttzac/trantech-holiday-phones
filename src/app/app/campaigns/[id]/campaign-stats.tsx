"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, BadgeCheck, CheckCircle2, ClipboardCheck, Clock, Eye, MailCheck, Send, Users, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

type Tone = "accent" | "info" | "success" | "warning" | "neutral";

const chip: Record<Tone, string> = {
  accent: "bg-accent-soft text-accent-text",
  info: "bg-info-soft text-info-text",
  success: "bg-success-soft text-success-text",
  warning: "bg-warning-soft text-warning-text",
  neutral: "bg-neutral-soft text-neutral-text",
};
const bar: Record<Tone, string> = { accent: "bg-accent", info: "bg-info", success: "bg-success", warning: "bg-warning", neutral: "bg-fg-muted" };

export interface CampaignStatsData {
  total: number;
  sent: number;
  failedDeliveries: number;
  interacted: number;
  passiveOnly: number;
  outstanding: number;
  overdue: number;
  drafts: number;
  responded: number;
  normal: number;
  awaitingReview: number;
  awaitingClarification: number;
  readyToConfigure: number;
  configured: number;
  verified: number;
  completed: number;
}

type Tile = { key: string; label: string; value: number; hint?: string; icon: LucideIcon; tone: Tone; href?: string; ofTotal?: boolean };

function Section({ title, tiles, total, start }: { title: string; tiles: Tile[]; total: number; start: number }) {
  return (
    <section aria-label={title} className="flex flex-col gap-item">
      <h2 className="text-label text-fg-muted">{title}</h2>
      <div className="grid grid-cols-2 gap-item lg:grid-cols-4">
        {tiles.map((t, i) => (
          <StatTile key={t.key} tile={t} total={total} index={start + i} />
        ))}
      </div>
    </section>
  );
}

function StatTile({ tile: t, total, index }: { tile: Tile; total: number; index: number }) {
  const reduce = useReducedMotion();
  const Icon = t.icon;
  const pct = t.ofTotal && total > 0 ? Math.min(100, (t.value / total) * 100) : 0;
  const body: ReactNode = (
    <>
      <div className="flex items-center justify-between">
        <span className={cx("inline-flex size-9 items-center justify-center rounded-md transition-transform duration-200 group-hover:scale-105 [&_svg]:size-4.5", chip[t.tone])}>
          <Icon aria-hidden />
        </span>
        {t.href ? <ArrowUpRight aria-hidden className="size-4 text-fg-disabled transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-fg" /> : null}
      </div>
      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="text-metric tabular text-fg">{t.value}</span>
        {t.ofTotal && total > 0 && <span className="text-sm tabular text-fg-muted">of {total}</span>}
      </div>
      <div className="mt-1 text-base font-medium text-fg-secondary">{t.label}</div>
      {t.ofTotal ? (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-active" aria-hidden>
          <motion.div
            className={cx("h-full origin-left rounded-full", bar[t.tone])}
            style={{ width: `${pct}%` }}
            initial={reduce ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: reduce ? 0 : 0.7, delay: reduce ? 0 : 0.15 + index * 0.04, ease: [0.32, 0.72, 0, 1] }}
          />
        </div>
      ) : (
        <div className="mt-3 h-1" aria-hidden />
      )}
      <div className="mt-2 min-h-4 text-sm text-fg-muted">{t.hint ?? " "}</div>
    </>
  );
  const cls = "group relative flex flex-col rounded-lg border border-line bg-surface p-4 outline-none transition-[transform,box-shadow,border-color] duration-200";
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.35, delay: reduce ? 0 : index * 0.04, ease: [0.32, 0.72, 0, 1] }}
    >
      {t.href ? (
        <Link href={t.href} className={cx(cls, "h-full hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card focus-visible:shadow-focus")}>
          {body}
        </Link>
      ) : (
        <div className={cx(cls, "h-full")}>{body}</div>
      )}
    </motion.div>
  );
}

export function CampaignStats({ campaignId, s }: { campaignId: string; s: CampaignStatsData }) {
  const outreach: Tile[] = [
    { key: "clients", label: "Clients", value: s.total, icon: Users, tone: "neutral" },
    { key: "sent", label: "Invites sent", value: s.sent, icon: Send, tone: "accent", ofTotal: true, hint: s.failedDeliveries ? `${s.failedDeliveries} failed` : undefined },
    { key: "opened", label: "Opened", value: s.interacted, icon: Eye, tone: "info", ofTotal: true, hint: s.passiveOnly ? `${s.passiveOnly} link scans only` : undefined },
    { key: "outstanding", label: "Outstanding", value: s.outstanding, icon: Clock, tone: s.overdue ? "warning" : "neutral", ofTotal: true, hint: s.overdue ? `${s.overdue} overdue` : s.drafts ? `${s.drafts} in progress` : undefined },
  ];
  const progress: Tile[] = [
    { key: "responded", label: "Responded", value: s.responded, icon: MailCheck, tone: "success", ofTotal: true, hint: s.normal ? `${s.normal} open as normal` : undefined },
    { key: "review", label: "To review", value: s.awaitingReview, icon: ClipboardCheck, tone: "warning", href: `/app/requests?view=review&campaign=${campaignId}`, hint: s.awaitingClarification ? `${s.awaitingClarification} need client` : undefined },
    { key: "configure", label: "To configure", value: s.readyToConfigure, icon: Wrench, tone: "accent", href: `/app/requests?view=ready&campaign=${campaignId}`, hint: s.configured ? `${s.configured} awaiting verify` : undefined },
    { key: "done", label: "Done", value: s.completed + s.verified, icon: s.verified ? BadgeCheck : CheckCircle2, tone: "success", ofTotal: true, hint: s.verified ? `${s.verified} verified, not closed` : undefined },
  ];
  return (
    <div className="mb-6 flex flex-col gap-group">
      <Section title="Outreach" tiles={outreach} total={s.total} start={0} />
      <Section title="Progress" tiles={progress} total={s.total} start={4} />
    </div>
  );
}
