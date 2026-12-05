import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { collectContent, collectMarkdownPaths, syncDocs } from "../scripts/sync-docs.mjs";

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

test("indexes and stages standalone PDFs added to docs", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "notebooks-local-pdf-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const docs = path.join(root, "docs");
  const output = path.join(root, "public");
  await mkdir(docs, { recursive: true });
  await writeFile(path.join(docs, "handout.pdf"), "%PDF fixture\n");
  await writeFile(path.join(docs, "note.md"), "![[handout.pdf]]\n");

  const content = await collectContent(docs);
  assert.deepEqual(content, {
    files: ["handout.pdf", "note.md"],
    folders: [],
    assets: [],
  });

  await syncDocs(docs, output);
  assert.equal(await readFile(path.join(output, "content", "handout.pdf"), "utf8"), "%PDF fixture\n");
  const manifest = JSON.parse(await readFile(path.join(output, "files.json"), "utf8"));
  assert.deepEqual(manifest.files, ["handout.pdf", "note.md"]);
});
