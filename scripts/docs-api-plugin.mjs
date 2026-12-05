import { readFile, realpath, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { createDocsFolder, createMarkdownNote, DocsWriteError } from "./docs-writer.mjs";
import { collectMarkdownPaths, syncDocs } from "./sync-docs.mjs";

const MAX_REQUEST_BYTES = 1024 * 1024 + 16 * 1024;

function sendJson(response, statusCode, payload) {
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    throw new DocsWriteError("Send the request as application/json.", 415);
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_REQUEST_BYTES) {
      throw new DocsWriteError("The request is too large.", 413);
    }
    chunks.push(chunk);
  }

  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Expected an object.");
    }
    return body;
  } catch {
    throw new DocsWriteError("The request body must be valid JSON.");
  }
}

function validateOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    throw new DocsWriteError("Requests must come from this reader.", 403);
  }
  const expectedProtocol = request.socket.encrypted ? "https:" : "http:";
  if (parsedOrigin.host !== request.headers.host || parsedOrigin.protocol !== expectedProtocol) {
    throw new DocsWriteError("Requests must come from this reader.", 403);
  }
}

export async function readMarkdownContent(docsRoot, relativePath) {
  const segments = relativePath.split("/");
  if (
    !relativePath ||
    segments.some((segment) => !segment || segment === "." || segment === ".." || segment.includes("\\"))
  ) {
    throw new DocsWriteError("The note path is invalid.", 404);
  }
  if (![".md", ".markdown"].includes(path.posix.extname(relativePath).toLowerCase())) {
    throw new DocsWriteError("The requested content is not a Markdown note.", 404);
  }

  const markdownPaths = await collectMarkdownPaths(docsRoot);
  if (!markdownPaths.includes(relativePath)) {
    throw new DocsWriteError("The requested Markdown note was not found.", 404);
  }

  const realRoot = await realpath(docsRoot);
  const target = await realpath(path.join(realRoot, ...segments));
  const relativeTarget = path.relative(realRoot, target);
  if (
    relativeTarget === ".." ||
    relativeTarget.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeTarget)
  ) {
    throw new DocsWriteError("The requested note must stay inside docs/.", 404);
  }
  return readFile(target, "utf8");
}

export function docsApiPlugin(
  docsRoot = path.resolve(process.cwd(), "docs"),
  outputRoot = path.resolve(process.cwd(), "public"),
) {
  return {
    name: "local-docs-authoring-api",
    configureServer(server) {
      if (server.watcher) {
        const absoluteDocsRoot = path.resolve(docsRoot);
        const watchedEvents = new Set(["add", "addDir", "change", "unlink", "unlinkDir"]);
        let timer;
        let syncing = false;
        let changedDuringSync = false;

        const syncChangedDocs = async () => {
          if (syncing) {
            changedDuringSync = true;
            return;
          }
          syncing = true;
          do {
            changedDuringSync = false;
            try {
              const manifest = await syncDocs(docsRoot, outputRoot);
              server.ws.send({
                type: "custom",
                event: "notebooks:docs-updated",
                data: { files: manifest.files, folders: manifest.folders },
              });
            } catch (error) {
              server.config.logger.error(error.stack ?? error.message);
            }
          } while (changedDuringSync);
          syncing = false;
        };

        const scheduleDocsSync = (event, changedPath) => {
          if (!watchedEvents.has(event) || !changedPath) return;
          const relativePath = path.relative(absoluteDocsRoot, path.resolve(changedPath));
          if (
            relativePath === ".." ||
            relativePath.startsWith(`..${path.sep}`) ||
            path.isAbsolute(relativePath)
          ) return;
          clearTimeout(timer);
          timer = setTimeout(() => { void syncChangedDocs(); }, 120);
        };

        server.watcher.add(absoluteDocsRoot);
        server.watcher.on("all", scheduleDocsSync);
        server.httpServer?.once("close", () => {
          clearTimeout(timer);
          server.watcher.off("all", scheduleDocsSync);
        });
      }

      server.middlewares.use((request, response, next) => {
        let pathname;
        try {
          pathname = new URL(request.url ?? "/", "http://localhost").pathname;
        } catch {
          sendJson(response, 400, { error: "Invalid request path." });
          return;
        }

        if (pathname.startsWith("/content/") && ["GET", "HEAD"].includes(request.method)) {
          let relativePath;
          try {
            relativePath = decodeURIComponent(pathname.slice("/content/".length));
          } catch {
            sendJson(response, 400, { error: "Invalid note path." });
            return;
          }
          const extension = path.posix.extname(relativePath).toLowerCase();
          if (extension === ".md" || extension === ".markdown") {
            void readMarkdownContent(docsRoot, relativePath)
              .then((content) => {
                response.statusCode = 200;
                response.setHeader("Content-Type", "text/markdown; charset=utf-8");
                response.setHeader("Cache-Control", "no-store");
                response.setHeader("X-Content-Type-Options", "nosniff");
                response.end(request.method === "HEAD" ? undefined : content);
              })
              .catch((error) => {
                const status = error instanceof DocsWriteError ? error.statusCode : 500;
                if (status >= 500) server.config.logger.error(error.stack ?? error.message);
                sendJson(response, status, {
                  error: status >= 500 ? "Could not read docs/. Check the server log." : error.message,
                });
              });
            return;
          }
        }

        if (!pathname.startsWith("/api/docs/")) {
          next();
          return;
        }

        const handle = async () => {
          if (request.method !== "POST") {
            sendJson(response, 405, { error: "Use POST to create docs content." });
            return;
          }
          validateOrigin(request);
          const body = await readJsonBody(request);
          let createdPath;

          if (pathname === "/api/docs/folders") {
            createdPath = await createDocsFolder(docsRoot, body.parent ?? "", body.name);
          } else if (pathname === "/api/docs/notes") {
            createdPath = await createMarkdownNote(docsRoot, body.folder ?? "", body.name, body.content);
          } else {
            sendJson(response, 404, { error: "Unknown docs action." });
            return;
          }

          let manifest;
          try {
            manifest = await syncDocs(docsRoot, outputRoot);
          } catch (error) {
            const createdAbsolutePath = path.join(docsRoot, ...createdPath.split("/"));
            if (pathname === "/api/docs/folders") {
              await rmdir(createdAbsolutePath);
            } else {
              await unlink(createdAbsolutePath);
            }
            throw error;
          }
          sendJson(response, 201, { createdPath, files: manifest.files, folders: manifest.folders });
        };

        void handle().catch((error) => {
          if (response.headersSent) return;
          const status = error instanceof DocsWriteError ? error.statusCode : 500;
          if (status >= 500) server.config.logger.error(error.stack ?? error.message);
          sendJson(response, status, {
            error: status >= 500 ? "Could not update docs/. Check the server log." : error.message,
          });
        });
      });
    },
  };
}
