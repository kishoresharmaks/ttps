# TTPS Android App — UI-01: Homepage UI Audit

**Mode:** READ-ONLY Audit  
**Package:** `@ttps/mobile` (`apps/mobile`)  
**Platform:** Android only  
**Design System:** Vayal Organic Modernism

---

## 1. Current Homepage Architecture

The customer mobile homepage is implemented in `apps/mobile/src/screens/DiscoverScreen.tsx` (352 lines) and hosted as the initial `Discover` tab inside `apps/mobile/src/navigation/AppNavigator.tsx`.

### Current Section Flow in `DiscoverScreen.tsx`
1. **Header (`AppHeader`):** Displays badge (`TTPS • Tamil Nadu` / Tamil), title (`Discover Authentic Farms`), subtitle, and `EN` / `TA` language toggle pills.
2. **Search Card (`AppCard` variant `sand`):** Single `AppInput` (`Search farms, village, city...`), `Search` button (calls `trackMobileEvent` and navigates to `Explore`), and `Explore All` secondary button.
3. **Featured Farms (Horizontal `ScrollView`):** Renders `farms.slice(0, 6)` using `FarmCard` with `compact` prop; displays `LoadingView`, `ErrorState`, or `EmptyState` as appropriate.
4. **Farm Categories:** Horizontal wrapping chip list derived from `catalogues.filter((c) => c.category === 'FARM_CATEGORY')`, tapping navigates to `Explore` with `{ categoryCode }`.
5. **Popular Farm Activities:** Horizontal wrapping chip list derived from `catalogues.filter((c) => c.category === 'ACTIVITY_TAG')`, tapping navigates to `Explore`.
6. **Live Districts:** Horizontal wrapping chip list from `fetchMobileDistricts()`, tapping navigates to `Explore` with `{ districtId }`.
7. **Bookings Callout (`AppCard` variant `tint`):** `"Already have a booking?"` prompt with `"View My Bookings"` button navigating to `MyBookings`.

---

## 2. Existing Component Inventory

### Shared UI Primitives (`apps/mobile/src/components/ui/`)
- `AppButton.tsx` — Primary, secondary, and ghost/outline touchable buttons.
- `AppCard.tsx` — Surface container supporting `default`, `sand`, and `tint` variants with border radius and elevation.
- `AppHeader.tsx` — Screen header with optional badge, title, subtitle, and right-side action slot (currently used for `EN`/`TA` toggle).
- `AppInput.tsx` — Text input with label and Vayal styling.
- `AppText.tsx` — Typography wrapper consuming `theme/typography.ts` and `theme/colors.ts`.
- `EmptyState.tsx` — Standardized empty view with message and optional action.
- `ErrorState.tsx` — Standardized error view with retry callback.
- `LoadingView.tsx` — Standardized loading indicator view.
- `index.ts` — Barrel export.

### Domain Components (`apps/mobile/src/components/`)
- `FarmCard.tsx` — Renders `FarmImage`, category pill, partner branding pill (preserving `partnerBrandName` when `partnerType === 'INDEPENDENT'`), bilingual farm name, city/district, and `hasDining` / `hasFarmStay` / `approvedCapacity` metadata. Supports `compact` mode.
- `FarmImage.tsx` — Wraps React Native `Image` using `resolveMobileMediaUrl(url)` with a sand-colored fallback emblem placeholder on missing or failed image loads.

---

## 3. Existing Dependency and Styling Inventory

### Installed Dependencies (`apps/mobile/package.json`)
- **Core:** `expo ~58.1.4`, `react 19.3.0`, `react-dom 19.3.0`, `react-native 0.88.2`, `react-native-web ^0.21.4`, `typescript ~6.0.3`
- **Navigation:** `@react-navigation/native ^7.5.4`, `@react-navigation/native-stack ^7.21.3`, `@react-navigation/bottom-tabs ^7.23.0`, `react-native-safe-area-context ~5.11.1`, `react-native-screens ~4.31.0`
- **Vector & QR:** `react-native-svg 15.16.0`, `react-native-qrcode-svg ^6.3.59`
- **Native Capabilities:** `react-native-razorpay ^3.0.0`, `expo-secure-store ~58.0.4`, `expo-location ~58.0.24`, `expo-clipboard ~58.0.4`, `expo-splash-screen ~58.0.15`, `expo-dev-client ~58.0.23`

### Icon, Image & Animation Assessment
- **Icons:** Neither `@expo/vector-icons` nor `lucide-react-native` is installed. `react-native-svg` (`15.16.0`) **is** already installed and verified in the EAS Preview APK build, which is sufficient for rendering crisp custom SVG icons (bottom tabs, search, filter, group visit, loyalty points, verification badges, and Why Choose TTPS icons) with **zero new dependencies**.
- **Images:** Standard React Native `Image` via `FarmImage.tsx` is installed and sufficient; `expo-image` is not required.
- **Animations / Gradients:** `expo-linear-gradient` and `react-native-reanimated` are not installed. Solid layered surfaces, subtle borders, and `Animated` from `react-native` are sufficient without risking native build regressions.

### Current Styling & Theme Tokens (`apps/mobile/src/theme/`)
- `colors.ts`: `warmAlabaster: '#FAF9F6'`, `deepHarvestGreen: '#133822'`, `terracottaAccent: '#D4652F'`, `sandSurface: '#F2ECE1'`, plus semantic text, border, surface, and status tokens.
- `typography.ts`: `display` (28), `h1` (22), `h2` (18), `h3` (16), `body` (15), `bodySmall` (13), `label` (13), `caption` (11), `button` (14) mapped to `sans-serif` / `sans-serif-medium` on Android.
- `spacing.ts`: `xxs: 4`, `xs: 8`, `sm: 12`, `md: 16`, `lg: 20`, `xl: 24`, `xxl: 32`; `sizes`: `minTouchTarget: 44`, `buttonHeight: 46`, `buttonHeightCompact: 44`, `inputHeight: 48`, `iconSm: 16`, `iconMd: 20`, `iconLg: 24`, `tabBarHeight: 62`.
- `radius.ts`: `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `pill: 999`.
- `shadows.ts`: Android `elevation: 2` (`card`) and `elevation: 4` (`raised`).

---

## 4. Existing Image and Asset Inventory

- **Bundled Static Assets (`apps/mobile/assets/`):** `icon.png`, `adaptive-icon.png`, `splash-icon.png` only. No bundled farm photos are shipped in the app binary.
- **Dynamic Backend Media:** Farm photography is fetched from backend `farm.media` (`Array<{ id: string; url: string; isCover: boolean }>`) and resolved via `resolveMobileMediaUrl(url)` against `EXPO_PUBLIC_API_URL` (`http://127.0.0.1:4000` fallback).
- **Fallback Behavior:** `FarmImage.tsx` displays a warm sand placeholder emblem when `url` is null/empty or fails to load.

---

## 5. Current API and Navigation Dependencies

### API Calls Used by `DiscoverScreen.tsx` (`apps/mobile/src/mobile-api.ts`)
- `fetchMobileFarmsPage({ limit: 6 })` — Returns paginated verified/published `MobileFarmCardItem[]` with `district`, `media`, `category`, `hasDining`, `hasFarmStay`, `groupVisitSuitable`, `approvedCapacity`, `partnerType`, and `partnerBrandName`.
- `fetchMobileDistricts()` — Returns live districts (`id`, `code`, `nameEn`, `nameTa`).
- `fetchMobileCatalogues()` — Returns active reference catalogues (`FARM_CATEGORY`, `ACTIVITY_TAG`, etc.).
- `trackMobileEvent({ eventType: 'search', locale, searchQuery })` — Records search analytics intent.

### Navigation Routes (`apps/mobile/src/navigation/`)
- **`MainTabParamList` (5 tabs):** `Discover`, `Explore`, `MyBookings`, `GroupsRewards`, `Profile`. *(Trips tab was permanently removed in Phase 09B and must not be restored.)*
- **`RootStackParamList`:** `MainTabs`, `FarmDetails`, `BookingAuthGate`, `BookingFlow`, `BookingHold`, `BookingPass`, `BookingCancellation`, `RefundDetails`, `BookingReview`.
- **Current `DiscoverScreen` Props:** `locale`, `onChangeLocale`, `onOpenFarm`, `onOpenExplore`, `onOpenBookings`.
  - **Gap:** `DiscoverScreen` does not currently receive an `onOpenGroupsRewards` callback from `AppNavigator.tsx`, which is needed so the Group Visit, Visit Points, and Institutional Group Programs cards can navigate directly to `GroupsRewards`.

---

## 6. Gaps Between Existing Homepage and Visual Reference

1. **No Hero Section:** Current `DiscoverScreen` starts directly with a plain `AppHeader` + sand search box rather than a rich TTPS hero banner with farm storytelling, branding badge, and primary CTA.
2. **Missing Quick-Action Cards:** No **Group Visit** and **Visit Points (Loyalty)** quick-action cards on the homepage.
3. **Search & Filter Polish:** Search bar lacks integrated search/filter icon cues and quick filter chips (e.g., `Farm Stay`, `Village Dining`, `Group Suitable` backed by existing `PublicFarmsFilterParams`).
4. **No Featured Verified Farm Spotlight Card:** Featured farms are only shown in a uniform compact horizontal strip without a prominent lead **Featured Verified Farm** card highlighting cover photography, verified badge, district, and quick preview.
5. **Missing School & Institutional Group Programs Banner:** No dedicated promotional card on the homepage routing users to `GroupsRewards` for institutional/school enquiries.
6. **Missing "Why Choose TTPS" Trust Section:** No visual 3–4 pillar trust section (e.g., Verified Rural Farms, Direct Farmer Support, Authentic Patti Samayal, Safe Gate Pass Check-in).
7. **Emoji Bottom Tab Icons:** `AppNavigator.tsx` currently uses `TabIconGlyph` (`🌿`, `🧭`, `🎫`, `🌾`, `👤`), which renders inconsistently across Android OEM fonts and lacks active/inactive vector polish.

---

## 7. Recommended Reusable Component Architecture

Create focused, reusable UI components under `apps/mobile/src/components/` without introducing external icon packages:

1. `apps/mobile/src/components/ui/AppIcon.tsx` — Lightweight vector icon component built on `react-native-svg` (`15.16.0`) supporting named icons (`home`, `compass`, `ticket`, `users`, `user`, `search`, `sliders`, `sparkles`, `shield-check`, `leaf`, `utensils`, `map-pin`, `arrow-right`, `award`) with `size` and `color` props.
2. `apps/mobile/src/components/home/HomeHeroSection.tsx` — Branded Vayal hero card with `EN`/`TA` language toggle, TTPS rural heritage headline, optional cover photo backdrop from the top featured farm (`FarmImage`) or deep harvest green organic surface, and primary CTA to `Explore`.
3. `apps/mobile/src/components/home/QuickActionRow.tsx` — Two-column equal-width quick-action cards (**Group Visit** & **Visit Points**) with SVG icons, bilingual labels, and navigation callbacks to `GroupsRewards`.
4. `apps/mobile/src/components/home/FeaturedFarmSpotlight.tsx` — Prominent lead card for the top verified farm (full-width `FarmImage` cover, verified pill, partner identity rule preserved, district, dining/stay tags, and tap-to-open `FarmDetails`).
5. `apps/mobile/src/components/home/GroupProgramsBanner.tsx` — Terracotta/harvest-accented institutional & school Group Programs banner linking directly to `GroupsRewards`.
6. `apps/mobile/src/components/home/WhyChooseTtpsSection.tsx` — Clean 2x2 or vertical list of 4 trust pillars with `AppIcon` badges in `sandSurface` containers.

---

## 8. Recommended Design Tokens and Typography

Existing tokens in `apps/mobile/src/theme/` already match the Vayal Organic Modernism palette (`#FAF9F6`, `#133822`, `#D4652F`, `#F2ECE1`). Only minor additive extensions are recommended in UI-02/UI-03:
- **Additive Color Tokens (`colors.ts`):**
  - `heroOverlay: 'rgba(19, 56, 34, 0.72)'` (legible text scrim over hero photography)
  - `softSage: '#E7EFE9'` (icon badge backgrounds for trust pillars and verified badges)
  - `warmTerracottaTint: '#FDF2EC'` (Group Programs banner surface tint)
- **Typography Scale:** Keep existing `display` (`28`), `h1` (`22`), `h2` (`18`), `h3` (`16`), `body` (`15`), `bodySmall` (`13`), `label` (`13`), `caption` (`11`), `button` (`14`). Ensure `allowFontScaling` remains enabled and multi-line Tamil strings (`TA`) do not truncate inside fixed heights (`minHeight` instead of fixed `height` on cards/chips).

---

## 9. Responsive Layout and Performance Recommendations

- **Safe Areas & Edge-to-Edge:** Preserve `SafeAreaView` / `useSafeAreaInsets` from `react-native-safe-area-context` so the hero header and `tabBarHeight` (`62`) clear Android status bars and gesture navigation bars.
- **Image Performance:** Keep `fetchMobileFarmsPage({ limit: 6 })` lightweight; render only cover images (`media.find(m => m.isCover) ?? media[0]`) with `resizeMode="cover"` and explicit aspect ratios (`16/9` or `16/10`) to avoid layout shift.
- **Touch Targets:** Maintain `>= 44dp` (`sizes.minTouchTarget`) on all quick-action cards, language pills, category chips, and bottom tab items.
- **Scrolling:** Use a single outer `ScrollView` with `RefreshControl` on `DiscoverScreen` and keep horizontal farm/category strips non-virtualized (<= 6–10 items) to avoid nested `FlatList` warnings on Android.

---

## 10. Exact Implementation File Plan for UI-02 and UI-03

### UI-02 — Vector Icon Foundation & Bottom Navigation Polish
- **Create:** `apps/mobile/src/components/ui/AppIcon.tsx` (SVG icon set using `react-native-svg`)
- **Update:** `apps/mobile/src/components/ui/index.ts` (export `AppIcon`)
- **Update:** `apps/mobile/src/theme/colors.ts` (add `heroOverlay`, `softSage`, `warmTerracottaTint`)
- **Update:** `apps/mobile/src/navigation/AppNavigator.tsx` (replace emoji `TabIconGlyph` with `AppIcon`; pass `onOpenGroupsRewards={() => navigation.navigate('GroupsRewards')}` to `DiscoverScreen`)

### UI-03 — Vayal Homepage Redesign (`DiscoverScreen`)
- **Create:** `apps/mobile/src/components/home/HomeHeroSection.tsx`
- **Create:** `apps/mobile/src/components/home/QuickActionRow.tsx`
- **Create:** `apps/mobile/src/components/home/FeaturedFarmSpotlight.tsx`
- **Create:** `apps/mobile/src/components/home/GroupProgramsBanner.tsx`
- **Create:** `apps/mobile/src/components/home/WhyChooseTtpsSection.tsx`
- **Update:** `apps/mobile/src/screens/DiscoverScreen.tsx` (compose the new Vayal homepage sections while preserving all existing API calls, `EN`/`TA` bilingual copy, search analytics tracking, and error/loading/empty states)
- **Update/Add Tests:** Unit/component tests covering `DiscoverScreen` rendering, language toggle, and `GroupsRewards` navigation callbacks.

---

## 11. Risks and Functionality That Must Be Preserved

1. **Independent Network Partner Identity (`AGENTS.md` Rule #3):** `FarmCard` and `FeaturedFarmSpotlight` must display `farm.partnerBrandName` when `farm.partnerType === 'INDEPENDENT'` and never overwrite it with TTPS branding.
2. **Privacy (`AGENTS.md` Rule #11):** Never display private farmer email or non-public personal data on homepage cards.
3. **No Trips Tab / Trip Planner:** Keep the 5-tab structure (`Discover`, `Explore`, `MyBookings`, `GroupsRewards`, `Profile`) intact; do not reintroduce `Trips`.
4. **No Fake Ratings or Offers:** Only display verified backend fields (`approvedCapacity`, `hasDining`, `hasFarmStay`, `groupVisitSuitable`, `district`, `category`); do not invent star ratings, discounts, or live slot counts on homepage cards.
5. **Existing Flows Untouched:** Authentication, booking checkout, Razorpay payments, QR gate passes, cancellation/refunds, reviews, Group Programs, and Loyalty APIs remain completely unmodified.
6. **Android-Only Target:** All layout, shadow (`elevation`), and dependency choices remain Android-only without adding iOS configuration or unnecessary native dependencies.
