# GrabMySeat UI Design System

Strict, opinionated specification inspired by BookMyShow's transactional cinema UI.
This document is normative. Where a component and this document disagree, this
document wins and the component is a bug.

The single source of truth for tokens is `frontend/src/theme/brand.js`. Nothing in
`src/components/` may hardcode a hex value, a pixel size for a branded element, or
a timing constant. Everything resolves through `brand.js`.

---

## 1. Design Principles

1. **Transactional clarity over decoration.** A user choosing seats is anxious
   about money and time. Every pixel must resolve a question: what is free, what
   is mine, what will it cost, how long do I have.
2. **One accent, used sparingly.** Crimson is the only chromatic action colour.
   If everything is crimson, nothing is urgent.
3. **State is legible at a glance and without colour.** Seat state is encoded by
   shape, fill, and border as well as hue, so it survives greyscale and
   colour-vision deficiency.
4. **Motion confirms, never performs.** Movement exists to explain a state
   change. No decorative loops, no entrance choreography, no bounce.
5. **Density with air.** Cinemas are dense. Use tight geometry and generous
   whitespace between groups, never cramped padding inside a control.

---

## 2. Colour System

### 2.1 Palette

| Token | Hex | Role |
|---|---|---|
| `brand.primary` | `#F84464` | BookMyShow crimson. Primary action, seat selection, price emphasis. |
| `brand.secondary` | `#333545` | Rich dark charcoal navy. App bar, screen surface, footer. |
| `brand.canvas` | `#F2F2F2` | Subtle off-white page background. |
| `status.success` | `#4ABD5D` | Seat selection / showtime availability / confirmed state. |
| `status.muted` | `#E5E7EB` | Booked / sold-out seats, disabled chips, skeleton fills. |
| `status.warning` | `#D97706` | Countdown at 3 minutes, lock expiring soon. |
| `status.danger` | `#DC2626` | Countdown at 1 minute, lock expired, destructive confirm. |

### 2.2 Derived neutrals

Only these are permitted for text, borders, and surfaces beyond the palette:

| Token | Hex | Use |
|---|---|---|
| `ink.strong` | `#1A1B25` | Headings, seat identifiers, price. |
| `ink.default` | `#4A4C5C` | Body copy, metadata. |
| `ink.subtle` | `#7A7C8C` | Timestamps, captions, helper text. |
| `line.hairline` | `#E2E3E8` | 1px dividers, card borders. |
| `surface.raised` | `#FFFFFF` | Cards, drawers, modals. |

### 2.3 Forbidden

- **No neon gradients.** No multi-hue linear gradients anywhere.
- **No purple, violet, magenta, indigo, or teal.** These are not in the palette.
  If a hue is not listed above, it does not exist.
- **No glassmorphism.** No `backdrop-blur`, no `backdrop-filter`, no translucent
  white panels over blurred imagery. App bar and drawers are opaque.
- **No arbitrary opacity on brand colours** to fake a disabled state. Use
  `status.muted` or an explicit muted token.
- **No pure `#000` or pure `#FFF` for large surfaces.** Use `brand.secondary`
  and `surface.raised`. Pure white is permitted only for a 1px focus ring.
- **No colour as the sole carrier of state.** See §5.

### 2.4 Contrast

- Body text on `brand.canvas`: minimum 4.5:1.
- Text on `brand.primary`: minimum 4.5:1 (use white).
- Text on `brand.secondary`: minimum 7:1.
- Seat state borders: minimum 3:1 against the seat fill.

---

## 3. Typography

System font stack only. No webfont download, no `@font-face` to a third party.

```
-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif
```

| Token | Size / Weight | Line height | Use |
|---|---|---|---|
| `type.display` | 28px / 700 | 1.2 | Venue name, page title. |
| `type.title` | 20px / 600 | 1.3 | Section headings, movie title in drawer. |
| `type.body` | 14px / 400 | 1.5 | Default body, genre pills. |
| `type.label` | 13px / 600 | 1.3 | Buttons, chips, row identifiers. |
| `type.meta` | 12px / 400 | 1.4 | Timestamps, certificate badges, helper text. |
| `type.price` | 16px / 700 | 1.2 | Any monetary value. `tabular-nums` always. |
| `type.mono` | 13px / 500 | 1.4 | Seat codes, showtime codes. |

All numeric UI — prices, countdowns, seat counts, time chips — uses
`font-variant-numeric: tabular-nums` so digits do not shift width.

---

## 4. Spacing, Radius, Elevation

- **Spacing scale:** 2, 4, 8, 12, 16, 24, 32, 48, 64. No other values.
- **Radius:** `4px` chips and inputs, `8px` cards, `12px` drawers, `9999px` only
  for pills and dots.
- **Elevation:** exactly two levels and nothing else.
  - `level.0` — `none`. Default.
  - `level.1` — `0 1px 2px rgba(26, 27, 37, 0.08)`. Resting cards.
  - Hover on a card is **not** a new elevation level. It is `level.1` plus a 4px lift.
- **Borders:** `1px solid line.hairline`. Never `2px` on resting state.

---

## 5. Component Geometry

### 5.1 Curved cinema screen

A concave projection arch, not a rounded rectangle.

- Built from a CSS `border-radius` with asymmetric vertical radii
  (`50% 50% 8px 8px / 14px 14px 6px 6px` equivalent) so the top edge bows.
- Fill: `brand.secondary`.
- Overlay: one low-opacity **directional** gradient from top to bottom
  (`rgba(255,255,255,0.10)` → `transparent`) to suggest screen glow. Directional
  means top→bottom or left→right. Never a two-hue gradient.
- Bottom shadow: `0 8px 16px rgba(26, 27, 37, 0.12)`, offset downward only.
- Label `SCREEN` / `ALL EYES THIS WAY` sits above the arch, `type.meta`,
  `ink.subtle`, letter-spaced `0.2em`.
- **Forbidden:** neon glow, blur, animated pulsing, radial rainbow.

### 5.2 Seat geometry

- **Seat is exactly 32×32px.** No other size for an interactive seat.
- Seat is a squircle: `border-radius: 10px 10px 8px 8px`. The lower radii are
  smaller so it reads as a seat with a base, not a generic rounded square.
- Grid gap: `8px` within a row. Aisle gap: `32px` (4× the seat gap).
- Grid uses CSS Grid with `grid-auto-flow: row`, one row per `SeatRow`.
- Row identifiers `A`–`K` in `type.mono` `ink.subtle`, fixed 24px gutter on both
  sides of the grid so rows stay optically aligned.
- Tier dividers are **hairline rules spanning the full grid width** with a centred
  `type.meta` uppercase label: `RECLINER`, `PRIME`, `CLASSIC`.

### 5.3 Seat states

| State | Fill | Border | Text | Cursor | Notes |
|---|---|---|---|---|---|
| `AVAILABLE` | `surface.raised` | `1px solid line.hairline` | — | `pointer` | Hover: border `ink.subtle`. |
| `SELECTED` | `brand.primary` | `1px solid brand.primary` | `surface.raised` | `pointer` | Own selection only. |
| `LOCKED` | `surface.raised` | `1px dashed status.warning` | — | `not-allowed` | Held by another user. Diagonal hatch overlay at 6% opacity. |
| `BOOKED` | `status.muted` | `1px solid status.muted` | — | `not-allowed` | Sold. No interaction affordance. |

- `LOCKED` and `BOOKED` are distinguished by border style (dashed vs solid),
  not by hue alone.
- Every seat has `aria-label` of the form `Row A seat 7, available`.
- Disabled seats are `aria-disabled="true"` and remain focusable so screen
  readers can enumerate the whole hall.

### 5.4 Movie card

- Poster: strict **2:3** aspect ratio (`aspect-ratio: 2 / 3`), `object-cover`.
  Skeletons must use the same ratio — a skeleton that changes shape on load is
  forbidden.
- Hover: `-translate-y-2` (a 4px lift under this system's spacing scale, where
  `-translate-y-1` would be only 2px). **No `scale`.** No bounce, no spring.
- Certificate badge: `type.meta`, `ink.strong` on `surface.raised`, 1px
  `line.hairline`, `4px` radius, absolute top-left of poster. Values: `U`, `U/A`, `A`.
- Genre pills: `type.meta`, `border-radius: 9999px`, `1px solid line.hairline`,
  `surface.raised` fill. No filled pills.
- Title clamp to 2 lines. Never truncate mid-word without an ellipsis.

### 5.5 Day pill carousel

- Horizontal scroll, `scroll-snap-type: x mandatory`, `gap: 8px`.
- Pill: min-width 56px, `padding: 8px 12px`, `4px` radius, `type.label`.
- Unselected: `surface.raised`, `1px solid line.hairline`, `ink.default`.
- Selected: `brand.primary` fill, `surface.raised` text.
- Hide the scrollbar; keep keyboard arrow-key navigation.

### 5.6 Time chip

- `padding: 8px 14px`, `4px` radius, `type.label`, `tabular-nums`.
- Available: `surface.raised`, `1px solid line.hairline`, `ink.strong`.
- Selected: `brand.primary` fill, white text.
- Sold out: `status.muted` fill, `ink.subtle`, `text-decoration: line-through`,
  `aria-disabled="true"`.

### 5.7 Countdown pill

- Minimal, high-contrast. `border-radius: 9999px`, `padding: 6px 14px`,
  `type.price`, `tabular-nums`, monospace-ish.
- Neutral (> 3 min): `surface.raised` fill, `1px solid line.hairline`, `ink.strong`.
- Amber (≤ 3 min): `status.warning` fill, `#FFFFFF` text.
- Crimson (≤ 1 min): `status.danger` fill, `#FFFFFF` text, plus a 1-second
  opacity pulse between 1.0 and 0.72. This is the **only** permitted looping
  animation in the system, because it communicates a hard deadline.
- Expired: `status.danger` fill, `✓`-prefixed replaced by `EXPIRED` label.

### 5.8 Bottom action drawer

- `position: sticky`, `bottom: 0`, full width, `surface.raised`, `level.1`,
  `12px` top radius, `border-top: 1px solid line.hairline`.
- Contains: seat summary (`type.label`), total price (`type.price`, crimson),
  and the single primary CTA.
- **Renders only when at least one seat is selected.** No seats, no drawer.
  A disabled grey CTA is forbidden — it occupies space and offers no action.
- Safe-area padding: `env(safe-area-inset-bottom)`.
- CTA height is fixed at 48px regardless of content, so the layout does not
  shift when the total changes digit count.

---

## 6. States and Feedback

### 6.1 Skeletons replace spinners

- **No generic spinner anywhere.** No `animate-spin` for content loading.
- Skeleton card mirrors the real movie card geometry exactly: 2:3 poster
  skeleton, then two text-line skeletons at the real line heights.
- Skeleton fill: `status.muted`. Shimmer: a single left-to-right sweep from
  `rgba(255,255,255,0)` → `rgba(255,255,255,0.55)` → `rgba(255,255,255,0)` over
  1.4s. This is a **transparency** sweep, not a hue gradient.
- Skeletons hold layout at final size to prevent shift on load.
- Spinners remain permissible only for indeterminate *sub-actions* under 2s
  (e.g. a button's own busy state), never for page or list loading.

### 6.2 Empty states

State the fact and the next action. No illustration, no emoji.
`No shows today. Pick another date.` + a link to the date strip.

### 6.3 Real-time updates

- Seat status arriving over SSE updates in place. No toast, no refetch, no
  full-list replacement.
- If the SSE stream drops, show an inline `Reconnecting…` strip in
  `status.warning`. Do not silently degrade to stale data.
- When a user loses a seat mid-selection, the seat returns to `LOCKED` and an
  inline message under the drawer explains it. Never silently re-render.

---

## 7. Motion

| Purpose | Duration | Easing |
|---|---|---|
| Hover lift (`-translate-y-2`, 4px) | 120ms | `ease-out` |
| Colour / background state change | 120ms | `ease-out` |
| Drawer enter | 180ms | `ease-out` |
| Countdown urgency pulse | 1000ms | `ease-in-out`, infinite, ≤1 min remaining only |
| Skeleton shimmer | 1400ms | `linear`, infinite |

- Global cap: no animation may exceed 200ms except the two infinite loops above.
- **Forbidden:** `bounce`, `elastic`, spring physics, `duration-500`+,
  `animate-ping`, rotating 3D transforms, parallax.

---

## 8. Accessibility

- Every interactive element reachable by keyboard with a visible 2px
  `brand.primary` focus ring at 2px offset.
- Minimum touch target 44×44px. A 32×32px seat sits inside a 44×44px hit area
  using a transparent padding wrapper.
- Colour is never the sole indicator of state (§2.3, §5.3).
- `prefers-reduced-motion: reduce` disables the countdown pulse and the skeleton
  shimmer, replacing the shimmer with a static `status.muted` fill.
- Live regions: seat-count and total announce via `aria-live="polite"`.
  Expiry announces via `aria-live="assertive"`.

---

## 9. Forbidden Summary

The following are the specific failure modes this system exists to prevent.

| Forbidden | Instead |
|---|---|
| Neon / multi-hue gradients | Flat fills, one directional white→transparent overlay |
| `backdrop-blur`, glassmorphism | Opaque surfaces |
| Purple, violet, magenta, indigo, teal | Only the §2.1 palette |
| `scale(1.05)` hover, bounce, spring | `-translate-y-2` (4px) at 120ms |
| Generic `animate-spin` loader | Aspect-ratio-matched skeleton cards |
| Skeleton that resizes on load | Skeleton at final geometry |
| Disabled grey CTA | Hide the drawer entirely |
| `rounded-2xl` blobs on seats | 32×32 squircle, `10px 10px 8px 8px` |
| Seat state by colour alone | Fill + border style + label + ARIA |
| Purple/violet "AI" empty-state art | One sentence plus one action |
| Hardcoded hex in a component | Import from `theme/brand.js` |