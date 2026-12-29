import type { CustomRenderMethodInput, Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { createStarfieldLayer } from "./starfieldLayer";

describe("starfield layer", () => {
  it("reads the point size range once, not on every frame", () => {
    const calls = new Map<PropertyKey, ReturnType<typeof vi.fn>>();
    // Every GL member is a stub returning a truthy handle; only the calls asserted below matter.
    const gl = new Proxy({} as Record<PropertyKey, unknown>, {
      get: (_target, name) => {
        if (name === "drawingBufferWidth" || name === "drawingBufferHeight") return 100;
        const stub = calls.get(name) ?? vi.fn(() => (name === "getParameter" ? new Float32Array([1, 64]) : 1));
        calls.set(name, stub);
        return stub;
      },
    }) as unknown as WebGL2RenderingContext;
    const map = {
      getCenter: () => ({ lng: 0, lat: 0 }),
      getBearing: () => 0,
      getPitch: () => 0,
      getRoll: () => 0,
    } as unknown as MapLibreMap;
    vi.stubGlobal("window", { devicePixelRatio: 2 });

    const layer = createStarfieldLayer();
    layer.onAdd?.(map, gl);
    layer.render(gl, { fov: 0.64 } as CustomRenderMethodInput);
    layer.render(gl, { fov: 0.64 } as CustomRenderMethodInput);

    expect(calls.get("drawArrays")).toHaveBeenCalledTimes(2);
    expect(calls.get("getParameter")).toHaveBeenCalledTimes(1);
    expect(calls.get("uniform2f")?.mock.calls.at(-1)?.slice(1)).toEqual([1, 64]);
    vi.unstubAllGlobals();
  });
});
