import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { PlayerProvider, type PlayerTrack } from "@behindthemusictree/grow-core/player";
import {
  TrackBaseSchema,
  TrackListProvider,
  TrackListSidebarVisibilityProvider,
  useTrackList,
} from "@behindthemusictree/grow-core/genre-tree";
import { render } from "../../test-utils";
import ArtistActionBand from "../artist/ArtistActionBand";
import PlayerControls from "../PlayerControls";
import TrackListSidebar from "./TrackListSidebar";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));
vi.mock("../../../../grow-core/src/transport/usePlaybackFetch", () => ({
  usePlaybackFetch: () => ({ fetchBound: fetchMock, fetchLatest: fetchMock }),
}));
vi.mock("../../../../grow-core/src/player/youtubeIframeApi", () => ({
  loadYoutubeIframeApi: () => new Promise(() => {}),
}));

let audios: FakeAudio[] = [];

class FakeAudio {
  currentTime = 0;
  volume = 1;
  duration = 120;
  private listeners: Record<string, (() => void)[]> = {};

  constructor(public src: string) {
    audios.push(this);
  }

  addEventListener(event: string, listener: () => void) {
    (this.listeners[event] ||= []).push(listener);
  }

  removeEventListener() {}

  play = () => {
    this.dispatch("playing");
    return Promise.resolve();
  };

  pause() {}

  dispatch(event: string) {
    (this.listeners[event] ?? []).forEach((listener) => listener());
  }
}

const titles = ["One", "Two", "Three", "Four"];
const uuidOf = (title: string) => `00000000-0000-4000-8000-00000000000${titles.indexOf(title) + 1}`;
const tracks = titles.map((title) => ({
  uuid: uuidOf(title),
  title,
  artists: null,
  album: null,
  trackNumber: null,
  genre: null,
  rating: null,
  language: null,
  playCount: 0,
  createdOn: "2024-01-01T00:00:00.000Z",
  updatedOn: null,
}));
const loadTrack = async (id: string): Promise<PlayerTrack> => ({ id, kind: "audio", title: id, streamUrl: id });
const getBackendBaseUrl = () => "https://b.example";

function Start() {
  const { playNewTrackListFromArtist } = useTrackList();
  return (
    <button
      onClick={() => void playNewTrackListFromArtist({ uuid: "ar", name: "A" }, "reference", { ordering: "title" })}
    >
      start
    </button>
  );
}

function Close() {
  const { closePlayer } = useTrackList();
  return <button onClick={closePlayer}>close</button>;
}

const row = (title: string) => screen.getAllByRole("listitem").find((item) => within(item).queryByText(title))!;
const clickRow = (title: string) => fireEvent.click(within(row(title)).getByRole("button", { name: new RegExp(`^Play ${title}`) }));
const waitForAudio = (title: string) => waitFor(() => expect(audios.at(-1)!.src).toBe(uuidOf(title)));

async function expectPlaying(title: string) {
  await waitFor(() => expect(within(row(title)).getByRole("img", { name: "Playing" })).toBeInTheDocument());
  expect(screen.queryByRole("status", { name: "Loading track" })).not.toBeInTheDocument();
  expect(audios.at(-1)!.src).toBe(uuidOf(title));
}

describe("TrackListSidebar selection", () => {
  beforeEach(async () => {
    audios = [];
    vi.stubGlobal("Audio", FakeAudio);
    fetchMock.mockResolvedValue({
      overallTotal: titles.length,
      next: null,
      previous: null,
      results: tracks,
      page: 1,
      pageSize: 100,
      totalPages: 1,
    });
    render(
      <PlayerProvider loadTrack={loadTrack}>
        <TrackListSidebarVisibilityProvider>
          <TrackListProvider getBackendBaseUrl={getBackendBaseUrl} schema={TrackBaseSchema}>
            <Start />
            <TrackListSidebar />
            <PlayerControls />
            <Close />
            <section aria-label="Artist">
              <ArtistActionBand artist={{ uuid: "ar", name: "A", playableTracksCount: titles.length }} />
            </section>
          </TrackListProvider>
        </TrackListSidebarVisibilityProvider>
      </PlayerProvider>,
    );
    fireEvent.click(screen.getByText("start"));
    await expectPlaying("One");
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each(["Two", "Three", "Four"])("plays and selects the clicked row %s", async (title) => {
    clickRow(title);
    await expectPlaying(title);
  });

  it("plays and selects the first row after another one", async () => {
    clickRow("Three");
    await waitForAudio("Three");
    clickRow("One");
    await expectPlaying("One");
  });

  it("advances to the following row when the clicked track ends", async () => {
    clickRow("Two");
    await waitForAudio("Two");
    act(() => audios.at(-1)!.dispatch("ended"));
    await expectPlaying("Three");
  });

  it("goes to the following row on Next", async () => {
    clickRow("Two");
    await waitForAudio("Two");
    fireEvent.click(screen.getByRole("button", { name: "Next track" }));
    await expectPlaying("Three");
  });

  it("plays the same artist again after a close", async () => {
    fireEvent.click(screen.getByText("close"));
    const audiosBeforePlay = audios.length;
    fireEvent.click(within(screen.getByRole("region", { name: "Artist" })).getByRole("button", { name: /Play/ }));
    await waitFor(() => expect(audios.length).toBeGreaterThan(audiosBeforePlay));
    await expectPlaying("One");
  });

  it("goes to the preceding row on Previous", async () => {
    clickRow("Three");
    await waitForAudio("Three");
    fireEvent.click(screen.getByRole("button", { name: "Previous track" }));
    await expectPlaying("Two");
  });
});
