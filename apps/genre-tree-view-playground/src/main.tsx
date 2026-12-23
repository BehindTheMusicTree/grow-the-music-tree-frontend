import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@behindthemusictree/genre-tree-view/styles.css";
import { App } from "./App";
import { AncestryExample } from "./AncestryExample";
import { FamilyExample } from "./FamilyExample";
import { loadFixture, resolveFixture } from "./playground-fixture";

const root = createRoot(document.getElementById("root")!);

// Fails loudly: an invalid fixture parameter shows the error and mounts no tree.
function showError(error: unknown) {
  root.render(<pre style={{ padding: 24, color: "crimson" }}>{String(error)}</pre>);
}

if (new URLSearchParams(window.location.search).has("ancestry")) {
  root.render(<StrictMode><AncestryExample /></StrictMode>);
} else if (new URLSearchParams(window.location.search).has("family")) {
  root.render(<StrictMode><FamilyExample /></StrictMode>);
} else {
  try {
    const { fixture, legacyReplay } = resolveFixture(window.location.search);
    if (legacyReplay) {
      const url = new URL(window.location.href);
      url.searchParams.set("fixture", "control");
      window.history.replaceState(window.history.state, "", url);
    }
    loadFixture(fixture)
      .then((nodes) => {
        root.render(
          <StrictMode>
            <App fixture={fixture} initialPopCoreNodes={nodes} />
          </StrictMode>,
        );
      })
      .catch(showError);
  } catch (error) {
    showError(error);
  }
}
