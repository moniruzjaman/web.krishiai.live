## What changed

<!-- One or two sentences. Link the issue if there is one. -->

## Why

<!-- User impact, bug being fixed, or finding being addressed. -->

## Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm run lint` introduces no new warnings
- [ ] `npm test` passes (new behaviour has a test where it is testable)
- [ ] No new per-route copies of CORS (`src/lib/cors.ts`), URL validation
      (`src/lib/safe-url.ts`) or HTML escaping (`src/lib/html-sanitize.ts`)
- [ ] If a schema change: `src/lib/supabase/schema.sql` updated and re-runnable
- [ ] If a new env var: `.env.example` **and** the README env table updated
- [ ] Screenshots for UI changes (mobile width preferred)
