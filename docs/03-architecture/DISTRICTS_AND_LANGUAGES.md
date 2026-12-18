# District Control and Languages
**Status:** Approved (2026-12-14, D-011 & D-012). District control, Tamil + English, and district states (`CLOSED`, `ONBOARDING`, `LIVE`) are approved.

## Districts
Admin controls each district's state.

| State | Farmer registration | Public listing |
|---|---|---|
| CLOSED | Interest capture only | No |
| ONBOARDING | Yes, can submit for review | No |
| LIVE | Yes | Yes |

- Every farm belongs to one district.
- Staff see only their assigned districts.
- DDDP and farm must be in the same district.
- State changes are audited. Moving out of LIVE hides listings without deleting them.
- Launch districts: decision required (set in Admin, not in code).

## Tamil and English
- All interface text comes from translation files (`ta`, `en`). No hardcoded strings.
- District and category names are stored in both languages.
- Farmer-written content needs at least one language; show it as written if the other is missing.
- Users can switch language; remember the choice.

## Implemented F-104 foundation
- **District governance (`apps/api/src/districts`):** `GET /districts` returns `LIVE` districts only; `GET /districts/onboarding` returns `ONBOARDING` + `LIVE`; Admin manages district creation, audited `CLOSED | ONBOARDING | LIVE` state changes, and `STAFF` district scopes (`/staff/districts`).
- **Translations (`packages/shared/src/i18n`):** `en` and `ta` dictionaries with compile-time key parity, `getTranslations`, `resolveLocale`, and `pickBilingualText` fallback for single-language farmer entries.
- **Client wiring:**
  - `apps/web`: `/en` and `/ta` localized routes with `ttps_locale` cookie persistence and `/` redirect.
  - `apps/portal`: `en` / `ta` language switcher persisted via `localStorage` and cookie.
  - `apps/mobile`: `en` / `ta` language switcher using `@ttps/shared` translations.
  - `apps/api`: `PATCH /auth/me/locale` persists authenticated user `preferred_locale`.
