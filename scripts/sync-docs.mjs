import { copyFile, lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsRoot = path.join(root, "docs");
const publicRoot = path.join(root, "public");
const contentRoot = path.join(publicRoot, "content");
const manifestPath = path.join(publicRoot, "files.json");
const markdownExtensions = new Set([".md", ".markdown"]);

function isMarkdown(filePath) {
  return markdownExtensions.has(path.posix.extname(filePath).toLowerCase());
}

function isPdf(filePath) {
  return path.posix.extname(filePath).toLowerCase() === ".pdf";
}

async function walkFiles(directory, relativeDirectory = "", folders = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
  const files = [];

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      folders.push(relativePath);
      files.push(...await walkFiles(absolutePath, relativePath, folders));
    } else if (entry.isFile()) {
      files.push(relativePath);
    }
  }
  return files;
}

async function validateSourceRoot(sourceRoot) {
  const info = await lstat(sourceRoot);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error("The docs source must be a real directory, not a symlink.");
  }
}

function localReferencePath(reference, sourcePath) {
  let value = reference.trim().replace(/^<|>$/g, "");
  if (!value || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value)) return null;
  value = value.split(/[?#]/, 1)[0].replace(/\\/g, "/");
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (!value) return null;

  const segments = value.startsWith("/")
    ? []
    : path.posix.dirname(sourcePath).split("/").filter((segment) => segment && segment !== ".");
  for (const segment of value.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) return null;
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  return segments.join("/") || null;
}

function extractReferences(markdown) {
  const references = [];
  const inlineLinks = /!?\[[^\]]*\]\(\s*(?:<([^>\r\n]+)>|([^\s)]+))/g;
  const definitions = /^\s{0,3}\[[^\]]+\]:\s*(?:<([^>\r\n]+)>|(\S+))/gm;
  const embeds = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g;
  for (const match of markdown.matchAll(inlineLinks)) references.push(match[1] ?? match[2]);
  for (const match of markdown.matchAll(definitions)) references.push(match[1] ?? match[2]);
  for (const match of markdown.matchAll(embeds)) references.push(match[1]);
  return references;
}

export async function collectMarkdownPaths(sourceRoot) {
  await validateSourceRoot(sourceRoot);
  const files = await walkFiles(sourceRoot);
  return files.filter(isMarkdown);
}

export async function collectContent(sourceRoot) {
  await validateSourceRoot(sourceRoot);
  const folders = [];
  const allFiles = await walkFiles(sourceRoot, "", folders);
  const files = allFiles.filter((filePath) => isMarkdown(filePath) || isPdf(filePath));
  const markdownFiles = files.filter(isMarkdown);
  const availableFiles = new Set(allFiles);
  const contentFiles = new Set(files);
  const assets = new Set();

  for (const filePath of markdownFiles) {
    const markdown = await readFile(path.join(sourceRoot, ...filePath.split("/")), "utf8");
    for (const reference of extractReferences(markdown)) {
      const target = localReferencePath(reference, filePath);
      if (target && availableFiles.has(target) && !contentFiles.has(target)) assets.add(target);
    }
  }
  return { files, folders, assets: [...assets].sort() };
}

export async function syncDocs(sourceRoot = docsRoot, outputRoot = publicRoot) {
  const absoluteSource = path.resolve(sourceRoot);
  const absoluteOutput = path.resolve(outputRoot);
  const contentOutput = path.join(absoluteOutput, "content");
  const manifestOutput = path.join(absoluteOutput, "files.json");
  await mkdir(absoluteSource, { recursive: true });
  const payload = await collectContent(absoluteSource);

  await rm(contentOutput, { recursive: true, force: true });
  await mkdir(contentOutput, { recursive: true });
  for (const filePath of new Set([...payload.files, ...payload.assets])) {
    const sourcePath = path.join(absoluteSource, ...filePath.split("/"));
    const targetPath = path.join(contentOutput, ...filePath.split("/"));
    await mkdir(path.dirname(targetPath), { recursive: true });
    await copyFile(sourcePath, targetPath);
  }
  await mkdir(absoluteOutput, { recursive: true });
  await writeFile(manifestOutput, `${JSON.stringify({ version: 1, files: payload.files, folders: payload.folders }, null, 2)}\n`, "utf8");
  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await syncDocs();
  console.log(`Indexed ${result.files.length} Markdown files and staged ${result.assets.length} referenced assets.`);
}
