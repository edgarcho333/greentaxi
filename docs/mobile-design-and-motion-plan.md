# Green Taxi Mobile — Design & Motion Upgrade Plan (Codex Spec)

> **Purpose:** Actionable visual design and motion specification for the Expo / React Native passenger app (`mobile/`). Built on `react-native-reanimated` 4 + `expo-haptics` while preserving Green Taxi's signature 3D illustrated identity.

---

## 1. Non-Negotiable Rules & Guardrails

1. **Preserve ALL 3D Illustrated Artwork:** Never strip or replace the bespoke visual assets in `mobile/assets/journey/`:
   - `cover.png`, `logo.png` (Hero banner)
   - `bag.png`, `pet.png`, `parcel.png`, `car.png` (Extra service 3D cards)
   - `taxi.png`, `order.json` (Signature `შეკვეთა` road CTA button)
   - `day.png`, `night.png`, `car.png` (Ticket detail header in `booking.tsx`)
2. **No `Animated.createAnimatedComponent(Pressable)` with function `style`:** Passing `style={(p) => [...]}` to an `AnimatedPressable` silently drops layout styles (`flex`, `flexDirection`, `width`, `borderRadius`, `backgroundColor`) on React Native Web and can distort native layout. Always use plain `<Pressable>` or wrap an inner `Reanimated` `Animated.View` while keeping layout styles on the outer container.
3. **React 19 Strict ESLint (`react-hooks/refs`):** Never read `.current` of a ref during render. Store `Animated.Value` in `useState(() => new Animated.Value(...))` or use Reanimated `useSharedValue(...)` + `useAnimatedStyle(...)`.
4. **Reduced Motion:** Every animation MUST check `useReducedMotion()` and degrade cleanly to instant state transitions.
5. **Scope Isolation:** Keep edits strictly inside `mobile/`. Do not modify `src/` (web), `/admin`, or `/driver` unless explicitly requested.
6. **Mandatory Visual Verification:** Before finishing any UI/motion task:
   - Run `cd mobile && npm run typecheck && npm run lint` (must exit 0 with 0 warnings).
   - Verify on the live Android Emulator (`green_taxi` AVD) and inspect screenshots via `adb exec-out screencap -p` (both top hero + scrolled services/CTA + ticket detail screen).

---

## 2. Visual Design System (Botanical Emerald + Tactile Alabaster)

| Token | Value | Role |
|---|---|---|
| `paper` (canvas) | `#f3f6f2` | Soft botanical alabaster page background so white cards lift cleanly |
| `fog` (card surface) | `#ffffff` | Pure white elevated cards (`borderRadius: 16–22`) |
| `line` (hairline border) | `#e1eae0` | Crisp 1px card/input borders |
| `green` (brand primary) | `#0a6334` | Deep botanical emerald (active states, icons, links, checks) |
| `pine` (display ink) | `#053b22` | Section headers, numerals, strong brand anchors |
| `selected` (soft fill) | `#e8f6e8` | Active day pill, active tab icon capsule, soft emerald highlights |
| `mint` (bright accent) | `#ccf5a5` | Hero time on dark emerald, road pins (`#b3f254`) |
| `ink` / `gray` | `#12231a` / `#5a6e61` | Primary readable text & calm secondary copy |
| Gradients (`leaf` / `hour` / `road`) | `#1b8b42 → #0d6835 → #064825` | Rich emerald pills & CTA (avoid 2014 neon lime `#88cb24`) |
| Elevation | `0px 8px 22px -8px rgba(6, 58, 34, 0.08)` | Cool emerald-tinted diffused shadows (never muddy brown) |

**Typography & Numerals:**
- Georgian headings/labels: `BPG` (caps) + `FiraGO` (`400` / `600` / `700`).
- English/Russian headings & all numerals (times, seat count, phone, booking ID): `InterBold` with `fontVariant: ['tabular-nums']`.

---

## 3. Current Baseline (Already Implemented in `mobile/src/`)

- Polished botanical emerald + alabaster theme across `ui.tsx`, `Journey.tsx`, `ServiceArt.tsx`, `PhoneField.tsx`, `_layout.tsx`, `index.tsx`, `booking.tsx`, `PrivateLinks.tsx`.
- Sliding emerald route pill (`გორი → თბილისი` ↔ `თბილისი → გორი`) with crisp white `→` arrow.
- Passenger counter (`− 1 +`) spring pop.
- 3D service cards (`bag`, `pet`, `parcel`, `car`) spring lift (`scale 1.09`, `-3deg`) + checkmark pop.
- Time-slot pulsing `ShimmerSlots` skeleton + staggered entrance (`StaggerSlot`).
- Scroll-linked parallax on `Cover` + periodic shimmer sweep on `BookButton`.
- Local `1h` + `15m` departure reminders (`reminders.ts`), floating in-app `Toast` (`Toast.tsx`), active trips tab badge (`_layout.tsx`).

---

## 4. Next-Level Motion & Visual Roadmap (For Codex Implementation)

### 4.1 Native 120fps Reanimated 4 Worklet Springs + Haptics
- Install `expo-haptics` via `npx expo install expo-haptics` (safe no-op on Web).
- Upgrade interactive controls (`Tap`, `Choice`, `ServiceCard`, `BookButton`) to Reanimated 4 `useSharedValue` + `withSpring` (`{ damping: 18, stiffness: 260, mass: 0.8 }`) running natively on the UI thread at 60/120fps.
- Pair tactile haptics with physical motion:
  - Route toggle, day toggle, time slot pick, passenger `−`/`+`: `Haptics.selectionAsync()`
  - 3D service card toggle: `Haptics.impactAsync(ImpactFeedbackStyle.Light)`
  - Order submitted / confirmed: `Haptics.notificationAsync(NotificationFeedbackType.Success)`
  - Validation error: `Haptics.notificationAsync(NotificationFeedbackType.Warning)`

### 4.2 Living Hero Cover & Sheet Polish (`Journey.tsx` + `index.tsx`)
- Keep `cover.png` and `logo.png`; add a subtle continuous ambient motion (e.g., ultra-gentle `1.0 → 1.02` slow breathing scale over 7s on the scenic background, paused when scrolled past or reduced-motion is on).
- Smooth top edge contrast scrim (`rgba(255,255,255,0.22)` → transparent) behind the logo & frosted language capsule so they remain crisp across every screen height.
- Animate the language switcher active highlight (`🇬🇪` / `🇬🇧` / `🇷🇺`) with a smooth sliding white/emerald capsule.

### 4.3 Smooth Layout Transitions & Accordions (`index.tsx`)
- Wrap route body switch (`გორი → თბილისი` form vs `თბილისი → გორი` office call card) and `გაუქმების პირობები` policy accordion with Reanimated `entering={FadeInDown.duration(200)}` / `exiting={FadeOutUp.duration(150)}` + `layout={LinearTransition.springify().damping(20).stiffness(220)}`.
- Rotate the policy chevron smoothly (`0deg → 180deg`, 180ms) on toggle.
- When `ქუჩა და სახლის ნომერი` or `ტელეფონი` fails validation, play a crisp horizontal micro-shake (`0 → -6 → 6 → -4 → 4 → 0`, 260ms) on the invalid field to guide the user's eye immediately.

### 4.4 In-Place `შეკვეთა` CTA Morph & Taxi Journey (`Journey.tsx`)
- Keep the signature dashed road, pins, white `შეკვეთა` SVG lettering, and `taxi.png`.
- On submit:
  1. The white taxi glides smoothly along the dashed curve from the left Gori pin toward the right Tbilisi pin (`700ms` ease-in-out).
  2. Upon API success (`200`), briefly morph the button fill/content into a crisp `✓ მიღებულია · №{id}` confirmation state (`350ms`) before navigating to `/booking?id=...`, creating an unmistakable physical sense of completion.

### 4.5 Living Ticket Detail Screen (`app/booking.tsx`) & Trips List (`history.tsx`)
- **Ticket Header (`booking.tsx`):**
  - Keep `day.png` / `night.png` + `car.png`. Add a gentle continuous floating suspension motion (`translateY: 0 → -2.5px → 0`, 2.2s ease-in-out) on `car.png` while the booking is upcoming (`waiting` or `confirmed`).
  - Add a subtle pulsing live indicator dot next to `მოლოდინში` (amber pulse) and `დადასტურებულია` (emerald pulse) status badges.
  - On confirmed bookings with an active free-cancellation deadline, render a slim visual progress bar showing time remaining until the 1-hour cutoff.
- **Trips List (`history.tsx`):**
  - Staggered card entrance (`FadeInDown.delay(index * 45).springify()`) when loading upcoming trips and history.
  - Smooth pull-to-refresh (`RefreshControl` tinted in `#0a6334`) on both `bookings` and `booking` screens.

### 4.6 Bottom Tab Bar Micro-Interactions (`app/_layout.tsx`)
- Add a spring bounce (`scale: 0.88 → 1.08 → 1.0`) to the active tab icon capsule when switching tabs.
- Pulse the emerald active-trips badge gently once whenever `activeCount` increases.

---

## 5. Motion Timing Reference

| Interaction | Timing / Spring | Notes |
|---|---|---|
| Press detent / toggle / checkbox | `110–160ms` or `spring(damping: 18, stiffness: 280)` | Instant physical feel |
| Sliding segmented pill (Route / Language) | `180–220ms` spring (`damping: 20, stiffness: 240`) | Crisp glide, minimal overshoot |
| 3D Service card lift + checkmark pop | `spring(damping: 15, stiffness: 240)` | Playful micro-bounce |
| Staggered time slots / trip cards | `24–45ms` stagger, `200ms` fade+slide (`+7px → 0`) | Cap stagger after 10 items |
| Accordion / route switch layout | `180–240ms` `LinearTransition.springify()` | No abrupt height jump |
| Validation micro-shake | `260ms` (`±6px → ±4px → 0`) | Paired with Warning haptic |

---

## 6. Verification & Release Commands

```bash
# 1. Static checks (must exit 0 with 0 warnings)
cd "/Users/kapana/Desktop/infinty/green taxi/mobile"
npm run typecheck
npm run lint

# 2. Live visual check on Android Emulator (green_taxi AVD)
adb -s emulator-5554 reverse tcp:8081 tcp:8081
adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:8081"
adb -s emulator-5554 exec-out screencap -p > /tmp/greentaxi-check.png

# 3. Cloud release to iOS TestFlight (auto-submit, no 2FA via API Key 7GNT28RD37)
EAS_BUILD_NO_EXPO_GO_WARNING=true npx --yes eas-cli@latest build --platform ios --profile production --auto-submit --non-interactive

# 4. Cloud release for Android APK (preview) or Play Store AAB (production)
npx --yes eas-cli@latest build --platform android --profile preview --non-interactive
```
