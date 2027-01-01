import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import json from "@rollup/plugin-json";
import commonjs from "@rollup/plugin-commonjs";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import externalGlobals from "rollup-plugin-external-globals";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const systemFile = here("../node_modules/@decky/ui/dist/module-system.js");
const names = [...readFileSync(systemFile, "utf8").matchAll(/^export (?:async )?(?:const|let|function) (\w+)/gm)].map((m) => m[1]);
const sharedCode = here("../src/");
// The doors in the shared code, and this version's side of each.
const doors = ["host.ts", "api.ts", "texts.ts"];
// One copy of the module finder, the one boot.ts filled in.
const shared = {
  name: "shared",
  resolveId(id, from) {
    if (id === "@decky/api") throw new Error(`${from}: Decky's line is only for the plugin`);
    const path = from && id.startsWith(".") ? resolve(dirname(from), id).replace(/\.js$/, ".ts") : "";
    if (/\/index\.(ts|jsx?|tsx)$/.test(path) && dirname(path) + "/" === sharedCode) throw new Error(`${from}: index.tsx is only for the plugin`);
    if (path.startsWith(sharedCode + "decky/")) {
      const own = path.slice((sharedCode + "decky/").length);
      if (!doors.includes(own)) throw new Error(`${from}: ${id} is only for the plugin`);
      return here("./src/" + own);
    }
    if (/\/module-system(\.js)?$/.test(id) && from?.includes("@decky/ui")) return "\0system";
    return null;
  },
  load: (id) => (id === "\0system" ? names.map((n) => `export const ${n} = window.__steamPip.system.${n};`).join("\n") : null),
  transform: (code, id) => (id.includes("@decky/ui") ? { code: code.replaceAll("window.SP_REACT", "window.__steamPipReact"), map: null } : null),
};
const common = () => [json(), commonjs(), nodeResolve({ browser: true, preserveSymlinks: false }),
  typescript({ tsconfig: here("./tsconfig.json"), filterRoot: here(".."), noEmitOnError: false })];
const output = (file) => ({ file, format: "iife", name: "steamPipBundle", inlineDynamicImports: true });
export default [
  { input: "src/boot.ts", plugins: common(), output: output("dist/boot.js"), context: "window" },
  { input: "src/shell.tsx", context: "window", output: output("dist/shell.js"),
    plugins: [shared, ...common(), externalGlobals({ react: "__steamPipReact", "react/jsx-runtime": "__steamPipJsx", "react-dom": "__steamPipDom" })],
    external: ["react", "react-dom"] },
];
