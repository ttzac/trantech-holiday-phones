/**
 * The portal tour: plain-English steps that point at the real controls (found by `data-tour-id`, never CSS selectors).
 * Changing the wording or the order is safe. Bump TOUR_VERSION only when the tour changes enough that
 * the saved state should be understood differently; a customer who finished or skipped is never re-shown it.
 */
export const TOUR_VERSION = 1;

export type StepId = "overview" | "dates" | "calls" | "review" | "hours" | "greeting" | "amend";
export type IllustrationKind = "calendar" | "calls" | "greeting" | "done";

export type TourStep = {
  id: StepId;
  title: string;
  body: string;
  /** `data-tour-id` values to try in order; the first one that is on screen is highlighted. None on screen: the card sits in the middle. */
  targets: string[];
  illustration: IllustrationKind;
  /** A calendar view step: the tour switches to the calendar first. */
  view?: "calendar" | "requests";
};

export const STEPS: Record<StepId, TourStep> = {
  overview: {
    id: "overview",
    title: "Your holiday calendar",
    body: "Select a date to plan a change, or select an arrangement to see its instructions and status.",
    targets: ["calendar"],
    illustration: "calendar",
    view: "calendar",
  },
  dates: {
    id: "dates",
    title: "Choose your dates",
    body: "Select the first day you want to change. Set the end date in the form, or drag across days on the calendar.",
    targets: ["calendar"],
    illustration: "calendar",
    view: "calendar",
  },
  calls: {
    id: "calls",
    title: "Choose how to handle calls",
    body: "After choosing your dates, select how calls should be handled. You can forward calls, take voicemail or give callers a holiday message.",
    targets: ["add"],
    illustration: "calls",
    view: "calendar",
  },
  review: {
    id: "review",
    title: "Review and submit",
    body: "The final step shows your dates and call instructions together. Check them, then choose Submit request to send them to TranTech for review.",
    targets: ["add"],
    illustration: "done",
    view: "calendar",
  },
  // Not part of the first tour. Reached from "Help and support" for people who want one thing explained.
  hours: {
    id: "hours",
    title: "Change your opening hours",
    body: "Choose Add arrangement and select the option for different opening hours. Enter the times you will open and close.",
    targets: ["add"],
    illustration: "calendar",
    view: "calendar",
  },
  greeting: {
    id: "greeting",
    title: "Set up a holiday greeting",
    body: "Choose a call option that plays a message. You can then review the suggested wording or provide your own greeting.",
    targets: ["add"],
    illustration: "greeting",
    view: "calendar",
  },
  amend: {
    id: "amend",
    title: "Change a submitted request",
    body: "Select your arrangement on the calendar to see its details and available changes. Submit your updated request so TranTech can review it.",
    targets: ["calendar"],
    illustration: "done",
    view: "calendar",
  },
};

/** The first tour, in order. Four steps at most. */
export const MAIN_TOUR: StepId[] = ["overview", "dates", "calls", "review"];

/** Questions people ask, each answered by one step of the tour. */
export const HELP_TOPICS: { label: string; step: StepId }[] = [
  { label: "Selecting holiday dates", step: "dates" },
  { label: "Changing opening hours", step: "hours" },
  { label: "Setting up a holiday greeting", step: "greeting" },
  { label: "Managing incoming calls", step: "calls" },
  { label: "Reviewing your arrangements", step: "review" },
  { label: "Changing something you've already sent", step: "amend" },
];

