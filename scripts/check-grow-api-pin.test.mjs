import { describe, expect, it } from "vitest";
import { findGrowApiPinViolations } from "./check-grow-api-pin.mjs";

const manifest = (file, sections) => ({ file, pkg: sections });

describe("findGrowApiPinViolations", () => {
  it("accepts manifests without the grow API dependency", () => {
    expect(findGrowApiPinViolations([manifest("package.json", { dependencies: { react: "19.0.0" } })])).toEqual([]);
  });

  it("accepts an exact stable pin", () => {
    const pkgs = [manifest("package.json", { dependencies: { "@behindthemusictree/grow-api": "19.0.0" } })];
    expect(findGrowApiPinViolations(pkgs)).toEqual([]);
  });

  it("rejects a prerelease pin, even when it is exact", () => {
    const violations = findGrowApiPinViolations([
      manifest("packages/grow-core/package.json", { devDependencies: { "@behindthemusictree/grow-api": "0.1.0-next.51" } }),
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("packages/grow-core/package.json: devDependencies");
  });

  it("rejects a range or a tag in any dependency field", () => {
    const violations = findGrowApiPinViolations([
      manifest("package.json", {
        dependencies: { "@behindthemusictree/grow-api": "^19.0.0" },
        peerDependencies: { "@behindthemusictree/grow-api": "next" },
      }),
    ]);
    expect(violations).toHaveLength(2);
  });
});
