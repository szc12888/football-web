import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // dev.js is a local-only Windows wrapper (not version-controlled); ignore
    // so `eslint .` does not flag its require() import on machines that have it.
    "dev.js",
  ]),
]);
