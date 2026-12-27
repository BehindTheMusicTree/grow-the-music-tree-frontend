import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@behindthemusictree/genre-tree-view/styles.css";
import { App } from "./App";
import { AncestryExample } from "./AncestryExample";
import { FamilyExample } from "./FamilyExample";
import { loadMergedGraph } from "./merged-graph";
import { MergedExample } from "./MergedExample";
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
} else if (new URLSearchParams(window.location.search).has("merged")) {
  loadMergedGraph(window.location.search)
    .then((graph) => {
      root.render(<StrictMode><MergedExample {...graph} /></StrictMode>);
    })
    .catch(showError);
} else {
  try {
    const fixture = resolveFixture(window.location.search);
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
