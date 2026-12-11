// 构建：esbuild 打包卡片为 dist/lixiang-car-card.js（含 Three.js）。
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { build } from "esbuild";

const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.join(here, "dist");
fs.mkdirSync(dist, { recursive: true });

const glb = path.join(dist, "lixiang-l8.glb");
if (!fs.existsSync(glb)) {
  throw new Error("缺少 dist/lixiang-l8.glb");
}

const result = await build({
  entryPoints: [path.join(here, "src/lixiang-car-card.ts")],
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: true,
  legalComments: "none",
  write: false,
});

const js = result.outputFiles[0].contents;
fs.writeFileSync(path.join(dist, "lixiang-car-card.js"), js);

const sha = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 12);
console.log(JSON.stringify({
  js_bytes: js.length,
  js_sha256: sha(js),
  glb_bytes: fs.statSync(glb).size,
  glb_sha256: sha(fs.readFileSync(glb)),
}));
