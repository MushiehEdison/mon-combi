# Changelog

## 1.0.2 — 2026-12-10

- Added English support that follows the device language.
- Fixed the driver redirect loop for accounts without configured services.

## 1.0.0 — 2026-12-07

### Step 12 — polish, security, CI and release readiness

- Added persistent offline cache for pickup points, public config and role-scoped trip/request history; clear the cache on sign-out and show an app-wide offline state.
- Added a French crash boundary, default accessible button/input labels, contrast and touch-target improvements, and virtualized notification, history, and driver request lists.
- Kept driver request feeds from refetching on every GPS update; map markers now move in place and driver routes refresh every 30 seconds.
- Added a deletion-request flow and database table; account deletion remains a team-processed request, not an automatic deletion.
- Closed direct authenticated trip table writes; trip changes must use validated server functions. Added a database request-creation throttle and retained Supabase Auth’s 60-second OTP resend limit.
- Added a patched `minimatch` override for the Expo dependency tree; `npm audit` now reports no known vulnerabilities.
- Added pull-request validation, GitHub Pages static deployment and signed Android APK workflows; set `Mon Combi`, `com.moncombi.app`, version `1.0.0` and build number `1`.
- Replaced starter setup instructions with project setup, deployment and client handover documentation; made the starter reset script non-destructive.
