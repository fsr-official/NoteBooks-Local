import { mkdir, lstat, open, realpath, unlink } from "node:fs/promises";
import path from "node:path";

const MAX_MARKDOWN_BYTES = 1024 * 1024;

export class DocsWriteError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "DocsWriteError";
    this.statusCode = statusCode;
  }
}

function validateSegment(value, description) {
  if (typeof value !== "string") {
    throw new DocsWriteError(`${description} must be a string.`);
  }
  const segment = value.trim();
  if (
    !segment ||
    segment === "." ||
    segment === ".." ||
    segment.includes("/") ||
    segment.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(segment) ||
    Buffer.byteLength(segment, "utf8") > 255
  ) {
    throw new DocsWriteError(`${description} must be a single valid name.`);
  }
  return segment;
}

function parseParentPath(value) {
  if (value === "") return [];
  if (typeof value !== "string" || value.startsWith("/") || value.includes("\\")) {
    throw new DocsWriteError("Choose a folder inside docs/.");
  }
  const segments = value.split("/");
  return segments.map((segment) => {
    if (segment !== segment.trim()) {
      throw new DocsWriteError("Folder names cannot start or end with spaces.");
    }
    return validateSegment(segment, "Folder name");
  });
}

async function ensureDocsRoot(docsRoot) {
  await mkdir(docsRoot, { recursive: true });
  const info = await lstat(docsRoot);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new DocsWriteError("The docs/ source must be a real directory.", 500);
  }
  return realpath(docsRoot);
}

async function resolveExistingParent(docsRoot, parentSegments) {
  const realRoot = await ensureDocsRoot(docsRoot);
  let current = realRoot;

  for (const segment of parentSegments) {
    current = path.join(current, segment);
    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new DocsWriteError("The selected parent folder no longer exists.", 404);
      }
      throw error;
    }
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new DocsWriteError("The selected path is not a regular folder.", 400);
    }
    const resolved = await realpath(current);
    const relative = path.relative(realRoot, resolved);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new DocsWriteError("The selected folder must stay inside docs/.", 400);
    }
    current = resolved;
  }

  return current;
}

function normalizeMarkdownName(value) {
  const name = validateSegment(value, "Note name");
  const extension = path.posix.extname(name);
  if (extension && extension.toLowerCase() !== ".md") {
    throw new DocsWriteError("New notes must use the .md extension.");
  }
  return extension ? name : `${name}.md`;
}

export async function createDocsFolder(docsRoot, parent, name) {
  const parentSegments = parseParentPath(parent);
  const folderName = validateSegment(name, "Folder name");
  const parentPath = await resolveExistingParent(docsRoot, parentSegments);
  const targetPath = path.join(parentPath, folderName);

  try {
    await mkdir(targetPath);
  } catch (error) {
    if (error.code === "EEXIST") {
      throw new DocsWriteError("A file or folder with that name already exists.", 409);
    }
    throw error;
  }

  return [...parentSegments, folderName].join("/");
}

export async function createMarkdownNote(docsRoot, folder, name, content) {
  const parentSegments = parseParentPath(folder);
  const fileName = normalizeMarkdownName(name);
  if (typeof content !== "string") {
    throw new DocsWriteError("Note content must be text.");
  }
  if (Buffer.byteLength(content, "utf8") > MAX_MARKDOWN_BYTES) {
    throw new DocsWriteError("Note content must be 1 MB or smaller.", 413);
  }

  const parentPath = await resolveExistingParent(docsRoot, parentSegments);
  const targetPath = path.join(parentPath, fileName);
  let file;
  try {
    file = await open(targetPath, "wx", 0o644);
    await file.writeFile(content, "utf8");
  } catch (error) {
    if (file) await unlink(targetPath).catch(() => {});
    if (error.code === "EEXIST") {
      throw new DocsWriteError("A file with that name already exists.", 409);
    }
    throw error;
  } finally {
    await file?.close();
  }

  return [...parentSegments, fileName].join("/");
}
