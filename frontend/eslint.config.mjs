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
    // dev.js 是 Windows 本地适配的 dev 启动包装（跨平台兼容，已入库）；
    // 仍全局忽略，避免个别机器未安装该文件时 eslint 对 require() 报错。
    "dev.js",
  ]),
]);
