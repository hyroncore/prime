# Prime — Design & UI Guidelines

UI library: **coss ui** (https://coss.com/ui/docs), built on Base UI and Tailwind CSS v4.
Agent reference: https://coss.com/ui/llms.txt

## 1. Rule

Use coss defaults: components, variants, sizes, color tokens, radius, shadows, spacing. Icons are the exception (section 2).
Do not carry over custom styling from the previous UI, except what section 2 lists.

## 2. Exceptions

**Status badges** use the coss `Badge` with the previous Prime look:

```tsx
<Badge variant="outline" className={`rounded-full ${meta.className}`}>
  {meta.label}
</Badge>
```

- Keep the labels and light/dark color classes from `src/lib/format.ts` (check the real property names there).
- Show statuses only through `StatusBadge`. Add the missing `ARCHIVE` entry.
- All other badges use coss variants as they are.

**Icons:** Phosphor only (https://phosphoricons.com), via `@phosphor-icons/react`.

- No `lucide-react`, other icon libraries or hand-written SVG icons.
- coss source files import `lucide-react`: replace those imports with Phosphor equivalents every time you add a component.
- Use the `regular` weight by default. Mirror directional icons for RTL (the `mirrored` prop).

**Fonts:** IBM Plex Sans Arabic for text, Inter for digits. Self-host IBM Plex Sans Arabic with `@fontsource/ibm-plex-sans-arabic` (only weights 400, 500, 600 and 700 are in use) and self-host Inter limited to digits with `unicode-range`:

```css
@import "@fontsource/ibm-plex-sans-arabic/400.css";
@import "@fontsource/ibm-plex-sans-arabic/500.css";
@import "@fontsource/ibm-plex-sans-arabic/600.css";
@import "@fontsource/ibm-plex-sans-arabic/700.css";

@font-face {
  font-family: "Inter Digits";
  src: url("/fonts/InterVariable.woff2") format("woff2");
  font-weight: 100 900;
  unicode-range: U+0030-0039;
}

@theme inline {
  --font-sans: "Inter Digits", "IBM Plex Sans Arabic", sans-serif;
  --font-heading: var(--font-sans);
  --font-mono: "Inter Digits", ui-monospace, monospace;
}
```

- Keep `"Inter Digits"` first in `--font-sans` so digits stay Inter.
- IBM Plex Sans Arabic has no weight above 700: use `font-bold` instead of `font-black` (and 800/900 weights) in migrated screens.
- Use Western digits (0-9); format with `ar-LY-u-nu-latn` where `Intl` is used.
- Use `tabular-nums` in table columns and metrics.

## 3. Arabic and RTL

- Keep `dir="rtl"` and the Base UI `DirectionProvider`.
- Use logical utilities (`ms-*`, `pe-*`, `text-start`, `start-*`).
- Check every added component in RTL, especially menus, selects, sheets, calendar, pagination and directional icons.
- Wrap identifiers, phone numbers and emails in `dir="ltr"`.

## 4. Behavior

- Every data view has loading (`Skeleton`), empty (`Empty`), error (with retry) and success states.
- Forms use `Field` and `Form`, with visible labels and validation messages.
- Irreversible actions use `AlertDialog`.
- Icon-only buttons have an Arabic `aria-label`. Color is never the only signal.

## 5. Migration (on a separate branch)

1. Upgrade Tailwind 3 to 4 and confirm `npm run build` passes.
2. Before cleanup, save the status metadata, the IBM Plex Sans Arabic/Inter font setup and the dark-mode switching logic.
3. Add coss: `npx shadcn add @coss/style` (review what it overwrites; it is not the new-project `init`). Wire fonts manually, since Prime uses Vite.
4. Migrate screen by screen. Base UI uses `render` where Radix used `asChild`; see https://coss.com/ui/docs/radix-migration
5. Remove old leftovers only after nothing imports them: old `components/ui` files, custom tokens, `tailwindcss-animate`, unused Radix packages, `lucide-react`, `MetricAvatar` and dead pages.
6. After each screen: build, then check RTL, digit font, dark mode and keyboard use. Search for `lucide-react`; the final count must be zero.

Do not change API calls, stores, permissions or workflow behavior during the redesign.
