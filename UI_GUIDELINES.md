# UI Design Guidelines

This document defines general visual and interaction standards for user interfaces. Adapt the guidance to the product while keeping established behavior and design decisions consistent.

## 1. Design principles

1. **Make the next action obvious.** Give each screen a clear purpose and each work area an understandable primary action. Keep secondary actions visually quieter.
2. **Make information scannable.** Group related details, keep labels close to values, and establish a clear reading order.
3. **Prevent avoidable mistakes.** Validate input, explain how to correct issues, and confirm consequential actions.
4. **Show system state.** Make loading, empty, success, and error states explicit; do not make incomplete work look finished.
5. **Use consistent patterns.** Reuse established components and interaction patterns instead of creating one-off controls.
6. **Design for varied use.** Support keyboard operation, readable contrast, zoom, and narrow screens. Never rely on color alone to communicate meaning.
7. **Use no images or icons by default.** Do not add images, illustrations, or icons unless the user explicitly requests them.

## 2. Visual foundations

### Color and themes

- Use semantic color roles for page backgrounds, surfaces, text, borders, focus, primary actions, and feedback.
- Keep the palette restrained. Reserve stronger colors for emphasis and meaningful states.
- Support light and dark themes when the product requires them. Use the user's saved preference when available; otherwise respect the operating-system preference.
- Ensure all theme variants maintain readable text and control contrast.
- Pair every status color with a readable label or other non-color cue.
- Use destructive styling to communicate an action's risk, not merely a negative data state.

### Typography

- Use a small, predictable type scale and preserve a clear hierarchy.
- Use sentence case for titles and labels. Avoid long blocks of uppercase text.
- Keep supporting text visually secondary without making essential information hard to read.
- Use tabular numerals for values that benefit from vertical comparison, such as amounts, counts, and measurements.
- Do not shrink essential text to fit. Allow text to wrap when needed.

| Content | Suggested treatment |
| --- | --- |
| Page title | 24 px, semibold; increase at wider breakpoints when appropriate |
| Section or card title | 16 px, medium or semibold |
| Body and table content | 14 px, regular |
| Field label | 14 px, medium |
| Metadata and helper text | 12 px, regular; secondary information only |

### Spacing, shape, and elevation

- Use the established spacing scale and apply it consistently.
- Give sections enough separation; keep related controls compactly grouped.
- Reuse established corner radii, borders, and elevation. Avoid one-off visual treatments.
- Prefer subtle boundaries and surfaces over heavy shadows or nested outlines.
- Use dividers to separate meaningful groups, not every line of content.
- Treat animation as optional feedback, never as the only way to understand a state or action.

## 3. Layout and responsive behavior

- Align content to a consistent grid, with deliberate outer margins and gutters.
- Choose fluid, fixed, or hybrid layouts according to the content; position fixed-width areas so they do not disrupt surrounding alignment.
- Reflow content at the product's established breakpoints. Consider the width of the containing region, not only the viewport.
- Let related content occupy clear column spans. Allow content to wrap naturally on smaller screens.
- Keep compact controls and labels at a useful intrinsic width rather than stretching them unnecessarily.
- Preserve information and functionality as layouts reflow.
- At narrow widths, stack content and allow actions to wrap without colliding with labels or values.
- Use columns on wider screens only when they help communicate a relationship; keep related groups aligned and preserve reading order.
- Tables may scroll horizontally when necessary, but must not cause the entire page to scroll sideways. Keep all important fields and actions accessible.
- Ensure dialogs fit within the viewport and allow their content to scroll independently.
- Check layouts with long names, addresses, identifiers, and dates.

## 4. Component standards

Use the established component library and shared controls. Keep component behavior and appearance consistent across screens.

### Buttons and actions

- Use one visually primary action for each screen, dialog, or distinct work area.
- Use quieter treatments for secondary and low-emphasis actions.
- Use clear, action-led labels. Avoid vague labels when a more specific one fits.
- Give destructive actions clear wording and confirmation when the outcome is consequential.
- Show a visible pending state and prevent duplicate submissions while an operation is in progress.
- If an icon-only control is explicitly requested, give it a clear accessible name.

### Forms and fields

- Give every control a visible, programmatically associated label.
- Keep units and formatting guidance close to the relevant field.
- Group fields by task and add concise instructions only when they help users provide correct information.
- Use placeholders as examples or hints only; never use them instead of labels.
- Prefer constrained choices when the valid options are known; use free text for genuinely open-ended information.
- Match input types to the data and provide suitable autocomplete hints where helpful.
- Clearly indicate required fields. Explain optional fields when their omission may be unclear.
- Set appropriate ranges, steps, and precision for numeric or date/time values.
- Validate required values, ranges, length, and data type. Explain how to fix errors near the affected field or group.
- Avoid premature errors while users are entering a value. Clear or update an error when the value is corrected.
- Keep entered values after recoverable failures.
- Keep submission available when fields are invalid so users can discover what needs attention. Disable it only while a save is in progress.
- Report save success and failure visibly. Use alert semantics for errors requiring immediate attention.

### Cards and grouped information

- Give each card one purpose and a concise title.
- Keep headers, body spacing, and footers consistent with other cards.
- Put the most important information first. Use labels above values where that improves scanning.
- Avoid repeating the same title or explanation in adjacent sections.
- Do not nest cards merely to add more outlines.

### Tables

- Use semantic tables when information has clear row and column relationships.
- Keep column labels short and stable; align text and numeric values consistently.
- Keep headers visible when needed to identify values, and make the active sort state accessible.
- Use pagination or other navigation for large result sets when appropriate.
- Use subtle separators by default; add stronger grouping only when it improves comparison.
- Preserve access to all important columns on small screens with a discoverable horizontal scroll area.
- Choose wrapping or truncation by content. Do not hide important information without a way to discover the full value.
- Add row selection only when it supports a real action.
- Give row actions a predictable location and specific accessible names.
- Show a useful empty state instead of presenting an empty table as an error.

### Dialogs

- Use a dialog for brief tasks that do not need a dedicated screen.
- Give each dialog a specific title and a short description when it clarifies the task.
- Keep important actions reachable while the dialog body scrolls.
- Support keyboard navigation, visible focus, Escape dismissal when appropriate, and focus restoration to the invoking control.
- Keep dialogs appropriately sized for their contents and the viewport.
- Show submission errors in the dialog and preserve user input when possible.

## 5. Feedback and system states

- **Loading:** Indicate what is loading. Do not show a success-shaped empty result before data arrives.
- **Empty:** Explain why the area is empty and offer a relevant next action when available.
- **Success:** Confirm the completed action in plain language and clarify its effects when useful.
- **Error:** State what failed and what the user can do next. Do not silently hide errors or substitute fake data.
- **Confirmation:** Explain the consequence of an irreversible or high-impact action before it proceeds.
- Keep status labels consistent. Do not invent alternate names or colors for the same state.

## 6. Accessibility and content

- Use semantic headings in order and native elements for buttons, links, forms, tables, and dialogs.
- Make all interactive controls keyboard-operable and provide visible focus indicators.
- Keep focus order aligned with the visual and task order. Manage dialog focus and restore it on close.
- Associate labels and descriptions with form controls.
- Announce asynchronous success and error feedback with appropriate status or alert semantics.
- Pair color with text, shape, or explicit labels. Do not communicate status, requiredness, or errors by color alone.
- Maintain readable contrast and support zoom and text wrapping.
- Write direct, neutral, task-focused copy. Explain specialized terms where users may need help.
- Format dates, times, numbers, and measurements consistently and include context or units where needed.
- Show personal or sensitive information only where it is necessary for the task.

## 7. Review checklist

Before completing a UI change, check:

- [ ] The screen has a clear purpose, title, and primary action.
- [ ] Established components, spacing, and semantic colors are reused.
- [ ] Labels, units, and statuses are explicit and consistent.
- [ ] Loading, empty, error, and success states are intentional.
- [ ] Consequential actions communicate their outcome and request confirmation when appropriate.
- [ ] Keyboard access, focus, labels, dialog behavior, and status announcements work.
- [ ] Layouts remain usable on narrow screens and with long values.
- [ ] Text and controls remain readable in every supported theme.

Keep these guidelines aligned with the shared components and theme definitions. Update both when an intentional design decision changes.
