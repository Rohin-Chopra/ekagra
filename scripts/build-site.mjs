// Builds the static site into site/dist:
//   /            landing page (site/index.html)
//   /demo/       the real web UI, running the real core in the browser on sample data
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const out = new URL("site/dist/", root);
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("demo/", out), { recursive: true });

const bundle = await build({
  entryPoints: [new URL("site/demo.ts", root).pathname],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2020",
  minify: true,
});
const demoJs = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const banner = `<div class="demo-bar"><span class="demo-msg"><b>Live demo</b><span class="demo-sub"> · changes stay in this browser</span></span><span class="demo-links"><button id="demo-reset" type="button">Reset</button><a href="/">Install</a></span></div>
<style>:root{--demo-bar:37px}.demo-bar{display:flex;justify-content:space-between;align-items:center;gap:12px;height:36px;padding:0 16px;font:13px/1 "Geist Variable",ui-sans-serif,system-ui,sans-serif;border-bottom:1px solid var(--border);background:var(--muted);color:var(--muted-foreground);white-space:nowrap}.demo-msg{overflow:hidden;text-overflow:ellipsis}.demo-bar b{color:var(--foreground);font-weight:600}.demo-links{display:flex;gap:16px}.demo-bar button,.demo-bar a{border:0;background:none;padding:0;color:var(--foreground);font:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}@media (max-width:420px){.demo-sub{display:none}}</style>`;

// The UI is the same single-file build the CLI embeds (ui/dist/index.html). The demo shim is a
// classic script placed before the app's module script, so it patches fetch/EventSource first.
let page = readFileSync(new URL("ui/dist/index.html", root), "utf8");
const head = '<meta charset="utf-8" />';
if (!page.includes(head) || !page.includes("<body>")) throw new Error("UI page markers not found");
page = page
  .replace("<title>ekagra</title>", "<title>ekagra · live demo</title>")
  .replace(head, `${head}\n<script>${demoJs}</script>`)
  .replace("<body>", `<body>\n${banner}`);
writeFileSync(new URL("demo/index.html", out), page);

for (const f of ["index.html", "404.html", "robots.txt"]) cpSync(new URL(`site/${f}`, root), new URL(f, out));
if (existsSync(new URL("site/assets/", root))) cpSync(new URL("site/assets/", root), new URL("assets/", out), { recursive: true });
console.log(`site built → site/dist (demo bundle ${(demoJs.length / 1024).toFixed(1)} KB)`);
