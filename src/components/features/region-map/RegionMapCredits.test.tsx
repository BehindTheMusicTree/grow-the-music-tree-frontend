import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { RegionGeography } from "@schemas/api/region-map";
import { RegionMapCredits } from "./RegionMapCredits";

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

afterEach(cleanup);

describe("RegionMapCredits", () => {
  it("keeps the short credit visible and opens the full credits with the data offer", () => {
    render(<RegionMapCredits geography={geography} />);

    expect(screen.getByRole("link", { name: "© OpenStreetMap contributors" })).toHaveAttribute(
      "href",
      "https://www.openstreetmap.org/copyright",
    );
    expect(screen.getByRole("link", { name: "geoBoundaries" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download the ODbL region data" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Map data" }));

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

  it("shows no OpenStreetMap credit or data offer for a map without ODbL sources", () => {
    render(
      <RegionMapCredits
        geography={{
          notice: "Each source is credited below.",
          databaseLicense: null,
          dataOffer: null,
          credits: [{ credit: "Natural Earth", license: "public-domain", licenseUrl: null, sourceUrl: null, citation: null }],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Map data" }));

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/Natural Earth/)).toBeInTheDocument();
  });
});
