"use client";

import { ReactNode, useCallback, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient, useFetchWrapper, usePlaybackFetch, ConnectivityErrorProvider, PlaybackContextProvider, usePlaybackContext } from "@behindthemusictree/grow-core/transport";
import { SessionProvider } from "@behindthemusictree/grow-core/auth";
import { SessionProvider as AuthSessionProvider } from "next-auth/react";
import { TrackNounProvider } from "@behindthemusictree/grow-core/track-noun";
import { PopupProvider } from "@behindthemusictree/grow-core/popup";
import { PlayerProvider, PlayerTrack } from "@behindthemusictree/grow-core/player";
import {
  TrackListSidebarVisibilityProvider,
  TrackListProvider,
  libraryEndpoints,
  SongDetailedSchema,
  type GenreScope,
} from "@behindthemusictree/grow-core/genre-tree";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { toPlayerTrack } from "@lib/player-track";
import { notifyBackendFailure } from "@lib/backend-error-toast";

interface ProvidersProps {
  children: NonNullable<ReactNode>;
}

// grow only plays tracks from the reference (community) tree.
const PLAYER_SCOPE = "reference" satisfies GenreScope;

function useLoadTrack(getBackendBaseUrl: () => string): (trackId: string) => Promise<PlayerTrack> {
  const { fetchLatest } = usePlaybackFetch(getBackendBaseUrl);
  const { refresh } = usePlaybackContext();

  return useCallback(
    async (trackId: string): Promise<PlayerTrack> => {
      await refresh();
      const response = await fetchLatest(libraryEndpoints[PLAYER_SCOPE].songs.detail(trackId), true, false);
      if (!response) {
        throw new Error(`Failed to load track ${trackId}`);
      }
      return toPlayerTrack(SongDetailedSchema.parse(response));
    },
    [fetchLatest, refresh],
  );
}

function PlaybackProviders({ children }: ProvidersProps) {
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const loadContext = useCallback(() => fetch("playback/context/", true, false), [fetch]);
  return <PlaybackContextProvider loadContext={loadContext}><AppProviders>{children}</AppProviders></PlaybackContextProvider>;
}

function PlaybackContextError() {
  const { error, refresh } = usePlaybackContext();
  if (!error) return null;
  return (
    <div role="alert">
      Unable to check playback location.{' '}
      <button type="button" onClick={() => { void refresh(true).catch(() => {}); }}>Retry</button>
    </div>
  );
}

function AppProviders({ children }: ProvidersProps) {
  const loadTrack = useLoadTrack(getGrowBackendBaseUrl);

  return (
    <PlayerProvider loadTrack={loadTrack}>
      <PopupProvider>
        <TrackListSidebarVisibilityProvider>
          <TrackListProvider
            getBackendBaseUrl={getGrowBackendBaseUrl}
            schema={SongDetailedSchema}
          >
            <PlaybackContextError />
            {children}
          </TrackListProvider>
        </TrackListSidebarVisibilityProvider>
      </PopupProvider>
    </PlayerProvider>
  );
}

export default function Providers({ children }: ProvidersProps) {
  const [queryClient] = useState(() => createQueryClient({ onFallbackError: notifyBackendFailure }));
  return (
    <AuthSessionProvider>
      <QueryClientProvider client={queryClient}>
        <ConnectivityErrorProvider>
          <SessionProvider>
            <TrackNounProvider singular="song" plural="songs">
              <PlaybackProviders>{children}</PlaybackProviders>
            </TrackNounProvider>
          </SessionProvider>
        </ConnectivityErrorProvider>
      </QueryClientProvider>
    </AuthSessionProvider>
  );
}
