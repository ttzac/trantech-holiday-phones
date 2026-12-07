# Design system

The UI is built on **Vantu UI** (https://vantu-ui.vercel.app): React 19, Tailwind CSS v4 and [React Aria Components](https://react-spectrum.adobe.com/react-aria/). Components are copied into this repo (`src/components/ui`), not installed. Do not mix in any other styling system.

The TranTech logo (`src/components/brand/logo.tsx`) is the only brand asset; it keeps its own colours. Don't redraw, recolour or stretch it.

## Tokens

`src/styles/theme.css` is the Vantu token file, unchanged. Tailwind's default palette is **reset** (`--color-*: initial`), so a colour class that is not in the list below does not exist and renders nothing. Use semantic tokens only, never raw hex, never Tailwind palette names (`slate-500`, `gray-200`, …).

| Group | Tokens |
|---|---|
| Backgrounds | `bg-app` (page), `bg-surface` (white), `bg-subtle`, `bg-muted`, `bg-active`, `bg-inverse` |
| Borders | `border-line`, `border-line-strong`, `border-line-subtle` |
| Text | `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-fg-disabled`, `text-fg-inverse` |
| Accent | `accent`, `accent-hover`, `accent-pressed`, `accent-soft`, `accent-soft-border`, `accent-text`, `accent-light` |
| Status | `success` `warning` `error` `info` — each with `-soft`, `-border`, `-text` (error also `-hover`); `neutral-soft`, `neutral-text` |
| Radius | `rounded-xs` 4, `-sm` 8, `-md` 12, `-lg` 16, `-xl` 20, `-2xl` 24 |
| Shadow | `shadow-button`, `shadow-button-primary`, `shadow-card`, `shadow-popover`, `shadow-focus`, `shadow-focus-error` |
| Type | Inter (variable, optical sizes). `text-xs` 10 · `text-sm` 12 · `text-base` 14 (body, 150% leading) · `text-lg` 16 · `text-xl` 20 · `text-2xl` 24 · `text-3xl` 28 … `text-8xl` 48 — each size carries its own tracking, tighter as it grows; `text-title` (28 semibold, page titles), `text-label` (12 medium, sentence case), `text-metric` (36 numbers), `tabular` |
| Size | `h-topbar` / `w-sidebar` (60 / 288) |

Note the Vantu names: `bg-muted` is a **background** (old `text-muted` meant grey text: use `text-fg-secondary` or `text-fg-muted`). `text-sm` is 12 px and `text-base` is 14 px.

### Typography

The look is Apple / OpenAI: one sans family, quiet hierarchy from size and weight rather than colour or capitals, tight tracking on large text and generous leading on body text. Inter stands in for SF Pro and OpenAI Sans, which can't be licensed for the web (decision in `design/STACK-DECISION.md`). Tracking lives in the `--text-*--letter-spacing` tokens, so never add `tracking-*` classes by hand. Labels are sentence case; don't uppercase text.

Body text is `text-base`; card and list section titles are `text-lg font-semibold` (inside a card) or `text-xl font-semibold` (above a grouped card); page titles use `text-title` (via `PageHeader`); metrics use `text-metric`. React Aria components style their states with data attributes (`data-hovered:`, `data-pressed:`, `data-focus-visible:`, `data-selected:`, `data-invalid:`, `data-disabled:`). Focus is always a 3 px `shadow-focus` ring or an accent border — never remove it. Weights 400/500/600 only. Spacing on the 4 px grid. `cx` from `@/utils/cx` merges class names (tailwind-merge aware).

### Spacing

Gaps encode relationship (Gestalt proximity), so use the semantic spacing tokens (`gap-related`, `mt-item`, `p-group`, …) instead of arbitrary numbers:

| Token | px | Use |
|---|---|---|
| `related` | 4 | a label, its value and its supporting text |
| `item` | 12 | siblings inside one group (fields, rows, buttons) |
| `group` | 24 | distinct groups inside one section; a card header to its body |
| `section` | 48 | independent functional sections |

Separate sections with space, not rules or nested cards. A card is one surface with one border and no shadow; only flush tables/lists get a header divider. Optional content sits behind a disclosure (see `StepReview` in `portal/flow.tsx`), animated with `motion` and instant under `prefers-reduced-motion`.

## Components (`src/components/ui`)

Import from the file, e.g. `import { Button } from "@/components/ui/button"`. There is no barrel file.

| File | Exports | Notes |
|---|---|---|
| `button.tsx` | `Button` | RAC button. `variant` primary / secondary / ghost / danger / neutral / soft / outline / danger-soft / inverse (white, for dark or gradient surfaces such as the overview hero); `size` 2xs 28 · xs 32 · sm 36 · md 40 · lg 44; `leadingIcon`, `trailingIcon`, `iconOnly` (+`aria-label`), `isPending`, `isDisabled`, **`onPress`** (not onClick), `type="submit"`, `form`, `name`, `value`, `formAction`. One primary action per area. |
| `button-link.tsx` | `ButtonLink` | Same look as `Button`, renders a link (`href`). Use for navigation that looks like a button. |
| `link-button.tsx` | `LinkButton` | Inline text link (`tone` gray / black / accent / error, `size`). Use for every in-text link and back link. |
| `submit-button.tsx` | `SubmitButton` | `Button type="submit"` that shows `pendingLabel` while the surrounding `<form action>` runs. Default variant primary. |
| `copy-button.tsx` | `CopyButton` | Copy to clipboard with inline confirmation. |
| `icon-button.tsx` | `IconButton` | Square icon action; `aria-label` required. |
| `input.tsx` | `Input` | RAC text field with `label`, `description`, `errorMessage`, `icon`, `trailing`; takes `name`, `defaultValue`, `value`, `onChange` (value string), `type`, `isRequired`, `isDisabled`, `autoComplete`, `inputMode`, `maxLength`, `pattern`… |
| `textarea.tsx` | `Textarea` | Same props plus `rows`. |
| `select.tsx` | `Select` | `options={[{value,label}]}`, `name` (posts via hidden input), `value`/`defaultValue`, `onChange` (value string), `label`, `errorMessage`, `size="sm"` for filter bars, `isDisabled`, `aria-label`. Empty-string option values are allowed. |
| `date-picker.tsx` | `DatePicker` | ISO strings in and out (`value`/`onChange` or `name` + `defaultValue`), `min`, `max`, `marks` (ISO date → description, dots the day), `label`, `errorMessage`, `isInvalid`, `isRequired`, `aria-label`. |
| `checkbox.tsx` | `Checkbox` | `name`, `value`, `isSelected`/`defaultSelected`, `onChange` (boolean), children = label. |
| `radio.tsx` | `RadioGroup`, `Radio` | `RadioGroup` takes `label`, `name`, `value`/`defaultValue`, `onChange`, `orientation`. |
| `choice-card.tsx` | `ChoiceCardGroup`, `ChoiceCard` | Radio group drawn as large selectable cards (title, description, icon, meta). Use for the big client-portal choices. |
| `switch.tsx` | `Switch` | |
| `field.tsx` | `Label`, `Description`, `ErrorMessage`, `fieldBase` | Building blocks for custom controls. |
| `card.tsx` | `Card`, `CardHeader`, `CardBody`, `CardFooter`, `IconTile` | Single white surface: a header divided from the body (no inner bordered box). |
| `panel.tsx` | `Panel` | `Card` + `CardHeader` + `CardBody` in one call: `title`, `description`, `actions`, `flush` (no body padding, for tables/lists), `className`, `bodyClassName`. |
| `page-header.tsx` | `PageHeader` | `title`, `description`, `actions`, `back={{href,label}}`, `eyebrow` (short muted line above the title, e.g. the date). Every staff page starts with it. |
| `table.tsx` | `TableContainer`, `Table`, `TableHeader`, `Column`, `TableBody`, `Row`, `Cell` | RAC table. Needs `aria-label`; columns need `isRowHeader` on the first. For plain server-rendered data tables you may also use the same classes on a native `<table>` — see "Tables" below. |
| `badge.tsx` | `Badge` | `tone` neutral / accent / info / success / warning / error, `variant` soft / dot / solid / outline, `size` sm / md. |
| `status-badge.tsx` | `StatusBadge` | Takes a `Tone` from `lib/labels.ts` (`danger` → error, `progress` → accent). Replaces the old `Status`. |
| `alert.tsx` | `Alert` | `tone` info / success / warning / error / feature, `size` sm (one line) / md, `title`, children = description, `actions`, `onDismiss`. Replaces the old `Notice` (`danger` → `error`). |
| `empty-state.tsx` | `EmptyState` | `title`, `description` (node), `icon`, `actions`. Replaces the old `Empty`. |
| `description-list.tsx` | `DescriptionList`, `PlainCard` | `items={[{label,value}]}`. |
| `stat.tsx` | `Stat` | Headline number above its label: `label`, `value`, `hint`, `href` (whole stat clickable), `icon`. |
| `tabs.tsx` | `Tabs`, `TabList`, `Tab`, `TabPanel` | Client-side tabs. For route-based filter tabs (links), see "Link tabs". |
| `segmented-control.tsx` | `SegmentedControl` | `options={[{id,label}]}`, `value`, `onChange`, `aria-label`, `size`. |
| `step-indicator.tsx` | `StepIndicator`, `StepperDots` | Numbered steps, `current` zero-based. |
| `progress-bar.tsx` | `ProgressBar` | |
| `modal.tsx` | `Modal`, `DialogTrigger` | `title`, `description`, `footer(close)`, `variant` modal / drawer. |
| `menu.tsx`, `tooltip.tsx`, `breadcrumb.tsx`, `avatar.tsx`, `counter.tsx`, `kbd.tsx`, `divider.tsx`, `spinner.tsx`, `skeleton.tsx`, `nav-item.tsx`, `date-calendar.tsx` | | Straight from Vantu. |

Staff-only helpers: `components/staff/nav.tsx` (`StaffShell`: sidebar, topbar, mobile drawer), `components/staff/skeletons.tsx` (loading screens), `components/staff/action-form.tsx` (`ActionForm`: server action with inline result), `components/staff/auth-card.tsx`. Client portal: `components/portal/shell.tsx`.

### Forms

Every field uses a Vantu component with its own `label` — there is no separate `Field` wrapper and no raw `<input className=…>`. Server forms keep posting by `name`, so server actions are unchanged:

```tsx
<Input label="Business name" name="name" defaultValue={client.name} isRequired />
<Textarea label="Notes" name="notes" rows={3} description="Only staff see this." />
<Select label="State" name="state" options={STATE_OPTIONS} defaultValue="NSW" />
<DatePicker label="Starts" name="periodStart" isRequired />
<Checkbox name="sendNow" value="1">Send invitations now</Checkbox>
```

Show a server-side validation message with `errorMessage`. Group buttons at the bottom with `flex flex-wrap items-center gap-2` and one primary.

### Tables

Staff lists are server-rendered. Use the Vantu table look on a native table inside a `Panel flush` so rows can be plain `<tr>` with links:

- `<TableContainer>` wraps `<table className="w-full border-separate border-spacing-0 text-base">`.
- Header row: `<thead className="bg-subtle">`, `<th className="h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]">`.
- Body: `<td className="border-b border-line-subtle px-3 py-3 text-fg">`, `last:` row without border (`[&:last-child>td]:border-0` on `tr`), hover `hover:bg-subtle`.
- Row links use `LinkButton tone="black"`; numbers use `tabular`.
- Wide tables scroll horizontally inside the card (`TableContainer` handles it).

### Link tabs (filters that are URLs)

Server-rendered filter tabs are links, not RAC tabs. Use `next/link` with the Vantu tab look: container `flex gap-6 border-b border-line`; each tab `relative -mb-px flex h-10 items-center gap-2 border-b-2 text-base font-medium` with `border-fg text-fg` when current and `border-transparent text-fg-secondary hover:text-fg` otherwise; show counts with `Counter`; set `aria-current="page"` on the current one.

### Links

Navigation that looks like a button: `ButtonLink`. Inline text link: `LinkButton`. React Aria links navigate through the Next.js router via `Providers` in the root layout. External and `mailto:`/`tel:` links work the same.

### Colour and status

Status is never colour-only: always a text label (`StatusBadge`, `Badge`, `Alert` title). Danger actions use `Button variant="danger"` or `"danger-soft"`.

### Loading

Every staff route has a `loading.tsx` built from `components/staff/skeletons.tsx` (`Loading`, `HeaderSkeleton`, `TableSkeleton`, `PanelSkeleton`, `DetailSkeleton`, `FormSkeleton`, `TabsSkeleton`, `Bone`). Show the real page title when it is static; only the data area is placeholder; match the page's real layout. A new staff route needs its own `loading.tsx`.

## Rules

- Never invent a component that Vantu already has; copy Vantu's source for new primitives from https://vantu-ui.vercel.app/components/<name> (the "Source" block) into `src/components/ui`.
- No raw hex, no Tailwind palette colours, no arbitrary pixel text sizes (`text-[13px]`), no `var(--radius-*)` / `--shadow-hairline` from the previous system, no `.control`, `.choice`, `.overlay`, `.link`, `.skeleton`, `.kbd` classes (they no longer exist), no `animate-rise/page/appear/fade` (removed).
- No marketing copy inside the app. Plain Australian English, sentence case, no exclamation marks.
- Every screen answers "what do I do next?" with one primary action.
- Empty states say what will appear and how to make it appear. Errors say what happened and what to do; never show stack traces or database messages.
- Mobile first for the client portal (tested at 390 px); staff tables scroll horizontally inside their card rather than squashing.
- All inputs have labels. Don't use native `<input type="date">` or `<select>`.

## Requests workspace

`/app/requests` is a three-panel workspace (navigation · inbox · detail), not a page. It lives in `src/components/staff/workspace/`:

- `layout.tsx` (server, `requireStaff`) mounts `RequestWorkspace`, so the **inbox stays mounted** while the detail pane changes with the URL (`/app/requests/[id]`). Selection, filters (`?view=&q=&campaign=`) and the tab (`?tab=`) are all in the URL, so deep links, refresh and back/forward work. Filter and tab changes use `history.replaceState(null, …)` (pass `null`: Next only syncs `useSearchParams` when the state object is not its own).
- `RequestInbox` loads pages from `GET /api/staff/requests` (staff only, under RLS via `listRequests`), aborts stale fetches, caches loaded pages per filter, and renders through `@tanstack/react-virtual`. Arrow/Home/End/Page keys move focus, Enter opens.
- The detail page (`[id]/page.tsx`) is a server component that builds the panels and hands them to `RequestDetailShell` (tabs, pinned `ContextualActionBar`). **Status is shown once**, from `deriveStatus()` in `lib/staff/workflow.ts`; the action bar comes from `planActions()`. Both only *present* existing backend statuses, and every action is an existing server action guarded by `app.requests_guard`. Add a status → update those two functions too.
- `ClosureSummary` renders a `ClosureView` from `lib/staff/closure.ts` (computed from the revision and the client's timezone; handles one day, several periods, reduced hours, custom, normal and no-change).
- Cancel and reopen live in `RequestOverflowMenu` behind `ConfirmActionDialog`; questions use `ClientQuestionDialog`. Results show as toasts (`useToast`). Motion presets are in `workspace/shared.tsx`; CSS keyframes (`pane-in`, `dialog-in`, …) are in `globals.css` and every duration collapses under `prefers-reduced-motion`.
- Below `lg` the inbox and detail are separate views (back link keeps the filters); the nav is a drawer. From `lg` to `xl` the nav starts collapsed and the list can be hidden.

### Workspace tokens

`theme.css` adds a few tokens beyond Vantu's set, used only by the app chrome and the closure summary: `sidebar`, `sidebar-top`, `sidebar-raised`, `sidebar-hover`, `sidebar-active`, `sidebar-edge`, `sidebar-glow`, `sidebar-line`, `sidebar-fg`, `sidebar-fg-muted`, `sidebar-accent` (ink navigation; hover/active are translucent white tints), `app-wash`, `app-wash-alt`, `app-grid` (the workspace background), `cyan` (highlight), and `closure-from` / `closure-to` (the navy-to-indigo gradient). The sign-in screen (`components/staff/auth-card.tsx`) uses the same gradient. Two utilities in `globals.css` paint the chrome: `bg-sidebar-surface` (ink gradient, top glow, 1px edge highlight; also the mobile drawer) and `bg-workspace` (staff content column only: app grey with a faint indigo/cyan wash and fading dot grid at the top; never on the client portal). The sidebar's active item is one raised pill that slides between items; the mobile drawer uses `nav-drawer-motion`. Staff sign in with Microsoft 365 only; there is no email and password form.
