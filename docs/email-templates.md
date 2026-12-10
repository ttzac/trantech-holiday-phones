# Custom email designs

Settings → **Email designs** (administrators only) lets staff replace the look of the eight client-facing emails
(invitation, reminder, holiday heads-up, verification code, technician question, request received, changes received,
set up and checked). Staff, helpdesk and daily-summary emails always use the built-in design.

- **Storage:** `app.email_templates` (one row per kind; `enabled` switches it on/off) and `app.email_template_versions`
  (last 15 saves per kind). Deleting the row ("Back to built-in") returns to the code in `src/lib/email/templates.ts`.
- **Engine:** `src/lib/email/custom.ts`. `{{name}}` inserts an HTML-escaped value; `{{#if name}}…{{/if}}` shows its
  content only when the value is non-empty. Nothing else is interpreted. The same code drives the live preview and real sends.
- **Sending:** `processOutbox` loads enabled templates and calls `renderCustomEmail`; if it returns `null`
  (e.g. a link email with no usable link) the built-in email is rendered instead. A non-empty custom subject replaces the stored one.
- **Safety:** templates are validated on save (unknown variables, required link/code, unbalanced `{{#if}}`, and no
  `<script>`, `<iframe>`, `<form>`, `on…=` handlers or `javascript:` links). The preview frame is sandboxed.
- **Adding a variable:** add it to the kind's list in `TEMPLATE_SPECS`, and make sure `buildVariables` (or the params
  the caller enqueues) supplies it.
- **Workflow:** "Copy prompt for ChatGPT" copies the current HTML plus the rules and variable list; paste the reply back, check, save.
