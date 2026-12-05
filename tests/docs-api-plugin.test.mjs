import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { docsApiPlugin, readMarkdownContent } from "../scripts/docs-api-plugin.mjs";

async function createTempDocs(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "notebooks-local-content-"));
  const docs = path.join(root, "docs");
  await mkdir(path.join(docs, "Science", "Physics"), { recursive: true });
  t.after(() => rm(root, { recursive: true, force: true }));
  return docs;
}

function installContentMiddleware(docsRoot) {
  let middleware;
  let watchAll;
  let resolveDocsUpdate;
  const updates = [];
  docsApiPlugin(docsRoot, path.join(path.dirname(docsRoot), "public")).configureServer({
    watcher: {
      add() {},
      on(event, handler) {
        if (event === "all") watchAll = handler;
      },
      off() {},
    },
    ws: {
      send(message) {
        updates.push(message);
        resolveDocsUpdate?.(message);
        resolveDocsUpdate = null;
      },
    },
    middlewares: {
      use(handler) {
        middleware = handler;
      },
    },
    config: { logger: { error() {} } },
  });

  const request = (url, method = "GET") => new Promise((resolve) => {
    let passedToNext = false;
    const response = {
      headers: new Map(),
      setHeader(name, value) {
        this.headers.set(name, value);
      },
      end(body) {
        resolve({ statusCode: this.statusCode, headers: this.headers, body, passedToNext });
      },
    };
    middleware({ url, method }, response, () => {
      passedToNext = true;
      resolve({ passedToNext });
    });
  });
  request.emitFileEvent = (event, filePath) => watchAll(event, filePath);
  request.waitForDocsUpdate = () => new Promise((resolve) => { resolveDocsUpdate = resolve; });
  request.docsUpdates = updates;
  return request;
}

test("serves Markdown from docs through the live content route", async (t) => {
  const docs = await createTempDocs(t);
  const source = "# Work and energy\n\n<S! -- SUMMARY\nEnergy is conserved.\n--S>";
  await writeFile(path.join(docs, "Science", "Physics", "chapter.md"), source);

  const request = installContentMiddleware(docs);
  const response = await request("/content/Science/Physics/chapter.md");

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers.get("Content-Type"), "text/markdown; charset=utf-8");
  assert.equal(response.body, source);
  assert.equal(response.passedToNext, false);
});

test("returns 404 for missing Markdown instead of the SPA fallback", async (t) => {
  const docs = await createTempDocs(t);
  const response = await installContentMiddleware(docs)("/content/Science/Physics/missing.md");

  assert.equal(response.statusCode, 404);
  assert.equal(response.passedToNext, false);
  assert.match(response.body, /not found/i);
});

test("rejects paths that escape docs", async (t) => {
  const docs = await createTempDocs(t);

  await assert.rejects(readMarkdownContent(docs, "../outside.md"), /path is invalid/i);
});

test("rescans docs after files are added while the server is running", async (t) => {
  const docs = await createTempDocs(t);
  const request = installContentMiddleware(docs);
  const notePath = path.join(docs, "Science", "Physics", "new-note.md");
  const waitForUpdate = request.waitForDocsUpdate();
  await writeFile(notePath, "# New note\n");
  request.emitFileEvent("add", notePath);

  const message = await waitForUpdate;
  assert.equal(message.type, "custom");
  assert.equal(message.event, "notebooks:docs-updated");
  assert.ok(message.data.files.includes("Science/Physics/new-note.md"));

  const manifest = JSON.parse(await readFile(path.join(path.dirname(docs), "public", "files.json"), "utf8"));
  assert.ok(manifest.files.includes("Science/Physics/new-note.md"));
});
