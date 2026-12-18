import { API_PREFIX } from "@shipwatch/shared";
import express, { type Express } from "express";
import { healthRouter } from "./http/routes/health.js";

// Dependencies (repositories, GitHub gateway, clock, config) are injected here from T2 onward.
export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(API_PREFIX, healthRouter());

  // Unknown API routes get a JSON 404; the standard error shape and handler arrive in T2.6.
  app.use(API_PREFIX, (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  return app;
}
