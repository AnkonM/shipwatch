import { existsSync } from "node:fs";
import { join, sep } from "node:path";
import express, { type RequestHandler, type Router } from "express";

const A_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Serves the built client and falls back to index.html for client-side routes, so a reload on
 * /services/api works. Returns null when there is no build (dev, where Vite serves the client).
 */
export function staticClient(dir: string): Router | null {
  const indexFile = join(dir, "index.html");
  const assetsDir = join(dir, "assets") + sep;
  if (!existsSync(indexFile)) return null;

  const router = express.Router();
  router.use(
    express.static(dir, {
      // Only the files Vite puts in /assets carry a content hash, so only they can be cached for
      // good. The page and anything else (a favicon added later) must be re-checked every time.
      index: false,
      setHeaders: (res, path) => {
        res.setHeader(
          "Cache-Control",
          path.startsWith(assetsDir) ? `public, max-age=${A_YEAR_SECONDS}, immutable` : "no-cache",
        );
      },
    }),
  );
  router.get("*path", pageFallback(indexFile));
  return router;
}

function pageFallback(indexFile: string): RequestHandler {
  return (req, res, next) => {
    // A missing build file must stay a 404 instead of becoming HTML the browser can't run, and
    // anything under /api keeps its own (JSON) not-found behaviour. The extension rule is limited
    // to /assets because service names may contain dots (/services/my.service is a page).
    if (req.path === "/api" || req.path.startsWith("/api/") || req.path.startsWith("/assets/")) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexFile);
  };
}
