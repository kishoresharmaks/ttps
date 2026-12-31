# TTPS Android App — UI-03: Complete Premium Homepage Redesign Report

**Package:** `@ttps/mobile` (`apps/mobile`)  
**Platform:** Android only  
**Design System:** Vayal Organic Modernism  
**Status:** Implemented & Verified (automated checks + Metro Android export; physical-device visual QA pending)

---

## 1. Components Created & Files Modified

### Created (`apps/mobile/src/components/home/`)
- `home-helpers.ts` — Pure helpers (`getCoverMediaUrl`, `selectSpotlightFarm`, `getPartnerBrandLabel`, `getCategoryIconName`) and complete English/natural Tamil `HOME_COPY`.
- `HomeHeroSection.tsx` — Branded Vayal hero card with real farm cover photo backdrop (when available) + `colors.heroOverlay` scrim, organic layered deep-green fallback surface, TTPS badge, `EN`/`TA` language pills (`>= 44dp` touch targets), prominent `display` headline, supporting copy, terracotta `Explore Farms` CTA, and verified-farms micro-note.
- `QuickActionRow.tsx` — Two-column equal-width quick-action cards (**Group Visit** in Deep Harvest Green and **Visit Points** in Soft Sage), both using `AppIcon` and navigating to `GroupsRewards`.
- `FeaturedFarmSpotlight.tsx` — Full-width featured verified farm card (`16:10` cover image via `FarmImage`, `Verified Farm` badge, category & partner-brand pills preserving Independent Network Partner identity, location with `map-pin`, real farm-stay/dining/group-suitable metadata chips, and `View Farm` CTA bar).
- `GroupProgramsBanner.tsx` — Warm terracotta-tinted School & Institutional Group Programs banner with `Explore Group Programs` CTA routing to `GroupsRewards`.
- `WhyChooseTtpsSection.tsx` — 2x2 grid of 4 grounded trust pillars (*Verified Rural Farms*, *Direct Farmer Support*, *Authentic Patti Samayal*, *Secure Visit Passes*) using `AppIcon` in `colors.softSage` circular badges.
- `index.ts` — Barrel export.
- `home.test.ts` — Unit tests covering spotlight/cover selection, Independent Network Partner branding, category icon mapping, real filter query params, bilingual copy completeness, and section callbacks (7 tests).

### Modified
- `apps/mobile/src/screens/DiscoverScreen.tsx` — Rebuilt in the exact A→H homepage order using the new section components, `useSafeAreaInsets`, rounded search input with `search` icon and `sliders` filter trigger, real quick-filter chips (`Farm Stay`, `Village Dining`, `Group Suitable`), horizontal category cards, activity/district chips, spotlight + `More Verified Farms` strip (excluding duplicate spotlight farm), Group Programs banner, Why Choose TTPS, and existing Bookings callout.
- `apps/mobile/src/components/FarmImage.tsx` — Added optional `aspectRatio` and `borderRadius` props (backward compatible).
- `apps/mobile/src/navigation/navigation.types.ts` — Added optional `hasDining`, `hasFarmStay`, and `groupVisitSuitable` fields to `MainTabParamList['Explore']`.
- `apps/mobile/src/screens/ExploreScreen.tsx` — Extended `ExploreInitialParams` and synced `hasDining`, `hasFarmStay`, and `groupVisitSuitable` when passed from `DiscoverScreen`.

---

## 2. Design Decisions

- **Vayal Organic Modernism Tokens Only:** Reused `#FAF9F6` (`warmAlabaster`), `#133822` (`deepHarvestGreen`), `#D4652F` (`terracottaAccent`), `#F2ECE1` (`sandSurface`), `#E7EFE9` (`softSage`), `#FDF2EC` (`warmTerracottaTint`), and `rgba(19, 56, 34, 0.72)` (`heroOverlay`).
- **Typography & Tamil Wrapping:** Kept `allowFontScaling` enabled and used `minHeight` rather than restrictive fixed heights so multi-line Tamil strings wrap cleanly without clipping.
- **Zero Fake Data & Zero New Dependencies:** No invented ratings, discounts, prices, or live availability counts. Zero external icon/image/gradient packages added.
- **No Duplicate Spotlight Card:** `More Verified Farms` filters out the spotlight farm so users do not see the same card twice consecutively.

---

## 3. API & Navigation Preservation

- **Preserved APIs:** `fetchMobileFarmsPage({ limit: 6 })`, `fetchMobileDistricts()`, `fetchMobileCatalogues()`, `trackMobileEvent({ eventType: 'search', locale, searchQuery })`, and `resolveMobileMediaUrl()`.
- **Real Filters Only:** Quick-filter chips (`hasFarmStay`, `hasDining`, `groupVisitSuitable`) use existing `PublicFarmsFilterParams` supported by the backend and `ExploreScreen`.
- **Preserved Navigation & Rules:**
  - 5-tab bottom navigation (`Discover`, `Explore`, `MyBookings`, `GroupsRewards`, `Profile`); no `Trips` tab.
  - `Group Visit`, `Visit Points`, and `GroupProgramsBanner` reuse `onOpenGroupsRewards` (`GroupsRewards`).
  - `FeaturedFarmSpotlight` and `FarmCard` open `FarmDetails` with the farm `slug` and preserve `partnerBrandName` when `partnerType === 'INDEPENDENT'`.
  - Bookings callout continues navigating to `MyBookings`.
  - No private farmer personal data displayed.
  - Backend, Prisma schema, customer web, portals, auth, payments, Razorpay, QR passes, cancellations, and refunds were not modified.

---

## 4. Verification Results

| Check | Command | Result |
|---|---|---|
| Mobile ESLint | `pnpm --filter @ttps/mobile lint` | **Passed** (0 errors, 0 warnings) |
| Mobile TypeScript | `pnpm --filter @ttps/mobile typecheck` | **Passed** (0 errors) |
| Mobile Unit Tests | `pnpm --filter @ttps/mobile test` | **Passed** — 11 test files, 44/44 tests passed (`home.test.ts`: 7 tests) |
| Android Metro Export | `pnpm --filter @ttps/mobile exec expo export --platform android --output-dir .expo-ui03-check` (cleaned after run) | **Passed** — 1340 modules bundled into `_expo/static/js/android/index-e3693df974b19f99c76ef9238b0789c7.hbc` (`3.8MB`) |

*Note: During implementation, `StyleSheet.absoluteFillObject` was caught by `tsc` under React Native 0.88.2 generated types and replaced with `StyleSheet.absoluteFill`; `home.test.ts` was also updated to match `MobileFarmCardItem` (`villageArea`, `partnerType: 'NONE'`) and mock `expo-secure-store`.*

---

## 5. Known Visual Limitations

- **Hero & Farm Photography:** The app ships no bundled farm photographs. When backend farms return cover media, `HomeHeroSection` and `FeaturedFarmSpotlight` display them; when offline or no cover image exists, they render the Vayal deep-green organic surface / sand emblem fallback.
- **Native Device QA Not Performed:** Physical Android device / emulator screenshots were not captured during this session (no emulator/device check was run).

---

## 6. Remaining Work for UI-04

- Physical Android device visual inspection (narrow screens, font scaling, Tamil wrapping, real backend farm photos, hero contrast, pull-to-refresh, gesture-bar spacing).
- Apply any visual refinements requested from device screenshots or extend Vayal polish to secondary screens (if scoped as UI-04).
