import type { IncomingMessage, ServerResponse } from "http";
import { createBackendApp } from "./_backendApp.js";

export const config = {
  api: {
    bodyParser: false
  }
};

const app = createBackendApp();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
