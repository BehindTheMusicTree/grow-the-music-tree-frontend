import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SHEET_VIEWPORT_QUERY } from "@behindthemusictree/ui";
import fixture from "@schemas/api/genealogy.fixture.json";
import { GenealogySchema } from "@schemas/api/genealogy";
import { AccountHost } from "@components/features/menu/AccountHost";
import GenealogySearch from "./GenealogySearch";

vi.mock("@components/features/menu/UserMenu", () => ({ UserMenu: () => <button type="button">Account</button> }));

const data = GenealogySchema.parse(fixture);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(selectedId: string | null = null) {
  const onPick = vi.fn();
  const onClosePanel = vi.fn();
  const selected = data.traditions.find((tradition) => tradition.wikidataId === selectedId) ?? null;
  render(
    <AccountHost>
      <GenealogySearch data={data} selected={selected} onPick={onPick} onClosePanel={onClosePanel} />
    </AccountHost>,
  );
  return { onPick, onClosePanel, input: screen.getByRole("combobox", { name: "Search the genealogy" }) };
}

const type = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
};

describe("GenealogySearch", () => {
  it("finds a tradition without its accent and picks it", () => {
    const { input, onPick } = setup();
    type(input, "taize");

    fireEvent.mouseDown(screen.getByRole("option", { name: /Taizé song/ }));

    expect(onPick).toHaveBeenCalledWith("Q101525913");
  });

  it("says when a tradition has no marker", () => {
    const { input } = setup();
    type(input, "sepolcro");

    expect(screen.getByRole("option", { name: /Sepolcro/ }).textContent).toContain("1700 – 1950 · not on the chart");
  });

  it("announces an empty result", () => {
    const { input } = setup();
    type(input, "zzzz");

    expect(screen.getByText("No traditions found")).toBeTruthy();
  });

  it("shows the selected tradition and closes its panel", () => {
    const { input, onClosePanel } = setup("Q101525913");
    expect(input).toHaveValue("Taizé song");

    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));

    expect(onClosePanel).toHaveBeenCalled();
  });

  it("stays empty on a sheet viewport, where the panel carries the title", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === SHEET_VIEWPORT_QUERY,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { input } = setup("Q101525913");

    expect(input).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Close panel" })).toBeNull();
  });
});
