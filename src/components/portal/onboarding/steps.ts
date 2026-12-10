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
    title: "Everything in one place.",
    body: "Your calendar shows the days you've planned for, and what happens next. Nothing is sent to TranTech until you choose to send it.",
    targets: ["details", "calendar"],
    illustration: "calendar",
    view: "calendar",
  },
  dates: {
    id: "dates",
    title: "Choose your holiday dates.",
    body: "Tap a day, or drag across several, to pick when you'll be closed. You can also use Add for public holidays or different opening hours.",
    targets: ["calendar"],
    illustration: "calendar",
    view: "calendar",
  },
  calls: {
    id: "calls",
    title: "Decide what happens when someone calls.",
    body: "Choose what callers get while you're closed: a greeting, a voicemail, or calls sent to another number. You'll be asked at the review if you haven't yet.",
    targets: ["more-actions", "add"],
    illustration: "calls",
    view: "calendar",
  },
  review: {
    id: "review",
    title: "You're in control.",
    body: "Once you've added your dates, Review and send appears here. You'll check everything first, and nothing goes to TranTech until you choose Send.",
    targets: ["review"],
    illustration: "done",
    view: "calendar",
  },
  // Not part of the first tour. Reached from "Help and support" for people who want one thing explained.
  hours: {
    id: "hours",
    title: "Changing your opening hours.",
    body: "Choose Add, then Different opening hours, to open late or close early on a day. Your usual hours are used as the starting point.",
    targets: ["add"],
    illustration: "calendar",
    view: "calendar",
  },
  greeting: {
    id: "greeting",
    title: "Setting up your phone greeting.",
    body: "The greeting is what callers hear while you're closed. Open the menu and choose Edit greeting. We suggest wording for you, so you can just check it.",
    targets: ["more-actions"],
    illustration: "greeting",
    view: "calendar",
  },
  amend: {
    id: "amend",
    title: "Changing something you've already sent.",
    body: "Change your dates or calls on the calendar, then choose Review and send again. TranTech is told it's a change, and your phones stay as they are until it's done.",
    targets: ["review", "calendar"],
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
