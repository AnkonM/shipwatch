import { Router } from "express";
import type { DeploymentsRepo } from "../../services/ports.js";

export function healthRouter(deploymentsRepo: DeploymentsRepo): Router {
  const router = Router();

  // Liveness only: answers while the process can serve requests, even if Mongo is down.
  router.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Readiness: can this instance do useful work? Today that means Mongo answers (docs/03).
  router.get("/ready", async (req, res) => {
    try {
      await deploymentsRepo.ping();
      res.json({ status: "ok" });
    } catch (err) {
      // The cause goes to the log, not to the caller: it can name hosts and ports.
      req.log.warn({ err }, "not ready: mongo ping failed");
      res.status(503).json({ status: "unavailable", check: "mongo" });
    }
  });

  return router;
}
