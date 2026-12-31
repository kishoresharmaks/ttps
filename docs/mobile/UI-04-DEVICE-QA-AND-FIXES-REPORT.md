# TTPS Android App — Physical Device QA & Homepage UI Fixes Report

**Device:** Nothing Phone (2a) (`A142` / `PacmanIND`, serial `00079346Q000534`)  
**OS / Display:** Android 17 (API 37), `1084x2412`, override density `375`  
**Installed Build Tested:** EAS Preview APK `6e319592-0524-418a-971e-49e4510cb8f0` (`com.thathathotam.ttps`)  
**Screens Inspected:** `Discover` (EN top/mid/bottom, TA top), `Explore`, `FarmDetails`, `My Bookings`, `Groups & Points`, `Profile`  
**Runtime Logcat (`ReactNativeJS:W ReactNative:W`):** Clean (no JS/RN warnings or errors captured)

---

## 1. Issues Found on Device & Fixed in Code

| # | Severity | Screen / Area | Issue Observed on Android 17 Device | Root Cause | Fix Applied |
|---|---|---|---|---|---|
| 1 | **Critical** | All screens (Top) | Status bar clock, notifications, Wi-Fi, and signal icons rendered **white on `#FAF9F6` Warm Alabaster** (virtually invisible except battery). | No `<StatusBar barStyle="dark-content" />` configured. | Added `<StatusBar barStyle="dark-content" />` in `apps/mobile/src/navigation/AppNavigator.tsx`. |
| 2 | **Critical** | All tabs (Bottom) | Android gesture navigation pill **overlapped directly across the `My Bookings` tab label**. | `tabBarStyle` hardcoded `height: sizes.tabBarHeight` (`62`) without accounting for `useSafeAreaInsets().bottom`. | Updated `MainTabsNavigator` in `apps/mobile/src/navigation/AppNavigator.tsx` to use `height: sizes.tabBarHeight + insets.bottom`, `paddingBottom: Math.max(insets.bottom, 8)`, `paddingTop: 6`, and `marginTop: 2` on `tabBarLabelStyle`. |
| 3 | **High** | `Discover` (Top) | Large (~100px) blank cream gap above the hero card compared to other tabs. | **Double top safe-area inset:** `AppNavigator` already wraps in `<SafeAreaView edges={['top']}>`, and `DiscoverScreen` also added `paddingTop: Math.max(insets.top, spacing.sm)`. | Removed duplicate `useSafeAreaInsets()` top padding in `apps/mobile/src/screens/DiscoverScreen.tsx`; set `paddingTop: spacing.sm`, `paddingHorizontal: 18`, `gap: spacing.lg`. |
| 4 | **Medium** | `Discover` Hero | `EN` toggle rendered as a circle while `தமிழ்` rendered as a wider oval pill (uneven visual weight). | Separate chips with `minWidth: 44, minHeight: 44` caused unequal shapes. | Replaced with a unified frosted segmented pill group (`langGroup`) in `apps/mobile/src/components/home/HomeHeroSection.tsx` with equal-height pill segments and `hitSlop={6}` to preserve accessible touch targets. |
| 5 | **Medium** | `Discover` Above-the-Fold Rhythm | `Experience Categories` cards were partially cut off below the fold on initial load. | Combined effect of double top padding + taller hero/quick-action minimum heights. | Tuned `HomeHeroSection` (`minHeight: 264`, tighter internal gap), `QuickActionRow` (`minHeight: 120`, `borderRadius: 20`), and `DiscoverScreen` section gap (`spacing.lg`). |
| 6 | **Low** | `Explore` | Count label read `"Showing 1 farms"` (plural noun for 1 result). | Hardcoded `"farms"` string. | Updated `apps/mobile/src/screens/ExploreScreen.tsx` to output `"farm"` when count is `1` and `"farms"` otherwise. |

---

## 2. Additional Observations (Not Modified — Out of Scope for Homepage Fix)

- **`FarmDetails` bottom content:** Android gesture indicator slightly overlaps scrolling cards at the very bottom edge (no bottom inset spacer on stack-only screens).
- **`FarmDetails` `Contact & Directions`:** `Copy Link` wraps onto an orphan second row beneath `Call Farmer`, `WhatsApp`, `Directions`, and `Share`.
- **`FarmDetails` `Experiences & Pricing`:** Shows both a `"Select & Book"` button and a `"Check Availability & Book"` button for the same single experience.
- **Hero / Spotlight image repetition:** Only 1 published farm exists on the preview server (`Thatha Coconut & Patti Samayal Farm`), so both the hero and spotlight legitimately display that farm's cover photograph; adding more published farms will populate `More Verified Farms`.

---

## 3. Verification Results

| Check | Command | Result |
|---|---|---|
| Mobile ESLint | `pnpm --filter @ttps/mobile lint` | **Passed** (0 errors, 0 warnings) |
| Mobile TypeScript | `pnpm --filter @ttps/mobile typecheck` | **Passed** (0 errors) |
| Mobile Unit Tests | `pnpm --filter @ttps/mobile test` | **Passed** — 11 test files, 44/44 tests passed |

*Note: On the first typecheck run, React Native 0.88.2 generated types rejected `backgroundColor`/`translucent` props on `<StatusBar>`; updated to `<StatusBar barStyle="dark-content" />` for Android edge-to-edge compatibility.*

---

## 4. Next Step

Rebuild the Android preview APK via EAS (`eas-cli build --platform android --profile preview`) and install it on `00079346Q000534` to visually verify the dark status bar icons, bottom gesture-bar clearance, removed top gap, and unified `EN`/`தமிழ்` toggle on device.
