#!/usr/bin/env node
// アイコン生成(再生成用)。使い方: NODE_PATH=... node tools/make-icons.js staging|prod
// 白い「C」（COCOMI のマーク）を、シリーズ共通のティール地に置く。
// staging は下に橙の帯を付けて、本番のアイコンとホーム画面で見分けがつくようにする。
"use strict";
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const variant = process.argv[2] === "prod" ? "prod" : "staging";
const out = process.argv[3] || path.resolve(__dirname, "../icons");
const CHROME = process.env.CHROME || "/usr/bin/google-chrome-stable";

function svg(kind) {
  const maskable = kind !== "any";
  const stg = variant === "staging";
  const bandH = stg ? (maskable ? 124 : 120) : 0;
  const bandY = 512 - bandH;
  const band = stg ? `<rect x="0" y="${bandY}" width="512" height="${bandH}" fill="#c2410c"/>` : "";
  // 帯があるときは C を少し上げ、maskable はセーフゾーン（中央80%）に収める
  const cy = stg ? (maskable ? 230 : 220) : (maskable ? 268 : 275);
  const size = maskable ? 260 : 300;
  const frame = maskable
    ? `<rect x="86" y="${cy - 175}" width="340" height="340" rx="56" fill="none" stroke="#fff" stroke-width="14"/>`
    : `<rect x="76" y="${cy - 190}" width="360" height="360" rx="64" fill="none" stroke="#fff" stroke-width="16"/>`;
  const body = `
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#14a7ad"/>
        <stop offset="1" stop-color="#1f4f7a"/>
      </linearGradient>
      <clipPath id="c"><rect width="512" height="512" rx="${maskable ? 0 : 112}"/></clipPath>
    </defs>
    <g clip-path="url(#c)">
      <rect width="512" height="512" fill="url(#g)"/>
      ${band}
      ${frame}
      <text x="256" y="${cy}" text-anchor="middle" dominant-baseline="central"
            font-family="system-ui, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
            font-weight="750" font-size="${size}" fill="#fff">C</text>
      <text x="${maskable ? 404 : 418}" y="${cy + (maskable ? 124 : 140)}" text-anchor="end" dominant-baseline="central"
            font-family="system-ui, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif"
            font-weight="800" font-size="${maskable ? 64 : 72}" fill="#ffd166">3D</text>
    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${body}</svg>`;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, args: ["--no-sandbox", "--disable-gpu"], headless: "new" });
  const page = await browser.newPage();
  async function render(kind, size, file, transparent) {
    await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg(kind).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
    await page.screenshot({ path: path.join(out, file), omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
  }
  await render("any", 192, "icon-192.png", true);
  await render("any", 512, "icon-512.png", true);
  await render("maskable", 192, "icon-maskable-192.png", false);
  await render("maskable", 512, "icon-maskable-512.png", false);
  await render("maskable", 180, "apple-touch-icon.png", false);
  await browser.close();
  console.log("icons:", variant, out);
})();
