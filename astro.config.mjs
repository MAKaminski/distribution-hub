import { defineConfig } from "astro/config";

// Static output only: no server functions, so the site runs on Vercel Hobby at $0.
export default defineConfig({ output: "static", devToolbar: { enabled: false } });
