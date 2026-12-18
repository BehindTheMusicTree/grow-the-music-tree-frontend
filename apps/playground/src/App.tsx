import { useCallback, useState } from "react";
import {
  PopupProvider,
  usePopup,
  useConnectivityErrorPopup,
  CriteriaMinimum,
  GenreUuidSchema,
  type GenreUuid,
  PlayerProvider,
  usePlayer,
  PlayerTrack,
  TrackListProvider,
  TrackListSidebarVisibilityProvider,
  TrackNounProvider,
  useFetchWrapper,
  libraryEndpoints,
  SongDetailed,
  SongDetailedSchema,
} from "@behindthemusictree/app-kit";
import { BasePopup, InternalErrorPopup, NetworkErrorPopup } from "@behindthemusictree/app-kit-ui/popup";
import { GenreTreeView, PlayerPanel, type GetGenreTreeShareUrl } from "@behindthemusictree/app-kit-ui/genre-tree";
import { Button, RingLoader, Skeleton } from "@behindthemusictree/ui";
import GenreCreationPopup from "./GenreCreationPopup";
import GenreRenamePopup from "./GenreRenamePopup";

const getBackendBaseUrl = () => "/api/grow-prototype-proxy/";

function useLoadTrack(): (trackId: string) => Promise<PlayerTrack> {
  const { fetch } = useFetchWrapper(getBackendBaseUrl);

  return useCallback(
    async (trackId: string): Promise<PlayerTrack> => {
      const track = await fetch<SongDetailed>(
        libraryEndpoints.reference.songs.detail(trackId),
        true,
        false,
      );
      if (!track) {
        throw new Error(`Failed to load track ${trackId}`);
      }
      if (!track.youtubeVideo) {
        throw new Error(`Song ${trackId} has no YouTube video`);
      }
      return {
        id: trackId,
        kind: "youtube",
        youtubeVideoId: track.youtubeVideo.id,
        title: track.title,
        artists: track.artists?.map((artist) => ({ uuid: artist.uuid, name: artist.name })),
      };
    },
    [fetch],
  );
}

function ReferenceGenreTree() {
  const { showPopup, hidePopup } = usePopup();
  const [allowWheelRotation, setAllowWheelRotation] = useState(false);
  const [focusGenreUuid, setFocusGenreUuid] = useState<string | null>(null);
  const [selectedGenreUuid, setSelectedGenreUuid] = useState<GenreUuid | null>(
    () => { const parsed = GenreUuidSchema.safeParse(new URLSearchParams(window.location.search).get("genre")); return parsed.success ? parsed.data : null; },
  );
  const [artistUuid, setArtistUuid] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("artist"),
  );

  const updateQueryParam = useCallback((key: string, value: string | null) => {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  const handleSelectedGenreUuidChange = useCallback((id: GenreUuid | null) => {
    setSelectedGenreUuid(id);
    updateQueryParam("genre", id);
  }, [updateQueryParam]);

  const handleArtistUuidChange = useCallback((uuid: string | null) => {
    setArtistUuid(uuid);
    if (uuid) updateQueryParam("genre", null);
    updateQueryParam("artist", uuid);
  }, [updateQueryParam]);

  const getShareUrl = useCallback<GetGenreTreeShareUrl>((target) => {
    const url = new URL(window.location.href);
    if (target.kind === "genre") {
      url.searchParams.set("genre", target.genreUuid);
      if (target.artistUuid) url.searchParams.set("artist", target.artistUuid);
      else url.searchParams.delete("artist");
    } else {
      url.searchParams.set("artist", target.uuid);
      url.searchParams.delete("genre");
    }
    return url.href;
  }, []);

  const showCriteriaCreationPopup = useCallback(
    (parent: CriteriaMinimum | null = null) => {
      showPopup(
        <GenreCreationPopup
          parent={parent}
          scope="reference"
          getBackendBaseUrl={getBackendBaseUrl}
          onClose={hidePopup}
        />,
      );
    },
    [hidePopup, showPopup],
  );

  const showGenreRenamePopup = useCallback(
    (genre: CriteriaMinimum) => {
      showPopup(
        <GenreRenamePopup
          genre={genre}
          scope="reference"
          getBackendBaseUrl={getBackendBaseUrl}
          onClose={hidePopup}
        />,
      );
    },
    [hidePopup, showPopup],
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-1 mb-2">
        <Button
          variant={allowWheelRotation ? "default" : "outline"}
          size="sm"
          onClick={() => setAllowWheelRotation((allowed) => !allowed)}
        >
          Rotation
        </Button>
        <Button size="sm" onClick={() => showCriteriaCreationPopup(null)}>
          Add root
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <GenreTreeView
          scope="reference"
          placement="regions"
          searchTrailingAction={
            <Button size="sm" onClick={() => showPopup(
              <BasePopup title="Account" onClose={hidePopup} isDismissable>
                Demo account
              </BasePopup>,
            )}>
              Account
            </Button>
          }
          searchFullWidthBreakpoint="sm"
          allowWheelRotation={allowWheelRotation}
          showAddRoot={false}
          focusGenreUuid={focusGenreUuid}
          onFocusGenreChange={setFocusGenreUuid}
          handleGenreCreationAction={showCriteriaCreationPopup}
          handleGenreRenameAction={showGenreRenamePopup}
          getBackendBaseUrl={getBackendBaseUrl}
          selectedGenreUuid={selectedGenreUuid}
          onSelectedGenreUuidChange={handleSelectedGenreUuidChange}
          artistUuid={artistUuid}
          onArtistUuidChange={handleArtistUuidChange}
          getShareUrl={getShareUrl}
        />
      </div>
    </div>
  );
}

function DemoPopupButton() {
  const { showPopup, hidePopup } = usePopup();

  return (
    <Button
      onClick={() =>
        showPopup(
          <BasePopup title="Demo popup" onClose={hidePopup} isDismissable>
            <p>
              This confirms `popup` exports render correctly alongside
              `@behindthemusictree/ui`.
            </p>
          </BasePopup>,
        )
      }
    >
      Open popup
    </Button>
  );
}

function PopupHost() {
  const { activePopup } = usePopup();
  return <>{activePopup}</>;
}

// Mirrors grow's Player panel: the YouTube player needs a mounted PlayerVideoSurface.
function AppContent() {
  useConnectivityErrorPopup({
    isAccountPage: false,
    routeRequiresAuth: false,
    routeRequiresSpotify: false,
    renderers: {
      renderAuthPopup: () => null,
      renderSpotifyOnlyAuthPopup: () => null,
      renderInternalErrorPopup: (errorCode, { onClose }) => <InternalErrorPopup errorCode={errorCode} onClose={onClose} />,
      renderSpotifyAuthErrorPopup: () => null,
      renderGoogleAuthErrorPopup: () => null,
      renderNetworkErrorPopup: (errorCode, { onClose }) => <NetworkErrorPopup errorCode={errorCode} onClose={onClose} />,
    },
  });
  const [loading, setLoading] = useState(false);
  const { playerTrackObject, isLoading: isPlayerLoading } = usePlayer();
  const isPlayerVisible = playerTrackObject !== null || isPlayerLoading;

  return (
    <>
      <div
        style={{
          padding: 24,
          fontFamily: "system-ui, sans-serif",
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        <h1>
          app-kit playground{" "}
          <span style={{ fontSize: 14, fontWeight: 400, color: "#888" }}>
            v{import.meta.env.VITE_APP_KIT_VERSION}
          </span>
        </h1>
        <p>
          Minimal harness exercising `popup` exports, `@behindthemusictree/ui`
          components, and `genre-tree`'s `GenreTreeView` against the reference
          scope on the staging backend.
        </p>

        <div
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            margin: "16px 0",
          }}
        >
          <Button onClick={() => setLoading((v) => !v)}>Toggle loading</Button>
          <DemoPopupButton />
          {loading ? <RingLoader size={20} /> : null}
        </div>

        {loading ? (
          <Skeleton style={{ height: 32, width: 240 }} />
        ) : (
          <div style={{ flex: 1, minHeight: 0 }}>
            <ReferenceGenreTree />
          </div>
        )}
      </div>
      <PlayerPanel
        isVisible={isPlayerVisible}
        className="top-3"
      />
      <PopupHost />
    </>
  );
}

export function App() {
  const loadTrack = useLoadTrack();

  return (
    <TrackNounProvider singular="song" plural="songs">
      <PlayerProvider loadTrack={loadTrack}>
        <PopupProvider>
          <TrackListSidebarVisibilityProvider>
            <TrackListProvider getBackendBaseUrl={getBackendBaseUrl} schema={SongDetailedSchema}>
              <AppContent />
            </TrackListProvider>
          </TrackListSidebarVisibilityProvider>
        </PopupProvider>
      </PlayerProvider>
    </TrackNounProvider>
  );
}
