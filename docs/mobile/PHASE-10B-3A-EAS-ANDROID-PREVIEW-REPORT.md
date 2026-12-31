# Phase 10B-3A Report — Android Dependency Alignment & EAS Cloud Preview APK

## 1. Executive Summary

| Check / Deliverable | Status | Details |
|---|---|---|
| **Dependency Alignment (`apps/mobile/package.json`)** | **PASS** | Aligned `expo` (`~58.1.4`), `react` (`19.3.0`), `react-dom` (`19.3.0`), `react-native` (`0.88.2`), `react-native-web` (`^0.21.4`), `typescript` (`~6.0.3`), and added `babel-preset-expo` (`~58.0.31`). |
| **`pnpm-workspace.yaml` Override** | **PASS** | Added `'metro-symbolicate@0.87.4': '0.88.2'` so `react-native@0.88.2` installs cleanly (npm lacks `metro-symbolicate@0.87.4`). |
| **`expo-doctor`** | **PASS** | **20/20 checks passed. No issues detected!** |
| **Mobile Lint (`eslint index.ts src`)** | **PASS** | Exit code `0`. |
| **Mobile Typecheck (`tsc -p tsconfig.json --noEmit`)** | **PASS** | Exit code `0`. |
| **Mobile Unit Tests (`vitest run`)** | **PASS** | 9 test files, 34 tests passed (exit code `0`). |
| **EAS Account & Project Link** | **PASS** | Authenticated as `kishorekrishks`; created `@kishorekrishks/ttps-mobile` (`projectId: 14a56435-7bcf-45b3-af1e-a46aec21923f`). |
| **EAS Cloud Preview APK (`eas build --platform android --profile preview`)** | **PASS** | Build `28c64a58-be48-46fc-966f-5f49ffb77e33` **FINISHED** (exit code `0`, wired to `https://4000-agrhktk522fkbjmfpganroiqke.instabox.tech`); `.apk` artifact generated. |
| **Physical / Emulator Android Device QA (`adb devices`)** | **NOT TESTED** | No physical Android device or emulator was attached in this workspace (`adb devices` empty). |

---

## 2. Dependency Alignment & Build Fixes

1. **`apps/mobile/package.json`:**
   - `expo`: `^58.1.3` → `~58.1.4`
   - `react`: `^19.3.1` → `19.3.0`
   - `react-dom`: `^19.3.1` → `19.3.0`
   - `react-native`: `^0.89.0` → `0.88.2` (resolved `react-native-svg@15.16.0` C++ `-Werror,-Wdeprecated-declarations` failure observed with `0.89.0` on EAS build `a9f99aa8-2354-42d4-a0de-70862ea65a59`)
   - `react-native-web`: `^0.22.0` → `^0.21.4`
   - `typescript`: `^5.9.3` → `~6.0.3`
   - `babel-preset-expo`: added `~58.0.31` to `devDependencies` (resolved `Cannot find module 'babel-preset-expo'` in Gradle `:app:createBundleReleaseJsAndAssets` under strict pnpm hoisting on EAS build `55c9117e-2d09-4be8-a034-675f275d3127`)
   - `eas-build-post-install`: added `"pnpm --filter @ttps/shared build"` so `@ttps/shared/dist` is compiled on the EAS Cloud worker before Metro bundling.
2. **`pnpm-workspace.yaml`:**
   - Added `overrides: { 'metro-symbolicate@0.87.4': '0.88.2' }` to resolve the missing `metro-symbolicate@0.87.4` transitive dependency of `react-native@0.88.2` (`metro-source-map@0.87.4`).

---

## 3. EAS Configuration & Build Details

- **EAS Account:** `kishorekrishks` (`how2doks@gmail.com`)
- **EAS Project Name:** `@kishorekrishks/ttps-mobile`
- **EAS Project ID:** `14a56435-7bcf-45b3-af1e-a46aec21923f`
- **Application ID:** `com.thathathotam.ttps` (`apps/mobile/app.json`, `platforms: ["android", "web"]`, no iOS config)
- **Build Profile:** `preview` (`INTERNAL` distribution, `android.buildType: "apk"`)
- **Build ID:** `28c64a58-be48-46fc-966f-5f49ffb77e33`
- **Build Status:** `FINISHED` (completed `2026-12-19T08:52:16.767Z`, duration `529s`)
- **Artifact Type:** Android `.apk`
- **Configured `preview` Env:** `EXPO_PUBLIC_API_URL=https://4000-agrhktk522fkbjmfpganroiqke.instabox.tech`, `EXPO_PUBLIC_WEB_URL=https://3000-agrhktk522fkbjmfpganroiqke.instabox.tech` (`production` left untouched for custom domain)
- **APK Download URL:** `https://expo.dev/artifacts/eas/HdWZuFiaL03J-WPb8CmbBuolAlxLiLzw7UfY5-86aRU.apk`
- **Build Logs URL:** `https://expo.dev/accounts/kishorekrishks/projects/ttps-mobile/builds/28c64a58-be48-46fc-966f-5f49ffb77e33`
- **Signing Credentials:** Remote Android Keystore managed by Expo (`Build Credentials ZBx8M_1mln (default)`).

---

## 4. Verification Commands & Exit Codes

- `pnpm --filter @ttps/mobile exec npx expo-doctor` — **Exit code 0** (`20/20 checks passed. No issues detected!`)
- `pnpm --filter @ttps/mobile lint` — **Exit code 0**
- `pnpm --filter @ttps/mobile typecheck` — **Exit code 0**
- `pnpm --filter @ttps/mobile test` — **Exit code 0** (9 files, 34 tests passed)
- `Set-Location apps/mobile; npx eas-cli whoami` — **Exit code 0** (`kishorekrishks`)
- `Set-Location apps/mobile; npx eas-cli init --account kishorekrishks --non-interactive` — **Exit code 0** (`14a56435-7bcf-45b3-af1e-a46aec21923f`)
- `Set-Location apps/mobile; npx eas-cli build --platform android --profile preview --non-interactive --json` — **Exit code 0** (`FINISHED`, `.apk` artifact created)

---

## 5. Physical-Device Testing & Next Step

- **Status:** **NOT TESTED** (no Android device/emulator attached to `adb`).
- **How to install & test the Preview APK:**
  1. Download `https://expo.dev/artifacts/eas/HdWZuFiaL03J-WPb8CmbBuolAlxLiLzw7UfY5-86aRU.apk` on an Android device (or install via `adb install <file>.apk`).
  2. Verify Login, Group Programs enquiry/quote/accept/checkout, Razorpay test payment, QR Gate Pass, Loyalty, and Android back navigation.
- **Recommended Next Step:** Proceed to physical Android device QA with the Preview APK, and await explicit approval before starting **Phase 10B-3B** (production AAB).

---

## 6. Files Changed

- `pnpm-workspace.yaml`
- `pnpm-lock.yaml`
- `apps/mobile/package.json`
- `apps/mobile/app.json`
- `docs/mobile/PHASE-10B-3A-EAS-ANDROID-PREVIEW-REPORT.md`
