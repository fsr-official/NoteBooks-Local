import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { docsApiPlugin } from "./scripts/docs-api-plugin.mjs";

export default defineConfig(({ mode }) => {
  const { DESMOS_API_KEY = "" } = loadEnv(mode, process.cwd(), "DESMOS_API_KEY");

  return {
    plugins: [react(), docsApiPlugin()],
    envPrefix: [],
    define: {
      "import.meta.env.DESMOS_API_KEY": JSON.stringify(DESMOS_API_KEY),
    },
    server: {
      host: "127.0.0.1",
    },
    preview: {
      host: "127.0.0.1",
    },
  };
});
