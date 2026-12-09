// Local preview server. Defaults to localhost; set HOST to reach it from other devices.
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 4871);
const root = `${import.meta.dir}/public`;

const server = Bun.serve({
  hostname,
  port,
  async fetch(req) {
    const { pathname } = new URL(req.url);
    const name = pathname === "/" ? "/index.html" : pathname;
    if (name.includes("..")) return new Response("No.", { status: 400 });
    const file = Bun.file(root + name);
    if (!(await file.exists())) return new Response("Nothing built here yet.", { status: 404 });
    return new Response(file, { headers: { "Cache-Control": "no-store" } });
  },
});

console.log(`Screamliner is open at http://${server.hostname}:${server.port}`);
