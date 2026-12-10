import type { HolidayOption, TradingDay } from "@/lib/portal/presets";

export type Template = { id: string; name: string; callOption: string; body: string; isDefault: boolean };

/** Everything the portal needs to know about the client and campaign, loaded once by the server page. */
export type FlowCtx = {
  businessName: string;
  timezone: string;
  today: string;
  campaign: { name: string; kind: string; periodStart: string; periodEnd: string; responseDeadline: string | null; introMessage: string; holidayPhrase: string; defaultTemplateId: string | null };
  locations: { id: string; name: string; timezone: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[]; locationId: string | null }[];
  holidays: HolidayOption[];
  templates: Template[];
  previousGreeting: { greetingText: string; campaignName: string } | null;
  tradingHours: TradingDay[];
  emailEnabled: boolean;
  /** The verified contact's address: where confirmations go. */
  confirmEmail: string | null;
};
