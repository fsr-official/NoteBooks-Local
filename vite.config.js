import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { docsApiPlugin } from "./scripts/docs-api-plugin.mjs";

const localRoot = path.dirname(fileURLToPath(import.meta.url));
const graphingCalculatorRoot = path.resolve(localRoot, "../NoteBooks-Calculator");

export default defineConfig({
  plugins: [react(), docsApiPlugin()],
  server: {
    host: "127.0.0.1",
    fs: { allow: [localRoot, graphingCalculatorRoot] },
  },
  preview: {
    host: "127.0.0.1",
  },
});
