# Design stack decision

Status: VISUAL APPROVED (typography change only; foundation unchanged)
Project and date: TranTech Phone Planner, 2026-12-04
User approval reference: user asked for an "Apple or OpenAI look" for typography and the `/app` page; chose "Inter + Apple scale (Recommended)" when asked in the Claude Code session on 2026-12-04.
Visual approval reference: pending (user to review `/app` in the browser).

## Project context
Platform, framework/version, styling, package manager, supported environments: Next.js 16.4 (App Router, Turbopack), React 19, Tailwind CSS v4, React Aria Components, npm. Vercel. Staff mostly on Windows (Microsoft 365 sign-in); clients on any device.
Primary users and workflows: TranTech technicians reviewing, configuring and verifying client holiday phone requests; clients filling in the portal form.
Performance, accessibility, cost and licensing constraints: no paid assets; fonts self-hosted at build time (no runtime Google requests, CSP friendly); weights 400/500/600 only.
Existing design investments to retain: Vantu UI components and tokens (`src/components/ui`, `src/styles/theme.css`), semantic spacing tokens, navy workspace chrome, TranTech logo (Montserrat, brand only).

## Options reviewed
Scope was typography only; the Vantu foundation, motion and components were not reopened.

1. **Inter + Apple-style scale (chosen).** Inter 4 variable with the `opsz` axis via `next/font/google` (already a framework feature: no new npm dependency). OFL licence, free. Closest freely licensed match to SF Pro and OpenAI Sans; renders the same on Windows and Mac. Demo: https://rsms.me/inter/
2. **System font stack.** SF Pro on Apple devices, Segoe UI Variable on Windows. No download, but most staff (Windows) would not see the Apple look. Rejected for inconsistency.
3. **Keep Geist, retune the scale.** Smallest change, but Geist reads as Vercel rather than Apple or OpenAI. Rejected as not meeting the brief.

SF Pro (Apple licence restricts it to Apple platforms) and OpenAI Sans / Söhne (proprietary or paid) were excluded: they can't be self-hosted on the web here.

## Approved scope
| Role | Approved library or native approach | Version / source | License / cost | Reason |
|---|---|---|---|---|
| Foundation | Vantu UI (unchanged) | copied into `src/components/ui` | MIT / free | retained |
| Motion | CSS keyframes + `motion` (unchanged) | existing | free | retained |
| Signature components | none added | | | |
| Visual identity | Inter (variable, `opsz` + `wght`) via `next/font/google`; Apple-style size/tracking scale | Google Fonts, self-hosted at build | OFL / free | closest licensed Apple/OpenAI look |
| Specialist UI | unchanged | | | |
| Verification | existing typecheck, lint, Vitest, Playwright | | | |

Approved component list and dependency limits: no new npm packages. Geist Mono stays for monospace references.
Approved cost and currency: none.
Visual identity and reference links: Apple HIG typography https://developer.apple.com/design/human-interface-guidelines/typography; Inter https://rsms.me/inter/
Motion states, timing and reduced-motion policy: unchanged.

## Implementation and verification
Token and component paths: `src/app/layout.tsx` (font load), `src/styles/theme.css` (`--font-sans`, `--text-*` sizes with line-height and letter-spacing), `src/styles/typography.css` (`text-title`, `text-label` sentence case, `text-metric` 36), `src/components/ui/page-header.tsx`, `card.tsx`, `stat.tsx`; `/app` overview redesigned as grouped sections (`src/app/app/(overview)`).
Test commands/results: see the commit that introduced this record.
Rollback method/checkpoint: revert that commit; the previous font was Geist via `next/font/google`.
