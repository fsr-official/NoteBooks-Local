import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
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
  docsApiPlugin(docsRoot).configureServer({
    middlewares: {
      use(handler) {
        middleware = handler;
      },
    },
    config: { logger: { error() {} } },
  });

  return (url, method = "GET") => new Promise((resolve) => {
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
