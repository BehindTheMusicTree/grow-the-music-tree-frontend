import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RegionGeography } from "@schemas/api/region-map";
import { RegionMapCreditLabel, RegionMapSources } from "./RegionMapCredits";

const geography: RegionGeography = {
  notice: "Each source is credited below.",
  databaseLicense: { name: "ODbL-1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  dataOffer: { url: "https://tiles.example.org/regions/offers/abc.zip", version: "def" },
  credits: [
    {
      credit: "© OpenStreetMap contributors",
      license: "ODbL-1.0",
      licenseUrl: "https://www.openstreetmap.org/copyright",
      sourceUrl: null,
      citation: null,
    },
    { credit: "Districts via geoBoundaries", license: "ODbL-1.0", licenseUrl: null, sourceUrl: null, citation: "A citation" },
  ],
};

const naturalEarthOnly: RegionGeography = {
  notice: "Each source is credited below.",
  databaseLicense: null,
  dataOffer: null,
  credits: [{ credit: "Natural Earth", license: "public-domain", licenseUrl: null, sourceUrl: null, citation: null }],
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const osmLink = () => screen.queryByRole("link", { name: "© OpenStreetMap contributors" });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("RegionMapCreditLabel", () => {
  it("stays until the map is drawn, then five more seconds", async () => {
    const { rerender } = render(<RegionMapCreditLabel geography={geography} drawn={false} />);
    await wait(10_000);
    expect(osmLink()).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    expect(screen.getByRole("link", { name: "geoBoundaries" })).toHaveAttribute("href", "https://www.geoboundaries.org/");

    rerender(<RegionMapCreditLabel geography={geography} drawn />);
    await wait(4_999);
    expect(osmLink()).toBeInTheDocument();
    await wait(1);
    expect(osmLink()).not.toBeInTheDocument();
  });

  it("stays while a link has the focus", async () => {
    render(<RegionMapCreditLabel geography={geography} drawn />);
    fireEvent.focus(osmLink()!);
    await wait(5_000);
    expect(osmLink()).toBeInTheDocument();

    fireEvent.blur(osmLink()!, { relatedTarget: screen.getByRole("link", { name: "geoBoundaries" }) });
    expect(osmLink()).toBeInTheDocument();
    fireEvent.blur(osmLink()!);
    expect(osmLink()).not.toBeInTheDocument();
  });

  it("stays while hovered", async () => {
    render(<RegionMapCreditLabel geography={geography} drawn />);
    const label = osmLink()!.parentElement!;
    fireEvent.pointerEnter(label);
    await wait(5_000);
    expect(osmLink()).toBeInTheDocument();

    fireEvent.pointerLeave(label);
    expect(osmLink()).not.toBeInTheDocument();
  });

  it("shows nothing without an OpenStreetMap or geoBoundaries source", () => {
    const { container } = render(<RegionMapCreditLabel geography={naturalEarthOnly} drawn={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("RegionMapSources", () => {
  it("lists every source with the database license and the data offer", () => {
    render(<RegionMapSources geography={geography} />);

    expect(screen.getByRole("heading", { name: "Map data" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download the ODbL region data" })).toHaveAttribute(
      "href",
      "https://tiles.example.org/regions/offers/abc.zip",
    );
    expect(within(screen.getByText(/^Database license:/)).getByRole("link", { name: "ODbL-1.0" })).toHaveAttribute(
      "href",
      "https://opendatacommons.org/licenses/odbl/1-0/",
    );
    expect(screen.getByText("A citation")).toBeInTheDocument();
  });

  it("offers no license or download without ODbL sources", () => {
    render(<RegionMapSources geography={naturalEarthOnly} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/Natural Earth/)).toBeInTheDocument();
  });
});
