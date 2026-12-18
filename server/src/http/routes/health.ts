import { Router } from "express";

// Liveness only: answers while the process can serve requests. Mongo readiness is /ready (T2.6).
export function healthRouter(): Router {
  const router = Router();
  router.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  return router;
}
