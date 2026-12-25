# AGENTS.md

Prime is an Arabic-first (RTL) purchase requisition system.

- `Prime.Api/`: ASP.NET Core (.NET 10), EF Core, PostgreSQL
- `prime-web/`: React 18, TypeScript (strict), Vite, Tailwind, Zustand, moving from shadcn/Radix to coss ui
- `tests/Prime.Api.Tests/`: xUnit with SQLite in-memory

## Current state (remove each line once fixed)

- The backend does **not** compile (`CS0111`): two migration files declare `AddClientCodeTypeColumns`. Backend tests cannot run until this is fixed.
- The frontend build passes.

## Commands (from the repo root)

```bash
dotnet restore Prime.Api/Prime.Api.csproj
dotnet build Prime.Api/Prime.Api.csproj -c Release
dotnet test tests/Prime.Api.Tests/Prime.Api.Tests.csproj -c Release

cd prime-web
npm ci
npm run build   # tsc + vite build; this is the type check
npm run dev
```

There is no lint script.

## Never do without explicit approval

- Run `dotnet run`: startup applies migrations and seeds the configured database. Confirm it is a local, disposable one first.
- Run `dotnet ef database update`, or delete or edit a migration.
- Add, upgrade or remove dependencies (except those the UI migration requires).
- Change the workflow state machine, roles or permissions.

## Always

- Never print, log or commit secrets. Do not add secrets to `appsettings*.json`.
- Do not edit or commit `bin/`, `obj/`, `Prime.Api/publish/` or `wwwroot/`.
- Keep changes scoped to the task. Report unrelated problems instead of fixing them.
- Verify with the build and tests, and say what you could not verify.

## Task workflow

For a task touching more than one layer, first post a short plan: the files, the API contract (route, request, response, permission) and how each step is verified. Then work in this order, skipping layers that do not apply:

1. **Backend**, then build and run the related tests.
2. **Frontend** against that contract, then `npm run build`.
3. **Other changes** (config, CI, docs).
4. **Final check:** full backend tests and frontend build.
5. **Commit** only when the checks pass. One logical change per commit; stage files by name.
6. **Deploy** only when the task says so and the owner approves. Pushing to `main` may trigger a deploy, so do not push to it without approval.

Small single-layer fixes need no plan.

## Efficiency

- Search first (`rg`), then read only the files and line ranges you need. Do not re-read unchanged files.
- Skip `bin/`, `obj/`, `node_modules/`, `dist/`, `publish/`, `wwwroot/` and lock files.
- Keep command output short (quiet flags; show only errors).
- Edit in place. Do not rewrite whole files for small changes.
- Run targeted tests while working and the full suite once at the end.
- After two failed attempts at the same error, stop and report.
- Report briefly: what changed, what was verified, what is left.

## Security rules for new or changed code

- **Company scoping is currently ineffective.** The JWT has no `company_id` claim, so `ApplyCompanyScope` filters nothing. Do not assume data is isolated.
- Every endpoint that reads or writes company data must check company access, including detail, attachment, notification and dashboard endpoints.
- Never return exception messages or stack traces to clients.
- Enforce permissions on the server with `[Authorize(Policy = "req:...")]`. Hiding a button is not enough.

## Backend conventions

- Controllers: `[ApiController]`, `api/...` routes, constructor injection, async EF queries.
- DTOs are C# records. Map with a `ToDto` helper.
- Put business rules in services (example: `Services/NotificationRules.cs`).
- Errors: return `{ message }`. Match the language of the surrounding controller.

## Workflow

- Source of truth: `Services/RequisitionStatusService.cs`.
- The UI changes status through `PATCH /api/requisitions/{id}/status`. Dedicated action endpoints also exist but are unused. The two paths check permissions differently and record different fields, so check both when changing a transition.
- Known conflicts, pending an owner decision:
  - `REVISE` goes to `PROCESSING` in the backend and `REVIEW` in `lib/format.ts`.
  - `ARCHIVE` is missing from the frontend status type and labels.

## Frontend conventions

- API calls go through `src/lib/api.ts`; shared types live in `src/lib/types.ts`.
- Global state uses Zustand stores in `src/store/`.
- Status labels and badge colors come from `src/lib/format.ts`.
- UI text is Arabic. Use logical RTL utilities (`text-start`, `ps-*`, `pe-*`, `start-*`, `end-*`).

## UI components

- The UI is moving to coss ui (Base UI, Tailwind v4). Follow `DESIGN_UI_GUIDELINES.md`.
- Icons: Phosphor only (`@phosphor-icons/react`). Replace `lucide-react` imports in added coss files.
- Fonts: IBM Plex Sans Arabic for text, Inter for digits. Keep `"Inter Digits"` first in `--font-sans`. IBM Plex Sans Arabic has no weight above 700: use `font-bold`, not `font-black`/`font-extrabold`, in migrated screens.
- Status badges keep the previous Prime look.
- Until a screen is migrated, keep it working as is. Do not mix old and new primitives in one screen.
- Dependency changes required by this migration are approved; list them in your summary.
- Some imports are undeclared in `package.json` (`date-fns`, several `@radix-ui/*`). Declare what remains in use.
- Do not delete any coss ui component, hook or helper file, even if it is currently unused; keep them for later migration phases.

## Design guide

Follow `DESIGN_UI_GUIDELINES.md` for any UI work. Where it conflicts with this file, this file wins.
