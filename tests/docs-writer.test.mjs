import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createDocsFolder, createMarkdownNote, DocsWriteError } from "../scripts/docs-writer.mjs";

async function createTempDocs(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "notebooks-local-docs-"));
  const docs = path.join(root, "docs");
  await mkdir(docs);
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, docs };
}

test("creates folders and Markdown files beneath docs", async (t) => {
  const { docs } = await createTempDocs(t);
  const folder = await createDocsFolder(docs, "", "Complex Numbers");
  const note = await createMarkdownNote(docs, folder, "Imaginary unit", "# Imaginary unit\n\n$\\sqrt{-1}=i$");

  assert.equal(folder, "Complex Numbers");
  assert.equal(note, "Complex Numbers/Imaginary unit.md");
  assert.equal(await readFile(path.join(docs, note), "utf8"), "# Imaginary unit\n\n$\\sqrt{-1}=i$");
});

test("rejects traversal, invalid names, and non-Markdown extensions", async (t) => {
  const { docs } = await createTempDocs(t);

  await assert.rejects(createDocsFolder(docs, "../outside", "folder"), DocsWriteError);
  await assert.rejects(createDocsFolder(docs, "", "../outside"), DocsWriteError);
  await assert.rejects(createMarkdownNote(docs, "", "note.txt", "text"), /\.md extension/);
  await assert.rejects(createMarkdownNote(docs, "", "note", "x".repeat(1024 * 1024 + 1)), /1 MB or smaller/);
});

test("does not overwrite an existing note", async (t) => {
  const { docs } = await createTempDocs(t);
  await createMarkdownNote(docs, "", "same.md", "first");

  await assert.rejects(createMarkdownNote(docs, "", "same", "second"), (error) => {
    assert.equal(error.statusCode, 409);
    return true;
  });
  assert.equal(await readFile(path.join(docs, "same.md"), "utf8"), "first");
});

test("refuses to write through a symlink inside docs", async (t) => {
  const { root, docs } = await createTempDocs(t);
  const outside = path.join(root, "outside");
  await mkdir(outside);
  await symlink(outside, path.join(docs, "linked"));

  await assert.rejects(createMarkdownNote(docs, "linked", "note", "text"), /regular folder/);
});
