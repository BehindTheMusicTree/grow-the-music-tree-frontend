import { describe, it, expect } from "vitest";

import * as growCore from "./index";

describe("root barrel", () => {
  it("re-exports the package's public surface from every domain", () => {
    expect(growCore.useFetchWrapper).toBeTypeOf("function");
    expect(growCore.SessionProvider).toBeTypeOf("function");
    expect(growCore.useSession).toBeTypeOf("function");
    expect(growCore.PopupProvider).toBeTypeOf("function");
    expect(growCore.usePlayer).toBeTypeOf("function");
    expect(growCore.useListGenres).toBeTypeOf("function");
  });
});
