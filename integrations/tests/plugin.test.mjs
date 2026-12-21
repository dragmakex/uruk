import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = (path) =>
  readFileSync(new URL("../../" + path, import.meta.url), "utf8");
const json = (path) => JSON.parse(read(path));
for (const [catalog, manifest] of [
  [".cursor-plugin", ".cursor-plugin"],
  [".claude-plugin", ".claude-plugin"],
  [".agents/plugins", ".codex-plugin"],
  [".github/plugin", ".claude-plugin"],
  [".omp-plugin", ".claude-plugin"],
]) {
  test(
    catalog + " resolves the advertised plugin and research workflow",
    () => {
      const market = json(catalog + "/marketplace.json");
      const entry = market.plugins.find((p) => p.name === "urukai");
      assert.equal(`${entry.name}@${market.name}`, "urukai@urukai");
      const root = entry.source.path ?? entry.source;
      assert.equal(root, "./plugins/urukai");
      assert.equal(json(`${root}/${manifest}/plugin.json`).name, entry.name);
      const workflow = read(`${root}/skills/urukai/SKILL.md`);
      assert.match(workflow, /^name: urukai$/m);
      for (const role of [
        "generation",
        "reflection",
        "ranking",
        "proximity",
        "evolution",
        "meta-review",
        "search",
        "tools",
      ]) {
        assert.match(
          read(`${root}/agents/${role}.md`),
          new RegExp(`^name: ${role}$`, "m"),
        );
        assert.ok(workflow.toLowerCase().includes(role));
      }
    },
  );
}
test("Codex listing includes short copy and both packaged icons", () => {
  const listing = json("plugins/urukai/.codex-plugin/plugin.json").interface;
  assert.ok(listing.shortDescription.length <= 30);
  assert.ok(listing.capabilities.length > 0);
  for (const path of [listing.logo, listing.composerIcon]) {
    assert.match(read(`plugins/urukai/${path}`), /<svg /);
  }
});
test("Pi and Oh My Pi share the standalone skill", () => {
  for (const host of ["pi", "omp"])
    assert.match(
      read(`${json("package.json")[host].skills[0]}/urukai/SKILL.md`),
      /^name: urukai$/m,
    );
});
