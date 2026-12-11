import type { ReactNode } from "react";
import type { HolidayOption, TradingDay } from "@/lib/portal/presets";
import type { ArrangementStatus } from "@/lib/portal/request-types";
import type { Draft } from "@/lib/portal/schema";

/** Views of the signed-in portal. The URL mirrors it as ?view= (calendar is the default). */
export type PortalView = "calendar" | "plan" | "requests" | "history" | "help";

/** What the customer has picked on the calendar. Dates are "YYYY-MM-DD" in the client's timezone; ranges are inclusive and start <= end. */
export type CalendarSelection =
  | { kind: "none" }
  | { kind: "date"; date: string }
  | { kind: "range"; start: string; end: string }
  | { kind: "holiday"; date: string; holidayId: string }
  | { kind: "arrangement"; periodId: string; date: string };

/** The request this session belongs to, as the details panel and header need it. */
export type RequestMeta = {
  reference: string;
  responseStatus: string;
  implementationStatus: string;
  submittedAt: string | null;
  revisionNumber: number | null;
  /** True when the live draft differs from the last submission (or nothing was ever submitted). */
  hasUnsentChanges: boolean;
};

export type WorkspaceData = {
  businessName: string;
  timezone: string;
  tzLabel: string;
  today: string;
  holidays: HolidayOption[];
  tradingHours: TradingDay[];
  draft: Draft;
  /** Status of each arrangement (by Period.id) derived from real request state. See calendar-model.arrangementStatuses. */
  statuses: Record<string, ArrangementStatus>;
  request: RequestMeta;
};

/** Props the shell (desktop sidebar + header + optional right panel, mobile header + bottom nav) takes. */
export type AppShellProps = {
  businessName: string;
  support: { supportEmail: string; supportPhone: string; companyName: string };
  view: PortalView;
  onViewChange: (v: PortalView) => void;
  /** Compact page title in the header, e.g. "Calendar". */
  title: string;
  /** Short grey context after the title, e.g. the timezone. Optional. */
  subtitle?: string;
  /** Header's right side. Holds the single obvious primary action ("Add arrangements"). */
  actions?: ReactNode;
  /** Persistent right-hand details panel on desktop (>= lg). Omit for views without one. */
  panel?: ReactNode;
  children: ReactNode;
};
