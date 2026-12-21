import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { createBackendApp } from "./api/_backendApp.js";

async function startServer() {
  const app = createBackendApp();
  const PORT = 3000;

  // Serve static UI bundle with Vite integration
  if (process.env.NODE_ENV !== "production") {
    console.log("Boosting development server with Vite middleware runtime...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    console.log("Serving pre-compiled static assets (Production Mode)...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Global Express error handler so malformed/async errors never crash the server
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Unhandled Express error:", err?.message || err);
    if (!res.headersSent) {
      const status = typeof err?.status === "number" ? err.status : 500;
      const safeMessage =
        process.env.NODE_ENV === "production" && status >= 500
          ? "An unexpected error occurred."
          : err?.message || "An unexpected error occurred.";
      res.status(status).json({
        error: status >= 500 ? "Internal Server Error" : "Request Error",
        message: safeMessage
      });
    }
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`UrbanDash Server operational. Bind addresses: http://0.0.0.0:${PORT}`);
  });
}

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection caught safely:", reason);
});

startServer();
