import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(`./packages/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    // Test against sources, so no build is needed and both packages share one core instance.
    alias: [
      { find: /^click2edit$/, replacement: src("click2edit/src/index.ts") },
      { find: /^click2edit-react$/, replacement: src("react/src/index.tsx") },
    ],
  },
  test: {
    environment: "happy-dom",
    include: ["packages/*/test/**/*.test.{ts,tsx}"],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
