import { cp, copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pdfjsRoot = path.join(root, "node_modules", "pdfjs-dist");
const publicJsRoot = path.join(root, "public", "js");

await mkdir(publicJsRoot, { recursive: true });
await Promise.all([
  copyFile(
    path.join(pdfjsRoot, "build", "pdf.worker.min.mjs"),
    path.join(publicJsRoot, "pdf.worker.min.mjs"),
  ),
  cp(
    path.join(pdfjsRoot, "cmaps"),
    path.join(publicJsRoot, "pdfjs-cmaps"),
    { recursive: true },
  ),
  cp(
    path.join(pdfjsRoot, "standard_fonts"),
    path.join(publicJsRoot, "pdfjs-standard-fonts"),
    { recursive: true },
  ),
]);

console.log("Prepared local PDF.js worker, character maps, and standard fonts.");
