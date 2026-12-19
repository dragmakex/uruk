# uruk-web

The public Urukai landing page: a single statically prerendered Next.js page
that presents the release — download, quick start, the lab roster, the
method, integrations, and documentation links. There is no console, no API
client, and no server data: the engine is reached through the `urukai`
binary (CLI/MCP), never through this site.

## Commands

```sh
bun install
bun run dev        # dev server on :3000
bun run test       # vitest (jsdom)
bun run lint       # eslint
bun run typecheck  # tsc --noEmit (strict)
bun run build      # production build (static prerender)
bun run start      # serve the production build
bun run check      # lint + typecheck + test + build
bun run check:mobile -- --base-url http://127.0.0.1:3000
                   # headless responsive audit (320-768px) + screenshots
```

Tooling is Bun (`packageManager` pins `bun@1.3.14`; the lockfile is
`bun.lock`). The test suite is Vitest with a jsdom environment, so run it as
`bun run test` (the `bun test` built-in runner has no jsdom environment and
is not used here).

## Layout

- `app/page.tsx` the sole page: hero, download, quick start, roles, method,
  integrations, docs, footer. It is a Server Component and statically
  prerendered — every link and command on it is a release fact.
- `app/layout.tsx` fonts, metadata, the theme bootstrap, the glass nav, and
  the tactile interaction feedback.
- `components/LabStage.tsx` the homepage stage: Dr. Vega (Supervisor, 00) at
  a hand-drawn retro research-lab bench — reel deck, glassware, CRT terminal
  — with the six specialists (01–06) around her. All art is original inline
  SVG stroked in the theme hairlines, so both themes draw it; idle motion is
  pure CSS and gated behind `prefers-reduced-motion`.
- `components/Portrait.tsx` composes a researcher from the crew sprite's
  three panes (hair | coat | face) plus the visor glow.
- `lib/crew.ts` the roster: role ids, lab codes, character names, accents,
  and one recorded-fact description each.
- `components/Button.tsx` the one button-like control (native button, app
  link, or plain anchor); `components/SiteNav.tsx` the sticky top bar;
  `components/ThemeToggle.tsx` the light/dark switch with a View-Transition
  reveal.

## Design system

`app/globals.css` carries the original console's light and dark duals: navy
palette and 26px dotted technical canvas, flat surfaces and rectangular
controls with near-square corners, one-pixel navy hairlines, dashed boxes
for idle states, monospace microcopy. The lab's screens glow in fixed
accent colours in both themes (`--crt-green`, `--crt-amber`, `--crt-cyan`).
Tokens are CSS custom properties switched on `<html data-theme>`; an inline
script applies the stored or system theme before first paint.

Honesty notes:

- Type is Outfit (display and UI) and JetBrains Mono (microcopy), both
  open-licensed (SIL OFL) and self-hosted by `next/font`: they are fetched
  once at build time and served from this app, so no request leaves the
  browser for a font CDN.
- The page makes no third-party endorsement or benchmark claims. Names of
  agent tools appear only as integration targets documented in
  `docs/AGENTS.md`, reached by plain links.
- Release facts (binary name, checksum file, flags) come from the v0.1.0
  release; the architecture citation in the Method section is a plain
  reference to Gottweis et al. (2025), the same one the README carries.
- The researcher portraits are original SVG sprites (`public/images/crew/`),
  drawn for this project; the page invents no activity for them.

## Responsive layout

One semantic DOM tree at every width:

- ≥700px: the stage draws the bench and positions Vega and the six chips in
  a fixed aspect ratio (`container` queries size them with the stage).
- <700px: the bench folds away; Vega and the roster stack, the specialists
  in a two-column grid (one column below 380px).

Sections collapse from their multi-column grids to one column at 1100, 960,
860, 720, 560, and 520px. The nav folds its section anchors away below
1000px and its GitHub label below 480px; every control keeps a 44px touch
target.

`bun run check:mobile` is the layout gate. It drives the page with
Playwright at 320, 360, 390, 414, and 768px and fails on sideways page
scroll, an element outside the viewport, a cramped or wrapping header, an
undersized control, or clipped `nowrap` text. Screenshots and the JSON
report land in `.mobile-check/`. Run it against a local server before
shipping UI changes; add `--color-scheme dark` to run the same gate against
the dark tokens and `--widths` to audit other sizes.

## Accessibility

Semantic landmarks and headings, anchor navigation that works without
JavaScript, visible focus outlines, text state labels everywhere (never
color-only), `aria-hidden` on all decorative art, and every animation gated
behind `prefers-reduced-motion`.

## Testing

Vitest with jsdom and Testing Library. Covered behavior: the landing page's
content contract (release links, quick-start commands, the seven-member
roster, the method and honesty rules, integration and doc links, and the
absence of any console route), the nav's anchors and logos, the portrait
sprite composition, the stage roster, the button contract, and the theme
toggle's persistence and labels.
