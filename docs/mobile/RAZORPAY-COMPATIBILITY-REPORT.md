# PRE-PHASE 02 — Razorpay Native Compatibility Report

**Date:** 2026-12-18  
**Target:** `react-native-razorpay@^3.0.0` (installed `3.0.0`) with Expo SDK 58 (`58.1.3`), React Native `0.89.0`, Android-only `@ttps/mobile`.

---

## 1. Compatibility Status

**Status:** **Confirmed (with EAS Build / dev-client requirement)**

`react-native-razorpay@3.0.0` is compatible with Expo SDK 58, React Native `0.89.0` (both Old and New Architecture), and Android EAS Builds (`development`, `preview`, `production`). It cannot run inside standard Expo Go or Web, so it requires `expo-dev-client` / EAS native builds and a platform-guarded JS wrapper for `web`/Vitest.

---

## 2. Evidence & Exact Versions Checked

Inspected `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/eas.json`, and the installed package at `apps/mobile/node_modules/react-native-razorpay/`:

- **Package Version:** `react-native-razorpay@3.0.0` (`peerDependencies`: `react >= 16.8.0`, `react-native >= 0.66.0`).
- **New Architecture / TurboModule Support:** `package.json` defines `codegenConfig` (`name: "RNRazorpayCheckoutSpec"`, `type: "modules"`, `jsSrcsDir: "src"`, `android.javaPackageName: "com.razorpay.rn"`). `android/build.gradle` conditionally applies `com.facebook.react` and switches `sourceSets` between `src/newarch` and `src/oldarch` via `isNewArchitectureEnabled()`.
- **Android Native SDK & Gradle:** `android/build.gradle` depends on `com.facebook.react:react-native:+` and `com.razorpay:checkout:1.6.41` from `mavenCentral()`, and uses `safeExtGet` for `compileSdkVersion`, `minSdkVersion`, and `targetSdkVersion` so it inherits Expo's Android Gradle properties.
- **Android Manifest:** `android/src/main/AndroidManifest.xml` registers `com.razorpay.CheckoutActivity` automatically via manifest merging.

---

## 3. Required Native Configuration

1. **Config Plugin:** `react-native-razorpay@3.0.0` does **not** ship an Expo config plugin and does **not** require one for standard React Native autolinking during `expo prebuild` / EAS Build.
2. **Android Permissions:** `android.permission.INTERNET` is required and is already configured in `apps/mobile/app.json`.
3. **Proguard / R8 Rules (Conditional):** `react-native-razorpay/README.md` requires keeping `com.razorpay.**` and `onPayment*(...)` methods if Proguard/R8 minification (`minifyEnabled true`) is enabled on release builds. Expo's default Android release config keeps minification disabled unless explicitly enabled via `expo-build-properties`.
4. **JS Platform Guard:** `RazorpayCheckout` must be imported lazily or guarded with `Platform.OS === 'android'` so `pnpm --filter @ttps/mobile build` (`expo export --platform web`) and Vitest unit tests never load native module bindings in non-native runtimes.

---

## 4. EAS Build Implications

- **Expo Go:** Not supported (`react-native-razorpay` requires native code linking).
- **EAS `development` (`developmentClient: true`, `apk`):** Includes `react-native-razorpay` native code via `expo-dev-client` + autolinking.
- **EAS `preview` (`apk`) & `production` (`app-bundle` `.aab`):** Automatically prebuild Android (`expo prebuild`) and link `com.razorpay:checkout:1.6.41`.
- **Security:** Only the public Razorpay Key ID returned by `POST /customer/bookings/:id/razorpay/checkout` at runtime is passed to `RazorpayCheckout.open(...)`; `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` remain strictly on `@ttps/api`.

---

## 5. Blockers & Recommended Resolution

- **Local Windows Android SDK Absent:** Local Gradle compilation is unavailable on this workstation (`ANDROID_HOME` directory does not exist), so native APK/AAB verification must run via **EAS Build** (`eas build --platform android --profile preview`).
- **No Code Blockers:** No dependency upgrades or backend/database changes are needed before Phase 02.
