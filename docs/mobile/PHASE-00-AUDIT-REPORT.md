# PHASE 00 — TTPS Android Mobile App Repository & Backend Audit

**Date:** 2026-12-18  
**Scope:** Read-only repository, `@ttps/mobile`, `@ttps/web`, `@ttps/api`, Prisma schema, and Android native compatibility audit.  
**Target:** Android Customer Mobile Application (`@ttps/mobile`, `com.thathathotam.ttps`), Expo SDK 58 / React Native 0.89, Vayal Organic Modernism design system.

---

## 1. Current Architecture

- **Monorepo:** `ttps-monorepo` on branch `main`, managed with `pnpm@11.9.0` (Node `>=22.0.0`) and `turbo@2.11.14` (`dev`, `dev:stack`, `start`, `lint`, `typecheck`, `test`, `build`, `db:up`, `db:down`, `db:logs` in `package.json`).
- **Apps & Shared Packages:**
  - `apps/mobile` (`@ttps/mobile`): Expo 58.1.3 / React 19.3.1 / React Native 0.89.0 / `react-native-web@0.22.0`. Monorepo Metro config (`apps/mobile/metro.config.js`) watches `monorepoRoot` and resolves both local and root `node_modules`.
  - `apps/web` (`@ttps/web`): Customer-facing Next.js 16 web app with `[locale]` routes (`/`, `/farms`, `/farms/[slug]`, `/bookings`, `/account`, `/my-experiences`, `/login`, `/register`, `/forgot-password`, `/verify-email`, `/help`, `/privacy`, `/terms`).
  - `apps/api` (`@ttps/api`): Central NestJS 12 + Prisma 7 + PostgreSQL/PostGIS + Redis backend.
  - `packages/shared` (`@ttps/shared`): Shared Zod schemas, role/locale constants (`en`/`ta`), pagination helpers, and Phase 1–3 contracts (`auth.ts`, `public.ts`, `phase2.ts`, `pagination.ts`, `locales.ts`, etc.).
- **Rules & Specs:** Governed by root `AGENTS.md`, `GEMINI.md`, `.agent/rules/*`, and `docs/02-product/CUSTOMER_MOBILE_APP_SPECIFICATION.md`.

---

## 2. Existing Implementation Status (`apps/mobile`)

`apps/mobile/src/` currently contains 5 files (`App.tsx`, `app-info.ts`, `app-info.test.ts`, `mobile-api.ts`, `mobile-api.test.ts`) with a monolithic 931-line `App.tsx`:

- **Working / Implemented:**
  - Bilingual `en` / `ta` state switcher using `@ttps/shared` (`getTranslations`, `pickBilingualText`).
  - 3 top pill tabs (`Discover Farms`, `My Bookings`, `Trips & Points`) in a single `ScrollView`.
  - Public farm discovery (`GET /districts`, `GET /public/farms` with search, district, dining, and farm-stay filters).
  - Farm detail view (`GET /public/farms/:slug`, `availability`, `reviews`): cover image, description, informational capacity notice, partner branding (`INDEPENDENT` / `FRANCHISE`), Call (`tel:`), WhatsApp (`wa.me/`), Google Maps directions, native `Share.share`, and `POST /public/analytics/events` (`platform: 'mobile'`).
  - Basic customer login (`POST /auth/login`) storing `accessToken` in React `useState` only.
  - Booking creation (`POST /customer/bookings`) with idempotency key (`crypto.randomUUID()` fallback), `SANDBOX` (`POST .../pay-sandbox`), `OFFLINE` (Pay on Arrival), and `RAZORPAY` (currently opens web bookings URL via `Linking.openURL`), plus basic cancel (`POST .../cancel`).
  - Basic Phase 3 Trips (`create`, `addStop`, `reorder`), Group Program Requests (`create`, `accept`, `linkBooking`), and Loyalty points display.

---

## 3. Missing Features (vs. `CUSTOMER_MOBILE_APP_SPECIFICATION.md` & `@ttps/web`)

1. **Persistent Auth & Token Refresh:** Tokens are stored only in `useState` (lost on app close). Missing `expo-secure-store` persistence, `POST /auth/refresh` single-flight rotation, `POST /auth/logout`, and `POST /auth/logout-all`.
2. **Customer Onboarding & Account Flows:** Missing Registration (`POST /auth/register`), Email Verification (`POST /auth/email-verification/confirm` + `resend`), Password Reset (`POST /auth/password-reset/request` + `confirm`), Change Password (`POST /auth/change-password`), and Customer Profile editing (`GET/PATCH /customer/profile`, optional phone OTP `request-otp` / `verify`).
3. **Native Razorpay Checkout:** Currently redirects `RAZORPAY` bookings to `${getMobileWebBaseUrl()}/${locale}/bookings` instead of calling `POST /customer/bookings/:id/razorpay/checkout` → `react-native-razorpay` → `POST /customer/bookings/:id/razorpay/verify`.
4. **Scannable QR Gate Pass:** `App.tsx` prints `b.qrPass.passCode` as plain text only; no QR SVG rendering (`{ passCode, signature }`) or copy-to-clipboard.
5. **Booking Lifecycle Completeness:** Missing status tabs (`All`, `Upcoming & Pending`, `Completed`, `Cancelled & Expired`), live 15-minute hold countdown (`expiresAt`), `409 DUPLICATE_PENDING_BOOKING` "Resume Payment" flow, cancellation reason input & refund policy display, and **Verified Review submission** (`POST /customer/bookings/:id/review`).
6. **Cursor Pagination:** `fetchMobileFarms` and `loadMyBookings` do not pass/consume `cursor` / `nextCursor` ("Load More").
7. **Discovery & Phase 1 Polish:** Missing splash/brand intro screen, optional device-location ("Near Me") permission flow (`expo-location`), photo gallery carousel, full activities/facilities/food list rendering on mobile detail, copy farm URL button, and Privacy / Terms / Help screens.
8. **Design & Architecture:** `App.tsx` uses legacy flat colors (`#F5F1E7`, `#244B35`) instead of Vayal Organic Modernism (`#FAF9F6`, `#133822`, `#D4652F`, `#F2ECE1`) and has no modular screens or bottom-tab navigation.
9. **Android Build Packaging:** `app.json` has `bundleIdentifier`/`package` (`com.thathathotam.ttps`), but lacks `icon`, `splash`, `adaptiveIcon`, `plugins`, and `eas.json` for EAS Build.

---

## 4. Existing API Contract Matrix (`@ttps/api`)

All required customer endpoints **already exist** in `apps/api`:

| Domain | Endpoint(s) | Auth / Guard | Source Evidence |
| :--- | :--- | :--- | :--- |
| **Auth & Session** | `POST /auth/{register,login,google,refresh,logout,logout-all,change-password}`<br>`POST /auth/password-reset/{request,confirm}`<br>`POST /auth/email-verification/{request,resend,confirm}`<br>`GET /auth/me`, `PATCH /auth/me/locale` | Public / `@Authenticated()` | `apps/api/src/auth/auth.controller.ts` |
| **Discovery & Analytics** | `GET /districts`<br>`GET /public/farms`, `GET /public/farms/:slug`<br>`GET /public/farms/:slug/{availability,reviews}`<br>`POST /public/analytics/events` | `@Public()` + Throttler | `public.controller.ts`, `marketplace.controller.ts` |
| **Bookings & Payments** | `GET /customer/bookings`, `GET /customer/bookings/:id`<br>`POST /customer/bookings`<br>`POST /customer/bookings/:id/{pay-sandbox,razorpay/checkout,razorpay/verify,cancel,review}`<br>`POST /public/webhooks/payments/:provider` | `@RequireRoles('CUSTOMER')` (webhook `@Public()` signed) | `apps/api/src/marketplace/marketplace.controller.ts` |
| **Customer Profile** | `GET /customer/profile`, `PATCH /customer/profile`<br>`POST /customer/profile/phone/{request-otp,verify}` | `@RequireRoles('CUSTOMER')` | `apps/api/src/marketplace/marketplace.controller.ts` |
| **Phase 3 Plans** | `GET/POST /customer/trips`, `POST /customer/trips/:id/{stops,reorder}`<br>`GET/POST /customer/group-program-requests`, `POST .../{accept,bookings/:bookingId}`<br>`GET /customer/loyalty` | `@RequireRoles('CUSTOMER')` | `apps/api/src/marketplace/phase3.controller.ts` |

---

## 5. Database Readiness (`apps/api/prisma/schema.prisma`)

All required models and constraints are already migrated and present in `schema.prisma`:
- **Auth & Customer:** `User` (line 246), `Session` (745), `EmailActionToken` (779), `PhoneOtpChallenge` (795).
- **Farms & Offerings:** `District` (388), `Farm` (451), `FarmMedia` (541), `FarmActivity` (563), `FarmFacility` (578), `FarmFoodItem` (593), `PartnerProfile` (851).
- **Experiences & Bookings:** `Experience` (904), `AvailabilitySlot` (934), `Booking` (956, includes `slotDate`, `expiresAt`, and partial unique index on active `(farm_id, slot_date)`), `QrVisitPass` (1016).
- **Payments, Refunds & Reviews:** `Payment` (1036), `PaymentWebhookEvent` (1064), `Refund` (1076), `BookingReview` (1104).
- **Phase 3:** `GroupProgramRequest` (1217), `CustomerTrip` (1242), `CustomerTripStop` (1261), `LoyaltyAccount` (1282), `LoyaltyLedger` (1297).

---

## 6. Native Android Compatibility Assessment

- **Expo SDK 58 / React Native 0.89:** Installed in `apps/mobile/package.json` (`expo@^58.1.3`, `react@19.3.1`, `react-native@^0.89.0`) with monorepo Metro resolution configured in `metro.config.js`.
- **`react-native-razorpay`:** Requires native Android linking (cannot run in standard Expo Go); compatible with **EAS Build / Expo prebuild (`expo-dev-client`)**. Must be wrapped behind a platform-safe module so Vitest and `expo export --platform web` do not fail importing native modules.
- **`expo-secure-store` & `expo-location`:** First-party Expo modules compatible with Expo SDK 58 and Android Keystore / `ACCESS_COARSE_LOCATION`; require config plugin entries in `app.json` and web/test fallbacks.
- **QR Rendering:** `react-native-svg` + `react-native-qrcode-svg` work natively on Android and Web without camera/scanner overhead.
- **EAS Build Readiness:** `eas-cli` (`eas.ps1`) and Java `21.0.5.0` are installed on this workstation, while `ANDROID_HOME` (`C:\Users\krish\AppData\Local\Android\Sdk`) does not exist locally (`False`). Therefore, native `.apk`/`.aab` builds should target **EAS Build** (`eas.json`) rather than local Gradle.

---

## 7. Existing Test Results (`@ttps/mobile`)

Executed on 2026-12-18 (all exited with code 0):
- `pnpm --filter @ttps/mobile lint` (`eslint index.ts src`) — **Passed**
- `pnpm --filter @ttps/mobile typecheck` (`tsc -p tsconfig.json --noEmit`) — **Passed**
- `pnpm --filter @ttps/mobile test` (`vitest run`) — **2 files, 3 tests passed** (`src/mobile-api.test.ts`, `src/app-info.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) — **Passed** (270 modules bundled)

---

## 8. Risks and Blockers

1. **No Local Android SDK:** `C:\Users\krish\AppData\Local\Android\Sdk` is absent; native Android compilation must use EAS Build (`eas build`) or an external Android SDK runner.
2. **Expo Go Limitation:** Once `react-native-razorpay` is added, testing native Razorpay requires an EAS `development` or `preview` APK rather than Expo Go.
3. **Live Provider Keys:** Live Razorpay merchant checkout and SMS phone OTP depend on server environment credentials (`RAZORPAY_*`, `SMS_PROVIDER`) outside `@ttps/mobile`.
4. **Web Export Regression Risk:** Native-only imports (`react-native-razorpay`, `expo-secure-store`) will break `pnpm --filter @ttps/mobile build` (`expo export --platform web`) and Vitest unless isolated behind platform-guarded wrappers.

---

## 9. Recommended Implementation Sequence

1. **Phase 01 — Native Config & Safe Wrappers:** Update `apps/mobile/package.json`, `app.json` (Android-focused config, permissions, icons/splash, plugins), create `eas.json`, and build `session-storage.ts` + `razorpay-native.ts` wrappers.
2. **Phase 02 — API Client & Auth Parity:** Upgrade `mobile-api.ts` with `SecureStore` hydration, single-flight `POST /auth/refresh`, `logout`, `register`, `verify-email`, `password-reset`, `customer/profile`, cursor pagination, Razorpay checkout/verify, cancel, and review calls + Vitest unit tests.
3. **Phase 03 — Vayal Theme & Modular Screens:** Extract `theme/vayal.ts`, `QrPassModal.tsx`, `DiscoverScreen.tsx`, `FarmDetailScreen.tsx` (gallery, offerings, location, native Razorpay + 409 resume), `BookingsScreen.tsx` (tabs, countdown, QR SVG, cancel, review), `PlansScreen.tsx`, `AccountScreen.tsx`, and `AuthScreen.tsx`, wiring them into a clean 4-tab `App.tsx` shell.
4. **Phase 04 — Verification & EAS Build:** Run `lint`, `typecheck`, `test`, `build`, and `eas build --platform android --profile preview` (once EAS auth/project is linked).

---

## 10. Files to Modify / Create in Future Phases

- **Modify:** `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/src/mobile-api.ts`, `apps/mobile/src/mobile-api.test.ts`, `apps/mobile/src/App.tsx`.
- **Create:** `apps/mobile/eas.json`, `apps/mobile/src/theme/vayal.ts`, `apps/mobile/src/lib/session-storage.ts`, `apps/mobile/src/lib/razorpay-native.ts`, `apps/mobile/src/components/QrPassModal.tsx`, `apps/mobile/src/screens/{DiscoverScreen,FarmDetailScreen,BookingsScreen,PlansScreen,AccountScreen,AuthScreen}.tsx` (and unit tests).
