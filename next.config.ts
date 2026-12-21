import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Demo mode (npm run demo) builds into its own folder so it can run beside
  // the real dev server — Next 16 allows one dev server per distDir.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // @libsql/client (and its native libsql addon) is on Next's default
  // serverExternalPackages list — no override needed since JOBDASH-003
  // dropped better-sqlite3. playwright-core (kit PDF rendering) does dynamic
  // requires the bundler can't follow.
  serverExternalPackages: ["playwright-core"],
  // The dev-tools badge sat on top of the sidebar footer in every screenshot and demo.
  devIndicators: false,
};

export default nextConfig;
