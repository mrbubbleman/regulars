// Draws the app icons from the real cup component. Run by hand after changing the cup: node scripts/make-icons.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
// Vite comes with Vitest. It is what turns the TSX component into something Node can load.
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const icons = new URL("../public/icons/", import.meta.url);

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  logLevel: "error",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  server: { middlewareMode: true, ws: false },
});
const { Cup } = await vite.ssrLoadModule("/src/components/cup/cup.tsx");
const { evenly } = await vite.ssrLoadModule("/src/components/cup/crema.ts");
await vite.close();

const tokens = await readFile(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const colours = Object.fromEntries(
  [...tokens.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/g)].map(([, name, value]) => [name, value]),
);

/** Standalone, so every token becomes its value. */
function cup(detail) {
  return renderToStaticMarkup(
    createElement(Cup, { flavours: evenly(["caramel", "chocolate", "berry"]), rim: "go-back", detail }),
  )
    .replaceAll(/var\((--[\w-]+)\)/g, (_, name) => colours[name])
    .replaceAll(/ (class|data-level)="[^"]*"/g, "")
    .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
}

/** `cupSize` is the share of the icon the cup drawing takes up. */
const FILES = [
  { name: "icon-192.png", size: 192, cupSize: 0.92 },
  { name: "icon-512.png", size: 512, cupSize: 0.92 },
  { name: "apple-touch-icon.png", size: 180, cupSize: 0.92 },
  // Android may crop to a circle 80% wide, so everything has to sit inside that.
  { name: "icon-maskable-512.png", size: 512, cupSize: 0.72 },
];

await mkdir(icons, { recursive: true });
await writeFile(new URL("icon.svg", icons), `${cup("small")}\n`);
const browser = await chromium.launch();
try {
  for (const { name, size, cupSize } of FILES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${colours["--glaze"]}}
      svg{width:${cupSize * 100}vw;height:${cupSize * 100}vw}</style>${cup("large")}`,
    );
    await page.screenshot({ path: fileURLToPath(new URL(name, icons)) });
    await page.close();
  }
} finally {
  await browser.close();
}
