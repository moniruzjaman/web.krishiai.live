/**
 * version.ts — single source for the app version shown by /api and the dashboard.
 *
 * Previously four different strings were live at once (package.json 1.0.0,
 * /api 3.1.0, sw.js 4.0.1, dashboard 4.0.2), which made bug reports impossible
 * to tie to a build. Keep this in sync with package.json and public/sw.js
 * (SW_VERSION) on release.
 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "4.1.0";
