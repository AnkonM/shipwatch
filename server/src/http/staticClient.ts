import { existsSync } from "node:fs";
import { join } from "node:path";
import express, { type RequestHandler, type Router } from "express";

const A_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Serves the built client and falls back to index.html for client-side routes, so a reload on
 * /services/api works. Returns null when there is no build (dev, where Vite serves the client).
 */
export function staticClient(dir: string): Router | null {
  const indexFile = join(dir, "index.html");
  if (!existsSync(indexFile)) return null;

  const router = express.Router();
  router.use(
    express.static(dir, {
      // The page must be re-checked on every load so a deploy is picked up; the files in
      // /assets carry a content hash in their name, so they can never go stale.
      index: false,
      setHeaders: (res, path) => {
        res.setHeader(
          "Cache-Control",
          path === indexFile ? "no-cache" : `public, max-age=${A_YEAR_SECONDS}, immutable`,
        );
      },
    }),
  );
  router.get("*path", pageFallback(indexFile));
  return router;
}

function pageFallback(indexFile: string): RequestHandler {
  return (req, res, next) => {
    // An asset that does not exist must stay a 404 instead of becoming HTML the browser can't run,
    // and anything under /api keeps its own (JSON) not-found behaviour.
    if (req.path === "/api" || req.path.startsWith("/api/") || /\.[a-z0-9]+$/i.test(req.path)) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexFile);
  };
}
