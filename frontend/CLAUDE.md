# CLAUDE.md

Guidance for the React frontend of GrabMySeat. Read this before editing anything under `frontend/`.

## Overview

React 18 + Vite 6 + Tailwind CSS 3.4 SPA. **No component library** — every component is
hand-built against the house design system.

The normative specification is [../docs/DESIGN_SYSTEM.md](../docs/DESIGN_SYSTEM.md). If code
and that document disagree, one of them is a bug: decide which, fix it, and update the other.

## Token Architecture

```
src/theme/tokens.json   ← single source of truth (checked in)
        ├─> tailwind.config.cjs   (read via require at config time)
        ├─> src/theme/brand.js     (imported by components)
        └─> scripts/verify-brand.mjs (asserts compiled CSS matches)
```

`tokens.json` exists as JSON rather than a JS module because `tailwind.config.cjs` is
CommonJS and cannot synchronously `require()` an ES module. Do not "simplify" this into a
`.js` file — the build will break.

**Change tokens in `tokens.json` only.** Then re-run `npm run verify`.

## Tailwind v3 Traps

Both of these have already silently broken this project:

1. **`extend` must nest inside `theme`.** A top-level `extend` key is ignored with no warning.
2. **Verify against compiled CSS, not source.** A class can exist in your JSX and never reach
   the stylesheet. `npm run verify` parses `dist/assets/*.css`, which is why it exists.

Also note the custom spacing scale: `translate-y-1` is **2px**, not 4px. Hover lift is
`-translate-y-2` (4px).

## Components

| Path | Role |
|------|------|
| `components/seats/SeatLayout.jsx` | Tier-grouped seat map |
| `components/seats/SeatRow.jsx` | One row, aisle spacing, 44px hit targets |
| `components/seats/ScreenCurve.jsx` | The one permitted gradient |
| `components/seats/SeatLegend.jsx` | Seat-state key |
| `components/showtimes/ShowtimePicker.jsx` | Date strip + venue/time selection |
| `components/showtimes/DateStrip.jsx` | Horizontal date scroller |
| `components/showtimes/TheatreShowCard.jsx` | Venue card with time chips |
| `components/checkout/CheckoutCountdown.jsx` | 10-minute hold timer |
| `components/checkout/SeatSummaryDrawer.jsx` | Selection-only sticky summary |
| `components/ui/MovieCardRow.jsx` | Poster row (2:3) |
| `components/ui/SkeletonCardRow.jsx` | Loading shimmer |

## Seat Model

Four states, defined in `src/theme/seatModel.js`:

| State | Meaning | Interaction |
|-------|---------|-------------|
| `AVAILABLE` | Free | Selectable |
| `SELECTED` | In your cart | Deselectable |
| `LOCKED` | Held by another user | Not selectable |
| `BOOKED` | Sold | Not selectable |

`LOCKED` and `BOOKED` are visually and semantically **different** — a locked seat may free
up, a booked seat never will. Do not collapse them to a shared "unavailable" style.

Prices are per **tier** (rows), never per seat, and come from the server. Never compute or
display a price the API did not send.

## Hooks

- **`useSeatStream(showId)`** — SSE subscription. Consumes a **snapshot** frame then
  **delta** frames. Exponential reconnect backoff. Exposes connection state so the UI can
  degrade gracefully. The stream is public and unauthenticated; it must never carry identity
  or pricing.
- **`useCountdown(deadlineMs)`** — 10-minute hold. Amber at 3 minutes, crimson at 1 minute,
  fires a **one-shot** expiry callback. Expiry must actually alert the user, not merely
  repaint the timer.

## Design Rules

These are enforced by `npm run verify` where mechanically checkable. Read
`../docs/DESIGN_SYSTEM.md` before adding any component.

- Palette: `#F84464` primary, `#333545` ink, `#F2F2F2` surface, `#4ABD5D` success,
  `#E5E7EB` neutral; warnings `#D97706`, danger `#DC2626`.
- **Exactly one gradient**, the directional screen glow. No neon, no multi-hue, no purple.
- **No** backdrop blur, glassmorphism, or frosted panels.
- Seats are 32×32 squircle with a 44px hit target via negative margin.
- Posters are strictly 2:3.
- Motion is 4px translate on hover. **No scale-based hover** — it reads as generic AI output.
- Skeletons shimmer; the app does not spin page-level loaders.
- The checkout drawer is sticky and appears **only when seats are selected**.

## Verification

```bash
cd frontend
npm run build     # must succeed
npm run verify    # 62 checks against compiled CSS
```

Run both. A successful `build` does **not** mean the styles are correct — that is precisely
the failure mode `verify` was added to catch.

## Anti-Patterns

- Adding a dependency instead of writing the component.
- Introducing a second gradient or a blur.
- A spinner where a skeleton belongs.
- Trusting the client-side seat map over the server snapshot.
- Suppressing an `npm run verify` failure rather than fixing the token.

---

**Normative spec**: [../docs/DESIGN_SYSTEM.md](../docs/DESIGN_SYSTEM.md)
**Companion**: [../backend/CLAUDE.md](../backend/CLAUDE.md)
