import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";
import { collectContent, collectMarkdownPaths } from "../scripts/sync-docs.mjs";

const fixtureRoot = fileURLToPath(new URL("./fixtures/docs/", import.meta.url));

test("indexes only Markdown and preserves nested paths in a stable order", async () => {
  const first = await collectMarkdownPaths(fixtureRoot);
  const second = await collectMarkdownPaths(fixtureRoot);

  assert.deepEqual(first, ["chapter.md", "sub/lesson.markdown"]);
  assert.deepEqual(second, first);
});

test("stages only referenced local assets and excludes symlink targets", async () => {
  const first = await collectContent(fixtureRoot);
  const second = await collectContent(fixtureRoot);

  assert.deepEqual(first, {
    files: ["chapter.md", "sub/lesson.markdown"],
    folders: ["media", "sub"],
    assets: ["media/study.svg"],
  });
  assert.deepEqual(second, first);
});

test("rejects a symlink as the docs root", async () => {
  const symlinkRoot = path.join(path.dirname(fixtureRoot), "docs-link");
  await assert.rejects(collectMarkdownPaths(symlinkRoot), /symlink/i);
});
