# TeeSlot design foundation

One look for every screen: member app, Play, desk, Manage, competitions and the clubhouse TV.
The classes live in `src/app/globals.css`. Use them before writing new Tailwind for the same job.

**Principles.** Light theme, the club's brand colour on white. Premium means restraint: generous space,
one clear title per screen, one main button per screen, soft depth instead of heavy borders, and nothing
on screen that the member does not need right now. Mobile first; desktop is the same layout, wider.

## Tokens (Tailwind names)

| Job | Use |
| --- | --- |
| Brand | `brand`, `brand-soft` (8% tint, backgrounds), `brand-tint` (16%), `brand-dark` (hover), `brand-deep` |
| Text | `ink` (titles, body), `ink-soft` (labels), `muted` (secondary), `faint` (placeholders, chevrons) |
| Lines and surfaces | `line`, `line-strong` (inputs), `surface` (white), `canvas` (page), `sunken` (wells, segmented control) |
| Radius | `--radius-card` 20 px, `--radius-control` 14 px, `--radius-chip` 10 px |
| Shadow | `--shadow-card` (cards, lists), `--shadow-raised` (hero, floating), `--shadow-brand` (main button, chosen chip) |
| Motion | `--ease-out`; `.rise` fades content up once; reduced motion is respected |

Brand colour is per club (`clubs.brand_color` → `--brand`), so never hard-code a green; use `brand*`.
Status colours stay Tailwind's: amber for "needs attention", red for errors, and the pastel blue and red tee buttons.

## Type

`h1` page title 26 px semibold. Card or section titles `text-lg font-semibold`. Body 16 px, small `text-sm`,
captions `text-xs`. `.section-title` / `.eyebrow` for the small capitals label above a group or a value.
`.num` (or `tabular-nums`) for times, scores and money so figures line up.

## Components

- Buttons: `.btn` (main), `.btn-quiet` (secondary), `.btn-ghost` (text), add `.btn-sm` for compact.
- Inputs: `.label` + `.input`. For a number box whose value lives in React state, use `components/ui/NumberInput.tsx` (never `value={n}` with `Number(e.target.value) || 0`: clearing the box turns into 0 and typing gives "0150"). Boxes in plain forms use `defaultValue` and are fine.
- Surfaces: `.card`, `.card-hero` (the one branded highlight on a screen), `.list` of `.row`s (`LinkRow`, `RowGroup`, `PageHead` in `components/ui/Rows.tsx`).
- `.chip` for dates and filters; mark the chosen one with `aria-pressed="true"`, `aria-current` or `data-on`.
- `.seg` segmented control (`SubTabs`).
- `.pill` small count or tag. `.stat` big number with caption (`<div class="stat"><b>9.8</b><span>Handicap</span></div>`).
- `.empty` for nothing-here-yet, `.skeleton` for loading blocks.
- Notes: `.note`, `.note-ok`, `.note-warn`, `.note-error` (`Message` uses them).
- Icons: `components/ui/Icon.tsx`, 1.8 px stroke, `size-5` in rows, `size-6` in the tab bar.

## Spacing

4 px rhythm. Page padding 18 px on phones. Cards pad `p-4` (dense) or `p-5`. Gap between cards `space-y-3`,
between sections `mt-8` (`.section-title` already has it). Tap targets at least 44 px.

## Play first

- A club can show ordinary members only Play (`clubs.play_only`, Manage > Club details). The committee and staff (any
  `staff` or `admin` role) always see the whole app; the secretary can tick "Sees the whole app" for anyone else
  (`members.full_app`). One rule decides it everywhere: `playOnly(club, member)` in `lib/permissions.ts`.
- Play is one big button to the hole map. Keeping score is a choice under it, never a must: nothing on the hole map
  waits for a score.
- The hole being played is followed by GPS and the order of play (`lib/hole-tracker.ts`, kept for the day on the phone
  by `lib/use-hole-track.ts`), never by scores. Only that hole measures from where the player stands; the box says
  "From you" or "From tee" so it can be trusted at a glance. Turning to another hole is a look, with one tap back.
- Play text is large (the hole number, the distances, the "Hole N" announcement): members play without glasses.
