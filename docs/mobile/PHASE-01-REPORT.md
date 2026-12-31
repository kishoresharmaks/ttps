# PHASE 01 — Android Native Foundation and Dependencies Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile` (`com.thathathotam.ttps`)  
**Scope:** Android-only native dependencies, `app.json`, PNG assets, and `eas.json` EAS Build configuration (no application screens modified).

---

## 1. Dependency Compatibility & Additions

Verified peer dependencies and installed Expo SDK 58-compatible versions via `expo install`:

| Package | Installed Version | Purpose | Compatibility Notes |
| :--- | :--- | :--- | :--- |
| `expo-secure-store` | `~58.0.4` | Encrypted Android Keystore token storage | Expo SDK 58 native module + config plugin |
| `expo-location` | `~58.0.24` | Optional foreground location for nearby farms | Expo SDK 58 native module + config plugin |
| `expo-clipboard` | `~58.0.4` | Copy farm URL / QR pass code | Expo SDK 58 native module |
| `expo-dev-client` | `~58.0.23` | Custom native dev build support | Expo SDK 58 native module + config plugin |
| `expo-splash-screen` | `~58.0.15` | SDK 58 splash screen plugin | Required in SDK 58 (replaces top-level `splash` key) |
| `react-native-svg` | `15.16.0` | Native SVG rendering | Required by `react-native-qrcode-svg` (`>=14.0.0`) |
| `react-native-qrcode-svg` | `^6.3.59` | Scannable QR gate pass rendering | Peer deps: `react-native >= 0.63.4`, `react-native-svg >= 14.0.0` |
| `react-native-razorpay` | `^3.0.0` | Native Razorpay Checkout SDK | Peer deps: `react-native >= 0.66.0` (requires EAS/dev-client build) |

All existing dependencies (`expo`, `react`, `react-native`, `react-native-web`, `@expo/metro-runtime`, `@ttps/shared`, devDependencies) were preserved.

---

## 2. Configuration & Asset Changes

- **[apps/mobile/app.json](../../apps/mobile/app.json):**
  - Android-only mobile configuration (`platforms: ["android", "web"]`, removed `ios` block).
  - Configured `android.package` (`com.thathathotam.ttps`), `versionCode: 1`, `adaptiveIcon` (`#133822`), and `permissions` (`INTERNET`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`).
  - Configured `icon`, `userInterfaceStyle: "light"`, and SDK 58 `plugins`: `expo-secure-store`, `expo-location`, `expo-dev-client`, and `expo-splash-screen` (`#133822` background).
- **Generated PNG Assets (`apps/mobile/assets/`):**
  - `icon.png` (1024×1024), `adaptive-icon.png` (1024×1024), `splash-icon.png` (512×512) in Vayal Organic Modernism colors (`#133822`, `#FAF9F6`, `#D4652F`).
- **[apps/mobile/eas.json](../../apps/mobile/eas.json):**
  - Created `development` (`developmentClient: true`, internal `apk`), `preview` (internal `apk`), and `production` (store `app-bundle` `.aab`) profiles.
  - Added non-secret `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WEB_URL` references per profile. No Razorpay secrets or signing keys are stored in public env vars.

---

## 3. Verification Commands & Results

Executed after the final `app.json` and dependency update:

1. `pnpm --filter @ttps/mobile exec expo config --type public` → **Passed** (`EXPO_CONFIG_OK`)
2. `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 checks passed**
   - `app.json` schema validation **Passed** (after migrating `splash` to `expo-splash-screen` plugin).
   - 1 pre-existing warning for monorepo-pinned versions (`typescript@5.9.3` vs `~6.0.3`, `react-native@0.89.0` vs `0.88.2`, `react-native-web@0.22.0` vs `^0.21.4`, `expo@58.1.3` vs `~58.1.4`, `react@19.3.1`, `react-dom@19.3.1`).
3. `pnpm --filter @ttps/mobile lint` → **Passed**
4. `pnpm --filter @ttps/mobile typecheck` → **Passed**
5. `pnpm --filter @ttps/mobile test` → **Passed** (2 test files, 3 tests)
6. `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (270 modules bundled)
