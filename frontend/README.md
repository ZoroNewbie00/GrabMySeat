# GrabMySeat Frontend

Vite + React + Tailwind implementation of the GrabMySeat design system.

The normative design rules live in [`../docs/DESIGN_SYSTEM.md`](../docs/DESIGN_SYSTEM.md).
This README covers setup, architecture, and how to run the checks.

---

## Setup

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle into dist/
npm run preview  # serve the production bundle
```

Vite proxies `/api` to `http://localhost:8080` so the SSE stream and lock
endpoint reach the Go backend without CORS setup.

---

## Token architecture

Design rules are centralized so a component never hardcodes a hex value.

```
src/theme/tokens.json   <- single source of truth (raw values)
        |
        +--> src/theme/brand.js      runtime: tokens + behaviour
        |      (SEAT_STATES, seatStateClass, countdownTone,
        |       formatINR, formatDuration, seatAriaLabel)
        |
        +--> tailwind.config.cjs     build: maps tokens to Tailwind theme
```

`tokens.json` exists as JSON rather than JS because it must be readable by both
the ESM runtime (`brand.js`, Vite) and the CommonJS Tailwind config. A single
`.js` token module cannot be `require`d by `tailwind.config.cjs`.

Tailwind config notes:

- `theme.colors` **replaces** the default palette. Adding a colour requires
  editing `tokens.json`, which is what makes "no random purples" enforceable
  rather than aspirational.
- Everything else lives under `theme.extend`.
- `theme.extend` must be nested **inside** `theme`. A top-level `extend` key is
  silently ignored by Tailwind v3 — this cost real debugging time, so it is
  called out here.

The config is `tailwind.config.cjs` / `postcss.config.cjs` because
`package.json` declares `"type": "module"`, which makes bare `.js` files ESM.

---

## Components

| File | Purpose |
|---|---|
| `components/seats/SeatLayout.jsx` | Tier-grouped seat map, tier dividers, availability + live status |
| `components/seats/ScreenCurve.jsx` | Concave projection arch with directional glow |
| `components/seats/SeatRow.jsx` | One row, 32px seats in a 44px hit target, real aisle gaps |
| `components/seats/SeatLegend.jsx` | State legend |
| `components/showtimes/ShowtimePicker.jsx` | Date carousel + grouped theatre cards |
| `components/showtimes/DateStrip.jsx` | Horizontal snap-scrolling day pills |
| `components/showtimes/TheatreShowCard.jsx` | Venue card with time chips |
| `components/checkout/CheckoutCountdown.jsx` | 10-minute hold pill, amber at 3, crimson at 1 |
| `components/checkout/SeatSummaryDrawer.jsx` | Sticky drawer, renders only when seats are selected |
| `components/ui/MovieCardRow.jsx` | 2:3 poster card, certificate badge, genre pills |
| `components/ui/SkeletonCardRow.jsx` | Aspect-matched skeleton loader, replaces spinners |

### Hooks

| File | Purpose |
|---|---|
| `hooks/useSeatStream.js` | `EventSource` at `/api/shows/:id/seats/stream`, exponential backoff, snapshot + delta events |
| `hooks/useCountdown.js` | Deadline-based countdown, `onExpire` fires once |

`useSeatStream` reads `access_token` from the query string because
`EventSource` cannot send an `Authorization` header. It exposes
`connection` (`idle` / `connecting` / `live` / `reconnecting`) so the UI can
show an inline reconnecting strip rather than silently serving stale data.

`useSeatStream` is currently wired with `enabled: false` in `App.jsx` so the
fixture data renders without a backend. Flip it to `true` once the Go service
is up.

---

## Seat map geometry

The grid is built from `src/theme/seatModel.js`:

- `columnsForSeatCount` emits explicit `32px` columns and inserts a `32px`
  aisle column after seats 2 and 10 — a 4× gap against the 8px seat gap.
- `groupRowsByTier` partitions rows into `RECLINER` / `PRIME` / `CLASSIC`,
  each rendered under a hairline divider with a centred label.
- `priceForTier` derives price from tier (Recliner 1.6×, Prime 1.25×, Classic
  1×) so the total in the drawer always comes from server-side tier data
  rather than a client-supplied amount.

---

## Verification

```bash
npm run build          # must succeed
node scripts/verify-brand.mjs
```

`verify-brand.mjs` inspects the **compiled** CSS, not the source, and asserts:

1. every palette colour is present in the bundle
2. every palette colour is actually referenced by a class
3. geometry values inlined correctly (squircle, shadows, 2:3, 32px, 44px, aisle)
4. no `animation:` references a `@keyframes` that was never emitted
5. all `gms-*` component classes survived purging
6. hover lifts 4px via translate only — no `scale()`
7. no `backdrop-filter`, `blur()`, spin, or hue-rotate in real use
8. countdown thresholds are 3 min / 1 min / 10 min
9. `tabular-nums`, `prefers-reduced-motion`, `:focus-visible`, `aria-live`
10. no transition exceeds 200ms

Tailwind only emits classes it finds in `content` globs or `@apply`s inside
`index.css`, so an unused component class silently vanishes. Check 5 exists to
catch that class of rot.

Run `node ../.opencode/plugin/sqlGuard.test.mjs` for the backend migration
guard tests (29 assertions).