# Design System: TTPS — Thatha Thottam Patti Samayal (Customer & Public Web)

## 1. Visual Theme & Atmosphere
- **Direction:** Organic Modernism & Cinematic Rural Luxury for Tamil Nadu farm discovery, traditional village culinary experiences, verified reservations, and QR gate passes.
- **Density:** Gallery-Balanced (4/10) — spacious padding, clear spatial separation, max 65ch narrative width, zero dashboard clutter.
- **Motion:** Fluid Choreography with GSAP ScrollTrigger on the showcase landing, spring physics (`stiffness: 260, damping: 24`) via Motion (`MotionConfig reducedMotion="user"`), and isolated React Three Fiber ambient light particles on the hero only.

## 2. Color Palette & Functional Roles
- **Warm Cream (`#F5F1E7`):** Primary page canvas background across all public and customer routes.
- **Forest Green (`#244B35`):** Header canopy, subpage hero banners, primary structural surfaces, primary buttons on cream surfaces.
- **Deep Charcoal Green (`#25342B`):** Primary ink text, footer ground, dark caption strips. Never use pure `#000000`.
- **Harvest Gold (`#D7A85B`):** Singular bright accent for primary hero CTAs, active filter states, star/highlight indicators, and focus rings (`#D7A85B`).
- **Leaf Green (`#6F8F48`):** Secondary natural botanical accent for location markers and subtle highlights.
- **Earth Brown (`#79543B`):** Muted editorial eyebrow labels, secondary location metadata, warm ink illustrations.

## 3. Typography Rules
- **Display & UI:** `Noto Sans` paired with `Noto Sans Tamil` — regular/clean sans hierarchy driven by weight and spacing (`tabular-nums` for capacities, prices, dates, and counts).
- **Mono:** System monospace exclusively for Booking Codes and cryptographic QR Pass signatures.
- **Prose Measure:** Maximum `65ch` on descriptive stories, legal policies, and help articles with relaxed line-height.

## 4. Component Stylings
- **Buttons:** Pill-shaped (`rounded-full`) or clean rounded (`rounded-xl`) actions with tactile `active:scale-[0.98]`, minimum `44px` touch target on interactive controls, crisp `#D7A85B` focus ring, zero neon outer glows.
- **Cards:** Warm Cream or crisp pure white (`#FFFFFF`) over `#F5F1E7` bordered with `1px solid rgba(37, 52, 43, 0.10)` and soft canopy-tinted shadow.
- **Subpage Headers:** Unified Deep Forest Green (`#244B35`) banner band with subtle organic SVG wave transitioning smoothly into `#F5F1E7`.
- **Inputs & Selects:** Clear top label, `min-h-[44px]` height, crisp `border-[#25342B]/20` border, `#244B35` focus border, clean inline error alerts.

## 5. Accessibility & Responsive Rules
- Single-column collapse below `768px`, zero horizontal scroll (`overflow-x-clip`), `min-h-[44px]` tap targets, visible keyboard focus rings, full `en` / `ta` parity, and `prefers-reduced-motion` support everywhere.
