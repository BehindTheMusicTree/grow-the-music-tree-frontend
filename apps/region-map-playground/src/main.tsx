import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@behindthemusictree/brand/tokens/theme.css";
import { App } from "./App";
import "./index.css";

const root = createRoot(document.getElementById("root")!);

async function start() {
  const response = await fetch("/index.json");
  if (!response.ok) throw new Error(`GET /index.json: ${response.status}`);
  root.render(<StrictMode><App index={await response.json()} /></StrictMode>);
}

start().catch((error: unknown) => root.render(<p role="alert">{String(error)}</p>));
