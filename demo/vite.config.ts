import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // GitHub Pages serves the demo from /click2edit/; Vercel and local dev from /.
  base: process.env.DEMO_BASE ?? "/",
  resolve: {
    // The demo runs against package sources, exactly as users import them.
    alias: [
      { find: /^click2edit$/, replacement: path("../packages/click2edit/src/index.ts") },
      { find: /^click2edit\/styles\.css$/, replacement: path("../packages/click2edit/src/styles.css") },
      { find: /^click2edit\/suggest$/, replacement: path("../packages/click2edit/src/suggest.ts") },
      { find: /^click2edit-react$/, replacement: path("../packages/react/src/index.tsx") },
    ],
  },
  build: {
    rollupOptions: {
      input: { main: path("index.html"), react: path("react.html") },
    },
  },
});
