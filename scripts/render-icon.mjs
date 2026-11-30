/**
 * 用纯几何画出 M + 小人，避免头顶多余半圆缺口。
 * 需要本机有 magick；没有则写一份 SVG 再用 PowerShell 栅格化。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const outSvg = path.join(root, "..", "media", "icon-brand.svg");
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" ry="96" fill="#1F2328"/>
  <!-- 粗 M：中间谷底是平直的，不挖半圆 -->
  <path fill="#F5F5F5" d="
    M96 404 V132
    h58
    L228 312
    L256 268
    L284 312
    L358 132
    h58
    V404
    h-62
    V220
    L302 360
    h-92
    L158 220
    V404
    H96 Z"/>
  <!-- 小人：完整圆头 + 肩，头顶不再开半圆缺口 -->
  <circle cx="256" cy="248" r="28" fill="#F5F5F5"/>
  <path fill="#F5F5F5" d="M196 404c0-42 27-68 60-68h0c33 0 60 26 60 68v8H196v-8Z"/>
</svg>
`;
fs.writeFileSync(outSvg, svg, "utf8");
console.log(outSvg);
