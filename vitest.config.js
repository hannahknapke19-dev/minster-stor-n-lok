import { defineConfig } from "vitest/config";

// Kept separate from vite.config.js so tests don't start the Cloudflare dev runtime.
export default defineConfig({
  test: {},
});
