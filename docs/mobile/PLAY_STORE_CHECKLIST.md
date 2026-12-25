# TTPS Android & Google Play Store Release Checklist

Package ID: `com.thathathotam.ttps` · Version: `1.0.0` (`versionCode: 1`) · Owner: `kishorekrishks`

## 1. Configured EAS Build Profiles (`apps/mobile/eas.json`)

| Profile | Format | Distribution | API URL | Web URL |
| :--- | :--- | :--- | :--- | :--- |
| `production` | **AAB (`app-bundle`)** | Google Play Store | `https://thatha-prod.thathathotam.com` | `https://thathathotam.com` |
| `production-apk` | **APK** | Internal / direct install | `https://thatha-prod.thathathotam.com` | `https://thathathotam.com` |
| `preview` | **APK** | Internal QA | `https://thatha-prod.thathathotam.com` | `https://thathathotam.com` |
| `development` | **APK (dev-client)** | Internal dev | `http://10.0.2.2:4000` | `http://10.0.2.2:3000` |

## 2. Production Hardening Applied
- `android.allowBackup: false` (blocks cloud/ADB extraction of app data)
- `android.blockedPermissions`: blocks unused `SYSTEM_ALERT_WINDOW`, `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`
- `android.softwareKeyboardLayoutMode: "pan"`
- Release fallback in `apps/mobile/src/mobile-api.ts` defaults to `https://thatha-prod.thathathotam.com` / `https://thathathotam.com` when `EXPO_PUBLIC_*` is unset in non-dev builds

## 3. Assets to Supply Before Building / Submitting
Replace placeholder images in `apps/mobile/assets/` before triggering final release builds:
- `apps/mobile/assets/icon.png` — `1024×1024` PNG (no transparency)
- `apps/mobile/assets/adaptive-icon.png` — `1024×1024` PNG (centered foreground within safe zone, background color `#133822`)
- `apps/mobile/assets/splash-icon.png` — PNG centered mark (`imageWidth: 200` on `#133822`)

Play Console Store Listing assets:
- App icon: `512×512` PNG (32-bit, ≤1 MB)
- Feature graphic: `1024×500` PNG/JPEG (no transparency)
- Phone screenshots: at least 2 (recommended 4–8), 16:9 or 9:16, min 320px / max 3840px

## 4. Play Console Compliance & Data Safety
- **Privacy Policy URL**: `https://thathathotam.com/en/privacy`
- **Terms URL**: `https://thathathotam.com/en/terms`
- **Permissions used**: `INTERNET`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` (when-in-use only, for discovering nearby verified farms)
- **Data Safety declarations**: Account info (name, email, optional phone), approximate/precise location (optional, in-use only), booking/payment metadata (processed via Razorpay — card/UPI details are not stored in app), encrypted in transit (HTTPS/TLS)
- **Account deletion**: Provide an in-app or web account deletion request path URL in Play Console before production submission (if required for account-creating apps)

## 5. Build & Submit Commands (from `apps/mobile`)
```bash
# Installable production APK (sideload / QA testing)
npx eas build --platform android --profile production-apk

# Google Play Store AAB bundle
npx eas build --platform android --profile production

# Upload to Google Play Console (after creating the app listing & service account key)
npx eas submit --platform android --profile production
```
Increment `expo.android.versionCode` in `apps/mobile/app.json` for each subsequent Play Store upload (since `appVersionSource` is `"local"`).
