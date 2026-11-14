import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// Same TZ as CI (ubuntu, UTC) so tests that depend on the runtime zone fail locally too (Q-50).
process.env.TZ = "UTC";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts"],
  },
});
