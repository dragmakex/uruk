# Urukai website

The static page introduces the research team and shows host-specific plugin and skill commands. It never runs research or starts a download.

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

- `app/page.tsx` composes `SiteNav` and `LabStage`. The layout applies the theme before paint.
- `components/InstallPlugin.tsx` shows one copy action per command. Check commands against the [plugin guide](../plugins/urukai/README.md) in disposable host profiles.
- `components/Portrait.tsx` contains the inline scientist illustrations and props. `components/MetCount.tsx` mirrors stage progress into the header count. `lib/crew.ts` maps labels to desktop and phone positions. `lib/gesture.ts` animates selections unless reduced motion is enabled.
- `components/LabStage.tsx` handles selection, focus, progress and captions. With focus in the stage, use left/right, Home, End or Escape. Check every portrait and the native dialog in a real browser in both themes.
