import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    globals: true,
    css: false,
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "e2e/**",
      "playwright.config.ts",
    ],
  },
  resolve: { alias: { "@": resolve(__dirname, "src") } },
});
