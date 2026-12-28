import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GenreTreeSearch } from "./GenreTreeSearch";

const searchedQueries = vi.hoisted(() => [] as string[]);

vi.mock("./search", () => ({
  useArtistSearchGroup: (_baseUrl: unknown, query: string) => {
    searchedQueries.push(query);
    return undefined;
  },
  useSongSearchGroup: () => undefined,
}));
vi.mock("./GenreSearch", () => ({
  default: ({ onQueryChange }: { onQueryChange: (text: string) => void }) => (
    <input aria-label="Search" onChange={(event) => onQueryChange(event.target.value)} />
  ),
}));

describe("GenreTreeSearch", () => {
  afterEach(cleanup);

  it("never renders the remote groups with the previous query after the text changes", () => {
    const props = {
      artistSearch: true,
      songSearch: true,
    } as unknown as ComponentProps<typeof GenreTreeSearch>;
    render(<GenreTreeSearch {...props} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search" }), { target: { value: "go" } });
    searchedQueries.length = 0;

    fireEvent.change(screen.getByRole("textbox", { name: "Search" }), { target: { value: "bibi" } });

    expect([...new Set(searchedQueries)]).toEqual(["bibi"]);
  });
});
