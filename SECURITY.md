# Security Policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security problems.

- **Contact:** security@krishiai.live (or open a private security advisory via
  the repository's *Security → Report a vulnerability* tab)
- **Please include:** affected route/component, reproduction steps, and impact.
- **Response target:** acknowledgement within 72 hours, triage and a fix plan
  within 7 days for confirmed issues.

Please give us a reasonable window to ship a fix before public disclosure.

## Scope

In scope:

- `https://web.krishiai.live` and its `/api/*` routes (this repository)
- Authentication / session handling (Supabase), quota and usage tracking
- Prompt-injection paths that let third-party content (news feeds, uploaded
  files) change AI behaviour or exfiltrate data
- PII handling for farmer location data collected via the location prompt

Out of scope: denial-of-service through extreme traffic volume, missing
security headers on third-party hosts, and findings that require a compromised
device/browser.

## Security-relevant design notes

- **CORS** is centralised in `src/lib/cors.ts`; only `*.krishiai.live`,
  localhost and explicit Vercel origins are allowed. Do not add per-route CORS
  copies.
- **Secrets** live only in environment variables (`GEMINI_API_KEY`,
  `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `TURSO_AUTH_TOKEN`, `CRON_SECRET`, VAPID keys). Provider keys are sent in
  headers, never in URLs.
- **Service-role Supabase access** is server-only: `/api/v1/*`, `/api/push/*`
  and the cron route.
- **Dashboard telemetry** (`/api/dashboard/*`) requires an operator session;
  set `OPERATOR_EMAILS` in production so "signed in" ≠ "operator".
- **Untrusted content** (news feeds, AI output, localStorage geo-fences) is
  validated: outbound links via `src/lib/safe-url.ts`, HTML sinks via
  `src/lib/html-sanitize.ts`, uploads via `src/lib/image.ts`.

## Supported versions

Only the `main` branch is supported. Deployments are continuous; there are no
maintained release branches.
