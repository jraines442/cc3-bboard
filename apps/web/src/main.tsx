import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { api } from "./lib/api";
import { syncServerClock } from "./lib/hooks";
import "./style.css";

// Deadlines are enforced by the server's clock; show countdowns against it too.
void syncServerClock(api.serverTime).catch(() => undefined);

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
