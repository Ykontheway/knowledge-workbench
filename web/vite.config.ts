import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { managementProxy } from "./dev/management-proxy.ts";
import { mutationProxy } from "./dev/mutation-proxy.ts";
import { connectionProxy } from "./dev/connection-proxy.ts";
import { libraryProxy } from "./dev/library-proxy.ts";
import { toolProxy } from "./dev/tool-proxy.ts";
import { taskProxy } from "./dev/task-proxy.ts";
import { importProxy } from "./dev/import-proxy.ts";
import { contextProxy } from "./dev/context-proxy.ts";
import { searchProxy } from "./dev/search-proxy.ts";
import { diffProxy } from "./dev/diff-proxy.ts";
import { historyProxy } from "./dev/history-proxy.ts";
import { documentProxy } from "./dev/document-proxy.ts";
import { evidenceProxy } from "./dev/evidence-proxy.ts";
import { chatProxy } from "./dev/chat-proxy.ts";

// A relative base keeps the build portable: the same dist/ works on GitHub Pages
// (served under /knowledge/) and on any static host, because routing uses the hash.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss(), connectionProxy(), libraryProxy(), importProxy(), taskProxy(), chatProxy(), toolProxy(), searchProxy(), contextProxy(), evidenceProxy(), documentProxy(), historyProxy(), diffProxy(), managementProxy(), mutationProxy()],
  envPrefix: "VITE_",
  server: {
    host: "127.0.0.1",
    allowedHosts: ["localhost"],
    cors: false,
    strictPort: true,
    // The snapshot lives in ../demo so that Python and the site share one file.
    fs: { allow: [".."] },
  },
  preview: { host: "127.0.0.1", allowedHosts: ["localhost"], cors: false, proxy: {} },
  test: {
    environment: "node",
    maxWorkers: 2, // Bound CPU/hash work so asynchronous UI checks remain deterministic in CI.
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "dev/**/*.test.ts"],
  },
});
