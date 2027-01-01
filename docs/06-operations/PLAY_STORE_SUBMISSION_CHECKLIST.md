# TTPS Android — Google Play Store Submission Checklist

**App Package:** `com.thathathotam.ttps`  
**Version:** `1.0.0` (`versionCode: 2`)  
**Runtime Version:** `1.0.0` (`policy: appVersion`)  
**Expo Project:** `@kishorekrishks/ttps-mobile` (`14a56435-7bcf-45b3-af1e-a46aec21923f`)  
**API Endpoint:** `https://thatha-prod.thathathotam.com`  
**Web Endpoint:** `https://thathathotam.com`

---

## 1. Technical & Build Readiness

- [x] **Unique package name set:** `com.thathathotam.ttps`
- [x] **Version bumped cleanly:** `version: "1.0.0"`, `versionCode: 2` (deduplicated `permissions` & `blockedPermissions`)
- [x] **Minimal permissions:** Only `INTERNET`, `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` (with clear in-use permission rationale); storage/media/overlay permissions explicitly blocked.
- [x] **Backup disabled for token safety:** `android.allowBackup: false`
- [x] **HTTPS production endpoints only:** `https://thatha-prod.thathathotam.com` & `https://thathathotam.com`
- [x] **New cropped logo & splash configured:** Full-bleed `icon.png`, Android 12+ safe `adaptive-icon.png` (`#FAEFD8`), and `expo-splash-screen` (`#FFFFFF` premium white background)
- [x] **Automated validation passed:** `typecheck` clean, Vitest **12/12 files (48/48 tests)** passed, Expo public config validated.
- [x] **Backend running in production mode:** `ttps-api`, `ttps-web`, and `ttps-portal` online with `NODE_ENV=production` and `PAYMENTS_SANDBOX_ENABLED=false` (`/docs` closed → `404`).
- [ ] **Build Play Store App Bundle (`.aab`):** Google Play Console requires **`.aab`**, not `.apk`!
  ```bash
  cd apps/mobile
  eas build -p android --profile production
  ```
- [ ] **Keep `production-apk` APK for direct QA/testing:**
  ```bash
  cd apps/mobile
  eas build -p android --profile production-apk
  ```
- [ ] **Push matching OTA update to `production-apk` channel if old APK installs are still in use:**
  ```bash
  cd apps/mobile
  eas update --branch production-apk --message "Update TTPS logo and white splash"
  ```
- [ ] **Verify Play App Signing / upload keystore:** Confirm EAS manages the upload keystore (`eas credentials`) and enroll in Google Play App Signing.
- [ ] **Target API level:** Confirm the generated `.aab` targets Google Play's current required Android API level (Expo SDK 58 / RN 0.88 covers current requirements — verify in Play Console pre-launch report).

---

## 2. Policy & Compliance URLs (All Verified Live `200 OK`)

| Requirement | URL | Status |
| :--- | :--- | :--- |
| Privacy Policy | `https://thathathotam.com/en/privacy` | Live (`200`) |
| Terms of Service | `https://thathathotam.com/en/terms` | Live (`200`) |
| Account Deletion (Web) | `https://thathathotam.com/en/delete-account` | Live (`200`) |
| Support / Help | `https://thathathotam.com/en/help` | Live (`200`) |
| In-App Account Deletion | Profile → Legal & Privacy → **Delete Account** | Verified in `NavigationFoundationViews.tsx` |

---

## 3. Store Listing Assets & Copy

### Graphics (Ready in `apps/mobile/assets/playstore/`)
- [x] **App Icon (512×512 PNG, full-bleed):** `apps/mobile/assets/playstore/playstore-icon-512.png`
- [x] **Feature Graphic (1024×500 PNG):** `apps/mobile/assets/playstore/playstore-feature-1024x500.png`
- [ ] **Phone Screenshots (minimum 2, recommended 4–6):** Capture clean `1080×1920` or `1080×2400` screenshots from the new APK:
  1. White Splash / Welcome Carousel
  2. Discover / Home Hero with featured Tamil Nadu farms
  3. Explore Activities grid & district filters
  4. Farm Details page (photos, Patti Samayal, amenities)
  5. Booking flow & Digital QR Visit Pass
  6. Tamil language view (highlights bilingual EN/TA support)

### Suggested Listing Copy
- **App Name (max 30 chars):** `TTPS — Thatha Thottam`
- **Short Description (max 80 chars):** `Discover verified Tamil Nadu farms, village experiences & Patti Samayal dining.`
- **Full Description (paste into Play Console):**
  > Experience authentic rural Tamil Nadu with TTPS — Thatha Thottam · Patti Samayal.
  >
  > Discover verified local farms across Tamil Nadu, explore village activities, traditional crafts, organic farming workshops, farm stays, and home-cooked Patti Samayal dining — available in both English and Tamil.
  >
  > **What you can do:**
  > - Browse verified farms by district, experience type, and amenities
  > - View farm details, farmer profiles, directions, and visitor capacity
  > - Connect directly with farmers or book supported farm experiences
  > - Manage bookings and access digital QR visit passes from one place
  > - Switch effortlessly between English and Tamil
  >
  > Built to promote Tamil Nadu farmers and preserve authentic rural traditions.
- **Category:** Travel & Local
- **Contact Email:** Enter your monitored Play Console support email (matching your Privacy Policy).

---

## 4. Play Console Declarations & Review Notes

- [ ] **Data Safety Form:**
  - *Location (Approximate & Precise):* Optional, collected in-use only for finding nearby farms — not shared with third parties, not used for ads.
  - *Personal Info (Name, Email, Phone):* Collected for account creation & bookings; encrypted in transit (HTTPS/TLS).
  - *Account Deletion:* Supported both in-app (Profile → Delete Account) and via `https://thathathotam.com/en/delete-account`.
- [ ] **App Access (Review Credentials):** Provide a dedicated non-admin customer reviewer account (email + password) in Play Console → App access so Google reviewers can sign in and test booking/profile screens without OTP barriers.
- [ ] **Content Rating (IARC):** Complete questionnaire (Travel/Lifestyle utility, no user-generated public chat/ads/violent content).
- [ ] **Target Audience & Content:** 18+ / General audience (not designed for children under 13).
- [ ] **Ads Declaration:** Select **No, my app does not contain ads**.
- [ ] **Financial / Payment Features:** Confirm live Razorpay production credentials (not `rzp_test_*`) and live Brevo email API key are active on `https://thatha-prod.thathathotam.com` before public production rollout.

---

## 5. Final QA on Physical Device Before Submitting

- [ ] Install the fresh `production-apk` (`versionCode: 2`) on a physical Android device.
- [ ] Confirm launcher icon has **zero white corners** and fits cleanly inside Android circle/squircle masks.
- [ ] Confirm cold launch shows **premium white (`#FFFFFF`) splash** with centered logo and zero clipped text.
- [ ] Test Welcome Carousel → Login / Register → Discover → Explore Activities → Farm Details → Location permission prompt.
- [ ] Confirm English ↔ Tamil switching works cleanly.
- [ ] Confirm Privacy Policy, Terms, Help, and Delete Account modal all open properly.
- [ ] Check Play Console **Internal Testing** / **Closed Testing** pre-launch report (14-day / 12-tester rule applies to new personal Play developer accounts before Production access).
