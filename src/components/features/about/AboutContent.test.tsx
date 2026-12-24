import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AboutContent from "@components/features/about/AboutContent";
import { trackEvent } from "@lib/analytics";

vi.mock("@components/features/menu/OrgSocialLinks", () => ({ default: () => null }));
vi.mock("@components/features/about/AboutTheMusicTreeLockup", () => ({ AboutTheMusicTreeLockup: () => null }));
vi.mock("@lib/analytics", () => ({ trackEvent: vi.fn() }));

describe("AboutContent", () => {
  afterEach(cleanup);

  it("calls onClose from the TheMusicTree button", () => {
    const onClose = vi.fn();
    render(<AboutContent onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "TheMusicTree" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("presents the tagline and the roadmap", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.getByText("The map of the world's music.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What's next" })).toBeInTheDocument();
  });

  it("does not promise features that do not exist yet outside the roadmap", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.queryByText(/sign in with Google to see your library/i)).not.toBeInTheDocument();
  });

  it("keeps the target data flow collapsed until its summary is clicked", () => {
    render(<AboutContent onClose={vi.fn()} />);
    const section = screen.getByRole("group");
    expect(section).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("heading", { name: "Where our data is heading" }));
    expect(section).toHaveAttribute("open");
  });

  it("presents the data flow as a target, with named diagrams", () => {
    render(<AboutContent onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("heading", { name: "Where our data is heading" }));
    expect(screen.getByText(/this is the target we are working towards/i)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^curation loop:/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^publication:/i })).toBeInTheDocument();
  });

  it("links to the genealogy page", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.getByRole("link", { name: "genealogy chart" })).toHaveAttribute("href", "/genealogy");
  });

  it("links the API repository", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.getByRole("link", { name: "API" })).toHaveAttribute(
      "href",
      "https://github.com/BehindTheMusicTree/grow-the-music-tree-api",
    );
  });

  it("credits Wikidata as the source of the genre tree", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Wikidata" })).toHaveAttribute("href", "https://www.wikidata.org");
  });

  it("has no map data section by default", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.queryByRole("heading", { name: "Map data" })).toBeNull();
  });

  it("keeps a link to the admin area", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
  });

  it("links the GrowTheMusicTree Tipeee page", () => {
    render(<AboutContent onClose={vi.fn()} />);
    expect(screen.getByRole("link", { name: /support us on tipeee/i })).toHaveAttribute(
      "href",
      "https://fr.tipeee.com/growthemusictree/",
    );
  });

  it("tracks clicks on the Tipeee link", () => {
    render(<AboutContent onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("link", { name: /support us on tipeee/i }));
    expect(trackEvent).toHaveBeenCalledWith("tipeee_click", { source: "about" });
  });
});
