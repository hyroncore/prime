# Operations UI guidelines

This document defines the visual and interaction standards for this web app. It is an implementation guide for this product.

## 1. Product and design intent

The interface supports dispatch staff who need to capture transport requests, price work, match drivers, and understand job progress. Favor operational clarity over decoration.

Use these principles when designing or changing a screen:

1. **Make the next action obvious.** Give each screen a clear title and each work area a primary action. Keep secondary actions visually quieter.
2. **Make operational facts scannable.** Put route, customer, schedule, status, cargo, and quote totals where staff expect them. Keep units and labels close to values.
3. **Prevent avoidable mistakes.** Validate fields where entered, explain what needs correction, and confirm consequential actions such as cancellation.
4. **Show system state.** Loading, empty, success, and error states should be explicit and should not resemble completed work.
5. **Use consistent patterns.** Reuse the established buttons, cards, tables, dialogs, badges, and timeline rather than inventing page-specific controls.
6. **Design for varied use.** Support keyboard operation, readable contrast, zoom, and narrow screens; do not make color the only way to understand a state.

These are product adaptations informed by the public [Uber Base design system overview](https://base.uber.com/6d2425e9f/p/294ab4-base-design-system), [Input & forms guidance](https://base.uber.com/6d2425e9f/p/764ae2-input--forms), [Layout grids guidance](https://base.uber.com/6d2425e9f/p/785d5f-layout-grids), and [Table component guidance](https://base.uber.com/6d2425e9f/p/24d2e9-table). The app uses Coss UI with a neutral zinc palette and an app-specific status history list, plus accessible icon-only theme and row-action controls; it does not copy Uber branding or assets.

## 2. Visual foundations

### Color

Use the saved user theme when available; otherwise start with the operating-system preference. Keep both themes neutral and reserve color for emphasis and meaningful state.

| Role | Current token | Usage |
| --- | --- | --- |
| Page background | `--background` | Quiet canvas behind content |
| Main text | `--foreground` | Headings and primary information |
| Surface | `--card` | Cards, dialogs, and raised work areas |
| Primary action | `--primary` | The single most important action in a region |
| Secondary surface | `--secondary`, `--muted` | Low-emphasis controls and supporting areas |
| Supporting text | `--muted-foreground` | Help text, metadata, and secondary labels |
| Divider and field edge | `--border`, `--input` | Boundaries that structure content without heavy decoration |
| Focus | `--ring` | Visible keyboard focus |
| Destructive | `--destructive` | Errors and irreversible actions |
| Operational states | `--success`, `--info`, `--warning` | Status and feedback, paired with readable text |

The values are declared in `src/index.css`. Prefer semantic tokens for page surfaces, cards, text, borders, and controls; use explicit palette colors only for lifecycle states and feedback, with a verified dark-theme treatment. Keep forms, table cards, table headers, and table rows on the card surface (white in the light theme); reserve muted surfaces for supporting callouts and controls. Avoid fixed light-only colors in application pages. Maintain adequate text and control contrast; verify contrast when changing token values.

**Theme behavior**

- Provide a compact header control that switches between light and dark themes.
- Respect the operating-system preference until the user chooses a theme, then persist that choice.
- Keep the theme control icon-only, with an accessible name and tooltip describing the action. Use an accessible three-dot trigger for row action menus.
- Define theme surfaces and semantic colors in `src/index.css`; use the semantic tokens throughout every page and shared layout so changing themes updates all screens consistently.

**Status communication**

- Show a readable status label with every status color.
- Use the lifecycle mapping: New and Cancelled are neutral; Quoted is primary; Assigned is secondary; Dispatch and pickup/delivery milestones are informational; Delivered is success.
- Do not use status color to indicate unrelated actions or decoration.
- Use destructive styling for an action's risk, not merely because the data is in a negative state.

### Typography

Use Inter Variable for interface text and Geist Mono for numeric and code-like operational data. Keep type hierarchy small and predictable:

| Content | Default treatment |
| --- | --- |
| Page title | 24 px, semibold; increase to 30 px at wider breakpoints |
| Section or card title | 16 px, medium or semibold |
| Body and table content | 14 px, regular |
| Field label and status | 14 px, medium |
| Metadata and helper text | 12 px, regular; use for secondary information only |

Use sentence case for titles and labels. Avoid long blocks of uppercase text; small uppercase overlines may identify a page context, but must not replace the page title. Use `font-mono tabular-nums` for money, counts, weights, distances, rates, and other values that benefit from vertical comparison.

### Spacing, shape, and elevation

- Use the existing Tailwind spacing scale; organize content in consistent 4 px increments.
- Use generous separation between sections and compact spacing within related field groups.
- Use the existing rounded control and card shapes. Avoid introducing a new radius or heavy shadow treatment for a single screen.
- Prefer a subtle border and a white surface to separate cards from the page background. Do not nest cards just to add more outlines.
- Use dividers to distinguish meaningful groups, not between every line of content.
- Animation is optional feedback, never required to understand an action or state.

## 3. Application layout and responsive behavior

- Think of page layout as **columns, gutters, and margins**: align content to columns, keep the gutter consistent between related blocks, and give the page a deliberate outer margin.
- Let related content occupy explicit column spans; allow items that do not fit to wrap naturally at smaller sizes. Keep intrinsic-width items such as status badges and compact controls at their natural width instead of stretching them across a whole grid cell.
- Choose fluid layouts for content that should use the available width, fixed-width areas only for content with a clear size need, and hybrid layouts when both are useful. Position fixed-width areas deliberately so surrounding content still aligns to the page grid.
- Treat breakpoints as changes in available container width. Reflow content at the project's Tailwind breakpoints, and update nested layouts when their own container becomes narrower; do not assume the viewport is always the relevant width.
- Use nested grids for internal card layouts when they help align content with the page. Where nested padding would misalign columns, reduce the inner margins while preserving the outer page alignment.
- Keep the persistent application navigation distinct from page content and preserve its labels at every viewport.
- Start each page with a clear title and concise description; align its primary action with the heading on wider screens.
- Use a consistent content gutter and vertical rhythm across Overview, Requests, Drivers, Customers, Settings, and Request details.
- At narrow widths, stack columns and allow actions to wrap without colliding with labels or values.
- On wider screens, use columns only when the content is meaningfully related. Keep related cards top-aligned and preserve a logical reading order.
- Tables may scroll horizontally when columns cannot fit; never clip critical fields or actions. Keep a useful minimum table width and ensure the horizontal scroll area is discoverable.
- Avoid fixed-width layouts that force horizontal page scrolling. Dialogs must fit the viewport height and keep their content independently scrollable.
- Recheck changes at narrow and wide viewport widths, including long customer names, route locations, phone numbers, and dates.

Base publishes standard and compact grid presets. These values are **reference material, not app requirements**; use the app's Tailwind breakpoints and spacing unless the product deliberately adopts a different grid system.

| Base reference size | Viewport range | Columns | Standard gutter / margin | Compact gutter / margin |
| --- | --- | ---: | --- | --- |
| Default | 0–319 px | 1 | — / 16 px | — / 16 px |
| Small | 320–599 px | 4 | 16 / 16 px | 16 / 16 px |
| Medium | 600–1135 px | 8 | 36 / 36 px | 16 / 24 px |
| Large | 1136 px and up | 12 | 36 / 64 px | 16 / 24 px |

Preserve information and functionality as layouts reflow. Avoid horizontal page scrolling at supported viewport sizes; wide operational tables may use their own scroll container rather than widening the entire page.

## 4. Component standards

Use Coss UI primitives in `src/components/ui/` for buttons, cards, tables, dialogs, menus, fields, and other shared controls. Use the existing button and table examples as references: `src/components/examples/c-button-1.jsx` and `src/components/examples/c-table-4.jsx`. Render request status history as an accessible ordered list with the shared visual treatment; do not retain a parallel component library.

### Buttons and actions

- Use one filled primary button for the main action in a page, dialog, or distinct section.
- Use outline buttons for important secondary actions; use ghost buttons for low-emphasis actions.
- Use destructive treatment for destructive actions and pair it with clear wording and confirmation when the outcome is consequential.
- Use action-led labels such as “New request”, “Save rates”, or “Assign driver”. Avoid ambiguous labels such as “Submit” when a more specific label fits.
- Disable a submitting button while its operation is pending and change its label to communicate progress.
- Restrict icon-only controls to the accessible theme control and three-dot row-action menu triggers; give each an accessible name.

### Forms and fields

- Give every control a visible, programmatically associated label. Put units in the label or adjacent hint (for example, “Weight (tonnes)” and “Amount (LYD)”).
- Group fields by task: customer and route; cargo and schedule; pricing and extra charges; driver and truck details.
- Give each group a short heading and add concise instructions only when they help users enter the right information.
- Keep short operational forms in one straightforward flow. For genuinely lengthy workflows, reveal relevant sections progressively and make progress and navigation clear.
- Use a placeholder only as an example or hint; it never replaces the visible label.
- Prefer a select or other constrained choice control when the available answers are known (such as cargo type or eligible driver). Use free text for genuinely open-ended information such as locations or notes.
- Match the input type to the data. Use numeric inputs for measurable quantities, appropriate date/time controls for schedules, and suitable autocomplete hints for contact name, email, phone, and organization fields.
- Mark required fields with native required behavior and explain optional fields when their omission may be unclear.
- Set valid ranges and steps for numeric or date/time data. Preserve decimal precision appropriate to the business value.
- Validate required values, ranges, length, and data type. Give feedback near the affected field or group, identify how to correct the problem, and keep the user's entries when a recoverable save fails.
- Avoid interrupting users with premature errors while they are still entering a value. Validate on submission and, where useful, after the user leaves a field; clear or update an error once the value is corrected.
- Keep form submission available when fields are invalid so users can discover what needs attention; show clear inline validation rather than using a disabled button as the only explanation. Disable submission only while a save is actually in progress to prevent duplicate requests, and make that pending state visible.
- Report save success and failure in a visible status message; use an alert role for errors that require immediate attention.
- Preserve values when the user temporarily moves into a related task, such as adding a customer from the request form. For a future long or multi-step workflow, consider saving a recoverable draft; do not add persistent draft storage to short forms unless the product requires it.

### Cards and grouped information

- Give each card one purpose and a concise title; add a short description only when it clarifies the task or content.
- Keep card headers, body padding, and footers consistent with the shared Card wrapper.
- Place key information first. Use labels above values for detail views and align related values into a simple grid where space allows.
- Avoid repeating the same title or explanatory sentence in the page heading and card header.
- On request details, maintain the established order: route summary; shipment/customer/assigned-resource details and quote history; full-width status history.

### Tables

- Use semantic tables for compact operational data with clear row and column relationships. For larger result sets, provide pagination; introduce richer data-table behavior only when the workflow needs it.
- Let columns size to their content within the available container. Keep headers visible for operational tables so users can identify each value; use short, stable labels.
- Keep operational tables compact: use a 36 px header and about 8 px vertical cell padding. Use larger rows only when additional content or touch interaction requires it.
- Vertically align related cell content consistently. Align descriptive text left and numeric values right; use tabular numerals for comparable quantities.
- Prefer subtle horizontal row dividers. Add vertical dividers or zebra striping only when they improve comparison in a specific dense table; do not decorate every table by default.
- Align table edges with the surrounding card or section. Use flush margins when the table is part of that container, rather than adding arbitrary nested padding.
- Use the shared `CardFrame` treatment for table-led cards, and keep the standard `Table` variant unless a workflow specifically needs a different row treatment.
- Give table headers a quiet surface distinction and use the frame header for section title, record count, and any directly related control.
- Reuse consistent cell patterns for route/customer summaries, dates, status badges, numeric values, and row actions.
- Choose wrapping or truncation by content: preserve key operational details, wrap long notes where useful, and truncate only when the full value remains discoverable.
- Add sorting when staff need to compare or find records by a column, and expose the active sort accessibly. Add row selection only when it supports a real bulk action.
- Use a descriptive section title and, when useful, a concise record count or filter.
- Keep column labels short and stable.
- Keep row actions in a predictable final column and give each action control a specific accessible name, such as including the route in the label.
- Use a readable empty state when there are no records. Do not render an empty table as though loading failed.
- Preserve access to all columns on small screens through a horizontally scrollable table container.

### Status badges and history

- Use the shared status badge for canonical request states; do not invent alternate spellings or colors for the same state.
- Keep status badges compact and softly tinted with readable foregrounds and subtle borders. Follow lifecycle semantics: blue for new, violet for quoted, indigo for assigned, amber/orange for dispatch and pickup, cyan/teal for transit and delivery arrival, green for delivered, and red for cancelled.
- Make status readable as text and keep the status visible near the request's route or identity.
- Use an accessible ordered list for chronological status events. Include a human-readable date/time and useful event context when available.
- Keep event order consistent and never infer or fabricate events that the API did not return.

### Forms and dialogs

- Use dedicated pages for creating requests, drivers, and customers. Give each page one clear title, concise context, a back/cancel action, and a single primary submit action.
- Keep creation forms focused and readable within a centered content width. Group related fields, use shared form controls, and keep submission errors and pending states visible without losing entered values.
- When a request form needs a customer that does not exist yet, open the customer page as a related task and return to request creation after the customer is saved.
- Use the shared `Modal` adapter backed by Coss UI Dialog primitives for assignment, dispatch-message, and other brief interactions that do not need a full page.
- Give each dialog a specific title and a short description when it helps users understand the task or scope.
- Keep the header and action footer visible while the dialog body scrolls.
- Support keyboard navigation, Escape dismissal, visible focus, and focus returning to the invoking control.
- Keep dialogs narrow for simple forms; use the wide variant only when the content benefits from additional width.
- Surface submission errors in the dialog and preserve user input when possible.
- Return to the originating page after a related task completes or is cancelled.

## 5. Operational patterns

### Request lifecycle

Use the API's canonical lifecycle labels consistently: New → Quoted → Assigned → Dispatched → Arrived at pickup → Departed pickup → Arrived at delivery → Delivered, with Cancelled as a terminal state. User-facing labels should be concise and readable; do not expose enum names such as `ARRIVED_AT_PICKUP`.

When presenting a request, make these facts easy to locate:

1. Origin, destination, customer, pickup schedule, and current status.
2. Cargo type, cargo weight, round-trip distance, and assigned driver/truck where available.
3. Current quote total and its breakdown; distinguish historical quotes from the current quote.
4. Status history in chronological order.

Do not imply a request has advanced until the server confirms the change. On failure, explain that the operation did not complete and retain enough context for the user to retry safely.

### Pricing and quantities

- Display currency as LYD and format monetary amounts to two decimal places.
- Keep the quote total visually distinct from its components.
- Show the rate inputs or formula in context when it helps explain a quote; do not hide loading or extra charges inside an unexplained total.
- Clearly distinguish editable settings for future quotes from immutable saved quote snapshots.
- Always show quantity units with values: tonnes, kilometres, LYD, or the applicable rate basis.

### Feedback and empty states

- **Loading:** say what is loading; avoid showing a success-shaped empty result before data arrives.
- **Empty:** explain why the area is empty and offer the relevant next action when the user has permission to take it.
- **Success:** confirm the completed action in plain language and clarify downstream effects when relevant.
- **Error:** state what failed and what the user can do next. Do not silently swallow errors or replace them with fake data.
- **Confirmation:** use clear consequence-focused wording for cancellation or other irreversible actions.

## 6. Accessibility and content

- Use semantic headings in order and native buttons, links, forms, tables, and dialog semantics.
- Ensure all interactive controls work with a keyboard and have a visible focus indicator.
- Keep focus order aligned with visual and task order; dialogs must manage focus and restore it on close.
- Associate labels and descriptions with form controls. Announce asynchronous success/error feedback with status or alert semantics as appropriate.
- Pair color with text, shape, or explicit labels. Do not communicate status, requiredness, or errors by color alone.
- Maintain readable contrast and do not shrink essential text to fit. Support zoom and text wrapping for long operational data.
- Write direct, neutral, task-focused copy. Prefer concrete verbs and explain specialized terms where dispatch staff may need them.
- Format request schedules, quote timestamps, and status history in Africa/Tripoli time; include the timezone abbreviation so dispatch times are unambiguous.
- Keep entered operational data private to its intended context; avoid unnecessary duplication of personal contact information.

## 7. Implementation and review checklist

Before merging a UI change, check:

- [ ] The screen has one clear purpose, page title, and primary action.
- [ ] Existing shared components and semantic color tokens are reused.
- [ ] Labels, units, statuses, and currency are explicit.
- [ ] Loading, empty, error, and success states are intentional.
- [ ] Destructive actions communicate their consequence and require confirmation where appropriate.
- [ ] Keyboard focus, labels, dialog behavior, and status announcements work.
- [ ] Tables and cards remain usable on narrow screens and with long values.
- [ ] The page remains visually consistent with the light/dark zinc and Coss UI direction; icon-only controls are limited to the theme control and labeled row-action menus.

## 8. Source of truth

- Theme tokens and global typography: `src/index.css`
- Shared Coss UI primitives: `src/components/ui/`
- Button and table examples: `src/components/examples/`
- Request details layout: `src/components/RequestDetailsPage.jsx`
- Forms and operational dialogs: `src/components/Forms.jsx`
- Navigation, overview, and data tables: `src/App.jsx`
- Public design-system reference: [Base design system](https://base.uber.com/6d2425e9f/p/294ab4-base-design-system)
- Form-design reference: [Input & forms](https://base.uber.com/6d2425e9f/p/764ae2-input--forms)
- Layout-grid reference: [Layout grids](https://base.uber.com/6d2425e9f/p/785d5f-layout-grids)
- Table-component reference: [Table](https://base.uber.com/6d2425e9f/p/24d2e9-table)

This file documents project conventions and implementation choices. If a future product decision changes the palette, icon policy, component library, or operational workflows, update these guidelines and the corresponding shared components together.
