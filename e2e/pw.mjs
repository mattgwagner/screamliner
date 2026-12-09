// Finds a Playwright install in a sibling checkout and serves public/ for the browser gates.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const bases = [new URL("../", import.meta.url).pathname, "/home/matt/Code/killsaws/", "/home/matt/Code/readerful/"];
let found = null;
for (const b of bases) for (const m of ["playwright-core", "playwright"]) { if (found) break; try { found = createRequire(b + "noop.js")(m); } catch { } }
if (!found) throw new Error("No playwright or playwright-core found in " + bases.join(", "));
export const launch = () => found.chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"] });
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", json: "application/json" };
export async function serve() {
  const root = new URL("../public", import.meta.url).pathname;
  const srv = createServer(async (req, res) => {
    const p = new URL(req.url, "http://x").pathname, name = p === "/" ? "/index.html" : p;
    try { const body = await readFile(root + name); res.writeHead(200, { "Content-Type": TYPES[name.split(".").pop()] || "application/octet-stream" }); res.end(body); }
    catch { res.writeHead(404); res.end("no"); }
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  return { url: "http://127.0.0.1:" + srv.address().port + "/", close: () => srv.close() };
}
