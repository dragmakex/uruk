# Urukai landing page

The homepage is statically prerendered. It links to the release, checksums,
[agent instructions](../docs/AGENT_INTEGRATIONS.md) and repository. Research
runs in the local engine, not on this site.

## Portraits

`lib/crew.ts` maps stable lab codes to names and 1200 × 800 WebP portraits in
`public/scientists/`. Dr. Vega (00, Head Scientist) uses the supplied portrait.
The other eight are new illustrations in the same palette. The portrait picker
loads one image at a time and never advances automatically. Test the numbered
buttons, Left/Right wraparound, Home and End on the production preview.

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
