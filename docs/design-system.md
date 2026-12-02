# Design system

Goal: calm, precise and obviously TranTech — closer to Linear/Stripe than to a template dashboard. Principles adapted from the open-source **unslop** skill by Damir Sokolovsky (github.com/heydamir/unslop, CC BY 4.0): quiet chrome, richness only in the content that matters, a direction derived from the product, and a checklist against "AI slop" patterns. The skill itself was reviewed but not installed (it runs third-party scripts); its rules are applied here by hand.

## Direction

- **Product:** a scheduling desk for phone changes. Dates, times and exact wording are the content.
- **Character:** dependable, exact, unhurried.
- **World:** TranTech navy ink on cool paper, with TranTech cyan as a signal colour.
- **Moments:** the plain-English closure summary ("Closed from Thu 23 Dec at 5 pm until Mon 3 Jan at 8:30 am"), the greeting preview, the confirmation reference.
- **Signature detail:** the official logo, and status shown as quiet text with a dot rather than pills.

## Tokens (`src/app/globals.css` → Tailwind `@theme`)

| Token | Value | Use |
|---|---|---|
| `canvas` / `surface` / `sunken` | #f5f6f9 / #fff / #eef0f5 | page / panels / wells |
| `ink` / `ink-2` / `muted` / `subtle` | #0c0e29 … #868baa | text hierarchy (4 steps, no more) |
| `line` / `line-strong` | 9% / 16% ink | hairlines, control borders |
| `brand` | #171b60 (TranTech navy) | primary buttons, selected state |
| `accent` | #00b5ef (TranTech cyan) | focus ring, progress, logo only — a few % of any screen |
| `accent-ink` | #00739e | links (AA on white) |
| `success`/`warning`/`danger` + `-soft` | | status text and notices |
| radius | control 8 · card 12 · panel 14 | |
| shadow | hairline · raised · overlay | at most one per surface |
| motion | `cubic-bezier(0.22,1,0.36,1)` in, `cubic-bezier(0.4,0,1,1)` out; 150 ms hover, 180 ms fade, 320 ms rise, 280 ms drawer (200 ms out), `pop-in`/`pop-out` 200/140 ms for overlays, `settle` 220 ms for a picked day, `page` 260 ms when switching staff sections, `fill` 700 ms for progress bars, `appear` (240 ms fade after a 120 ms delay) for loading placeholders | reduced-motion respected |

Type: Geist Sans (UI), Geist Mono (references, Maxo IDs), Montserrat only inside the logo. Weights 400/500/600 only. Staff UI body 13–14 px, page titles 22 px. Client portal body 15–16 px, titles 26–28 px. Numbers use tabular figures. Spacing on the 4 px grid.

## Components (`src/components/ui`)

`Button`/`LinkButton`/`buttonClass(variant, size)` — primary (navy), secondary (outlined), ghost, danger. One primary action per area.
`Panel` (title, description, actions, flush), `PageHeader` (title, description, back link, actions), `Field` (label, hint, error, optional), `.control` (inputs/selects/textareas), `.choice` (large radio/checkbox rows), `Status` (dot + text), `Notice` (info/warning/danger/success), `DescriptionList`, `Stat`, `Empty`.
Client components: `SubmitButton` (pending state from the form), `CopyButton`; staff: `ActionForm` (server action + inline result).

### Interactive controls (React Aria)

Composite controls are built on [React Aria Components](https://react-spectrum.adobe.com/react-aria/) (Adobe, unstyled): it supplies keyboard, focus, screen-reader and localisation behaviour; our tokens supply every pixel. Don't use native `<input type="date">` or `<select>` — the operating system's pop-ups ignore the design system.

- `DatePicker` (`ui/date-picker.tsx`) — segmented dd/mm/yyyy field plus a Monday-first month calendar that slides between months. ISO strings in and out (`value`/`onChange`, or `name` + `defaultValue` in a server form), `min`/`max`, `marks` to dot days such as public holidays. Pair with `<Field htmlFor>`; the label names it.
- `Select` (`ui/select.tsx`) — replaces `<select className="control">`. Takes `options`, posts its value through a hidden input when given `name`; `size="sm"` for filter bars.
- `Segmented` (`ui/segmented.tsx`) — two-to-four way switch with a gliding highlight.
- `useGlide` (`ui/glide.ts`) — the FLIP animation behind the sidebar's active item and `Segmented`. React Aria's own `SharedElement`/`SelectionIndicator` get stuck under React StrictMode in development, so use this instead.
- `.control-group` styles a React Aria field like `.control`; `.overlay` is the shared popover surface (enter/exit animation keyed off React Aria's `data-entering`/`data-exiting`).
- Overlays (`Popover`, `Modal`, `Tooltip`) animate out as well as in; React Aria keeps them mounted until the exit animation finishes.

## Loading and navigation

Every staff route has a `loading.tsx` built from `src/components/staff/skeletons.tsx` (`Loading`, `HeaderSkeleton`, `TableSkeleton`, `PanelSkeleton`, `DetailSkeleton`, `FormSkeleton`, `TabsSkeleton`). Pages are rendered per request, so without a `loading.tsx` a click waits for the whole server render with nothing on screen; with one, Next.js prefetches the route shell and switches screens immediately.

- Show the real page title when it's static; only the data area is placeholder. Match the page's real layout so nothing jumps when content arrives.
- Placeholders are flat `sunken` blocks wrapped in `animate-appear`, so a fast response never flashes them. No shimmer or pulsing.
- A new staff route needs its own `loading.tsx` (a parent's would show the wrong shape). The overview lives in the `(overview)` route group so its skeleton doesn't apply to other routes.
- Sidebar links show a cyan edge (`useLinkStatus`) while a navigation is still in flight.

## Rules

- No gradients, glows, glassmorphism, emoji, uppercase tracked labels, pill badges, bouncing/looping animation, `transition-all`, scale-on-hover cards.
- No marketing copy inside the app. Plain Australian English, sentence case, no exclamation marks.
- Every screen answers "what do I do next?" with one primary action.
- Empty states say what will appear and how to make it appear.
- Errors say what happened and what to do; never show stack traces or database messages.
- Mobile first for the client portal (tested at 390 px); staff tables scroll horizontally inside their panel rather than squashing.
- Focus is always visible (2 px cyan ring). All inputs have labels. Status is never colour-only.

## Logo

`src/components/brand/logo.tsx` reproduces the vector symbol published on trantech.com.au (same paths and colour roles: cyan bracket + "TECH", navy bracket + "TRAN"). Don't redraw, recolour or stretch it. Emails use `public/brand/trantech-logo.png` rendered from the same SVG.
