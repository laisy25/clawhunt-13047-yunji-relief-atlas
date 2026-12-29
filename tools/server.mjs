/**
 * Tiny zero-dependency static server for the Yunji reference page and tests.
 * It only serves GET/HEAD, only inside the repository root, and never logs
 * request bodies (there are none).
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

export const REPO_ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

export function startServer({ root = REPO_ROOT, port = 0, host = "127.0.0.1", quiet = true } = {}) {
  const rootDir = path.resolve(root);
  const server = http.createServer(async (request, response) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" });
        response.end("Method Not Allowed");
        return;
      }
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      let relative = decodeURIComponent(url.pathname);
      if (relative.endsWith("/")) relative += "index.html";
      const target = path.resolve(rootDir, `.${relative}`);
      if (target !== rootDir && !target.startsWith(rootDir + path.sep)) {
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Forbidden");
        return;
      }
      let filePath = target;
      const info = await stat(filePath).catch(() => null);
      if (info && info.isDirectory()) filePath = path.join(filePath, "index.html");
      const body = await readFile(filePath);
      const headers = {
        "Content-Type": MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": body.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      };
      response.writeHead(200, headers);
      if (request.method === "HEAD") response.end();
      else response.end(body);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not Found");
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === "object" && address ? address.port : port;
      if (!quiet) {
        console.log(`Yunji reference: http://${host}:${actualPort}/reference/`);
      }
      resolve({
        server,
        port: actualPort,
        url: `http://${host}:${actualPort}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  const instance = await startServer({ port, quiet: false });
  console.log(`Serving ${REPO_ROOT} on ${instance.url} (Ctrl+C to stop)`);
}
