"use client";

/**
 * Generalized from grow-the-music-tree-frontend's original `PlayerContext.tsx`, which was
 * hard-typed to `UploadedTrackDetailed` and imported grow's `useDownloadTrack`/
 * `useListUploadedTracks` data hooks directly. This version works with a generic `PlayerTrack`
 * shape and an injected async `loadTrack` loader, so any app's uploaded-track
 * library (or any other track source) can drive it without this package depending on either
 * app's data-fetching hooks or domain types.
 *
 * Playback mechanics (play/pause, volume, duration, `currentTimeRef`) are unchanged from the
 * original. What changed: the "how do we get from a track id to playable audio" step is now the
 * caller's responsibility (`loadTrack`), and `loadTrackForPlayer` takes just a track id instead of
 * a full track object + scope — so a track's title/artists are only known once `loadTrack`
 * resolves, not immediately when playback starts (a deliberate simplification; the original showed
 * the track's title while its audio was still downloading).
 *
 * `PlayerTrack` is a discriminated union on `kind`: `"audio"` tracks play through a real
 * `HTMLAudioElement`, `"youtube"` tracks play through a YouTube IFrame player mounted into the
 * `PlayerVideoSurface` component. Both are driven through the same `MediaController` interface so
 * play/pause/seek/volume code never needs to branch on track kind.
 */

import { createContext, useContext, useState, ReactNode, useRef, useEffect, useCallback, useMemo } from "react";
import { PlaybackFailures } from "./PlaybackFailures";
import { usePlaybackContext } from "../transport/PlaybackContext";
import { reportBackendFailure } from "../transport/backend-failure-reporter";
import { PlayStates } from "./PlayStates";
import { MediaController, AudioMediaController, YoutubeMediaController } from "./MediaController";
import { loadYoutubeIframeApi } from "./youtubeIframeApi";

export interface PlayerTrackArtist {
  /** Lets consumers link the artist (e.g. to an artist page); absent for sources without artist ids. */
  uuid?: string;
  name: string;
}

interface PlayerTrackBase {
  id: string;
  title: string;
  artists?: PlayerTrackArtist[];
}

export interface AudioPlayerTrack extends PlayerTrackBase {
  kind: "audio";
  streamUrl: string;
}

export interface YoutubePlayerTrack extends PlayerTrackBase {
  kind: "youtube";
  youtubeVideoId: string;
  /** Set when the video can't be embedded/played; next/previous navigation skips the track. */
  unplayableReason?: string | null;
  availability?: { status: "eligible" | "blocked" | "unknown"; reason: string | null; country: string | null };
}

/** Minimal shape the player needs to play a track and identify it. Extend as needed per app. */
export type PlayerTrack = AudioPlayerTrack | YoutubePlayerTrack;

export interface PlayerTrackEndEvent {
  trackId: string;
  videoId?: string;
  error?: { code: number; message: string };
}

export type PlayerTrackEndHandler = (event?: PlayerTrackEndEvent) => void;

const isPlayable = (track: PlayerTrack) => track.kind !== "youtube" || !track.unplayableReason && track.availability?.status !== "blocked";

function youtubeErrorMessage(code: number): string {
  if (code === 153) return "YouTube player configuration error. Retry playback.";
  if (code === 100) return "Video not found";
  if (code === 101 || code === 150) return "Embedding disabled by the video owner";
  return `YouTube playback error (code ${code})`;
}

interface PlayerTrackObject {
  track: PlayerTrack;
  mediaController?: MediaController;
  isReady: boolean;
  loadError?: string;
}

interface PlayerContextType {
  playerTrackObject: PlayerTrackObject | null;
  hasPlaybackFailure: (videoId: string) => boolean;
  retryPlayback: () => Promise<void>;
  /** Track id confirmed by the media source's actual playing event. */
  playbackConfirmedTrackId: string | null;
  isPlaying: boolean;
  setIsPlaying: (isPlaying: boolean) => void;
  currentTimeRef: React.MutableRefObject<number>;
  duration: number;
  setDuration: (duration: number) => void;
  volume: number;
  setVolume: (volume: number) => void;
  seekTo: (time: number) => void;
  playState: PlayStates;
  setPlayState: (state: PlayStates) => void;
  handlePlayPauseAction: () => void;
  loadTrackForPlayer: (trackId: string) => void;
  /** Stops playback and unloads the current track, so `playerTrackObject` becomes `null`. */
  stop: () => void;
  isLoading: boolean;
  handleNextTrack: (
    trackList: PlayerTrack[],
    currentTrack: PlayerTrack,
    onTrackChange: (track: PlayerTrack) => void,
  ) => void;
  handlePreviousTrack: (
    trackList: PlayerTrack[],
    currentTrack: PlayerTrack,
    onTrackChange: (track: PlayerTrack) => void,
  ) => void;
  onTrackEnd: PlayerTrackEndHandler | null;
  setOnTrackEnd: (callback: PlayerTrackEndHandler | null) => void;
  /** Container the YouTube IFrame player mounts into. Render `<PlayerVideoSurface />` to attach it. */
  videoContainerRef: React.RefObject<HTMLDivElement>;
}

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

interface PlayerProviderProps {
  children: ReactNode;
  /** Resolves a track id to a playable `PlayerTrack`. */
  loadTrack: (trackId: string) => Promise<PlayerTrack>;
}

export function PlayerProvider({ children, loadTrack }: PlayerProviderProps) {
  const playback = usePlaybackContext();
  const failures = useRef(new PlaybackFailures());
  const generation = useRef(0);
  const loadedPlaybackKey = useRef(playback.key);
  const terminal = useRef(false);
  const hasPlaybackFailure = useCallback((videoId: string) => failures.current.has(videoId, playback.key), [playback.key]);
  const [playerTrackObject, setPlayerTrackObject] = useState<PlayerTrackObject | null>(null);
  const [playbackConfirmedTrackId, setPlaybackConfirmedTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(50);
  const [playState, setPlayState] = useState<PlayStates>(PlayStates.STOPPED);
  const [isLoading, setIsLoading] = useState(false);
  const [onTrackEnd, setOnTrackEndState] = useState<PlayerTrackEndHandler | null>(null);
  const setOnTrackEnd = useCallback((callback: PlayerTrackEndHandler | null) => {
    setOnTrackEndState(() => callback);
  }, []);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const youtubePlayerRef = useRef<YT.Player | null>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const currentTimeRef = useRef(0);
  const currentTrackIdRef = useRef<string | null>(null);
  const onTrackEndRef = useRef(onTrackEnd);
  useEffect(() => {
    onTrackEndRef.current = onTrackEnd;
  }, [onTrackEnd]);

  const setVolume = useCallback((nextVolume: number) => {
    if (!Number.isFinite(nextVolume)) return;
    setVolumeState(Math.max(0, Math.min(100, nextVolume)));
  }, []);

  useEffect(() => {
    if (playerTrackObject?.isReady) playerTrackObject.mediaController?.setVolume(volume);
  }, [playerTrackObject?.isReady, playerTrackObject?.mediaController, volume]);

  const seekTo = useCallback(
    (time: number) => {
      const mediaController = playerTrackObject?.isReady ? playerTrackObject.mediaController : undefined;
      if (!mediaController || !Number.isFinite(time)) return;
      const seekTime = Math.max(0, duration > 0 ? Math.min(duration, time) : time);
      mediaController.setCurrentTime(seekTime);
      currentTimeRef.current = seekTime;
    },
    [duration, playerTrackObject?.isReady, playerTrackObject?.mediaController],
  );

  // Kick off the YouTube IFrame API script fetch as soon as the provider mounts, rather than on
  // the first youtube-track play click — that first click otherwise pays for both the script
  // fetch and the player iframe boot back-to-back, which is what makes it visibly slow.
  useEffect(() => {
    loadYoutubeIframeApi().catch(() => {
      // Swallowed: loadYoutubeTrack retries the same call and surfaces the error there.
    });
  }, []);

  // YouTube's IFrame API has no continuous timeupdate-style event, so poll it into the same
  // currentTimeRef audio tracks update via their "timeupdate" listener. Also doubles as the
  // duration source, since a video's duration isn't reliably known right after loadVideoById.
  useEffect(() => {
    const interval = setInterval(() => {
      const player = youtubePlayerRef.current;
      if (player) {
        currentTimeRef.current = player.getCurrentTime();
        setDuration(player.getDuration());
      }
    }, 250);
    return () => clearInterval(interval);
  }, []);

  const handleYoutubeStateChange = useCallback((event: YT.OnStateChangeEvent) => {
    if (event.data === window.YT.PlayerState.PLAYING) {
      const trackId = currentTrackIdRef.current;
      if (trackId) setPlaybackConfirmedTrackId(trackId);
    }
    if (event.data === window.YT.PlayerState.ENDED) {
      setPlaybackConfirmedTrackId(null);
      setPlayState(PlayStates.STOPPED);
      setIsPlaying(false);
      const trackId = currentTrackIdRef.current;
      if (trackId) onTrackEndRef.current?.({ trackId });
    }
  }, []);

  const loadAudioTrack = useCallback(
    (track: AudioPlayerTrack) => {
      const audio = new Audio(track.streamUrl);
      audio.volume = volume / 100;
      audioElementRef.current = audio;

      audio.addEventListener("loadedmetadata", () => {
        if (audioElementRef.current !== audio) return;
        setDuration(audio.duration);
      });

      audio.addEventListener("timeupdate", () => {
        // Only update ref - no state updates to prevent re-renders
        currentTimeRef.current = audio.currentTime;
      });

      audio.addEventListener("playing", () => {
        if (currentTrackIdRef.current === track.id) setPlaybackConfirmedTrackId(track.id);
      });

      audio.addEventListener("ended", () => {
        if (audioElementRef.current !== audio || terminal.current) return;
        terminal.current = true;
        if (currentTrackIdRef.current === track.id) setPlaybackConfirmedTrackId(null);
        setPlayState(PlayStates.STOPPED);
        setIsPlaying(false);
        const trackId = currentTrackIdRef.current;
        if (trackId) onTrackEndRef.current?.({ trackId });
      });

      audio.addEventListener("error", (e) => {
        console.error("Audio error event fired:", e);
        if (currentTrackIdRef.current === track.id) setPlaybackConfirmedTrackId(null);
      });

      setPlayerTrackObject({ track, mediaController: new AudioMediaController(audio), isReady: true, loadError: undefined });
      setPlayState(PlayStates.PLAYING);
      setIsPlaying(true);
      audio.play().catch((error) => {
        console.error("Error auto-playing audio:", error);
      });
    },
    [volume],
  );

  const loadYoutubeTrack = useCallback(
    async (track: YoutubePlayerTrack) => {
      const request = generation.current;
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
      const container = videoContainerRef.current;
      if (!container) {
        throw new Error("PlayerVideoSurface must be rendered before a YouTube track can be loaded");
      }

      const YT = await loadYoutubeIframeApi();
      if (request !== generation.current) return;
      const mount = document.createElement("div");
      container.replaceChildren(mount);

      await new Promise<void>((resolve) => {
        const player = new YT.Player(mount, {
          videoId: track.youtubeVideoId,
          // Without these the API defaults to a 640x390 iframe that overflows the surface.
          width: "100%",
          height: "100%",
          playerVars: { autoplay: 1, controls: 0 },
          events: {
            onReady: () => {
              if (request !== generation.current || terminal.current) { player.destroy(); resolve(); return; }
              youtubePlayerRef.current = player;
              setPlayerTrackObject({ track, mediaController: new YoutubeMediaController(player), isReady: true, loadError: undefined });
              setPlayState(PlayStates.PLAYING);
              setIsPlaying(true);
              resolve();
            },
            onStateChange: (event: YT.OnStateChangeEvent) => {
              if (request !== generation.current || terminal.current) return;
              if (event.data === window.YT.PlayerState.ENDED) terminal.current = true;
              handleYoutubeStateChange(event);
            },
            onError: (event: YT.OnErrorEvent) => {
              if (request !== generation.current || terminal.current) return;
              terminal.current = true;
              if ([100, 101, 150].includes(event.data)) failures.current.add(track.youtubeVideoId, playback.key);
              const loadError = youtubeErrorMessage(event.data);
              const trackId = currentTrackIdRef.current;
              setPlaybackConfirmedTrackId(null);
              setPlayerTrackObject((prev) =>
                prev?.track.id === trackId ? { ...prev, loadError } : { track, isReady: false, loadError },
              );
              setPlayState(PlayStates.STOPPED);
              setIsPlaying(false);
              if (trackId) onTrackEndRef.current?.({ trackId, videoId: track.youtubeVideoId, error: { code: event.data, message: loadError } });
              resolve();
            },
          },
        });
      });
    },
    [handleYoutubeStateChange, playback.key],
  );

  const loadTrackForPlayer = useCallback(
    (trackId: string) => {
      const request = ++generation.current;
      loadedPlaybackKey.current = playback.key;
      let resolvedTrack: PlayerTrack | null = null;
      terminal.current = false;
      currentTrackIdRef.current = trackId;
      setPlaybackConfirmedTrackId(null);
      currentTimeRef.current = 0;
      setDuration(0);
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current.currentTime = 0;
        audioElementRef.current = null;
      }
      if (youtubePlayerRef.current) {
        youtubePlayerRef.current.pauseVideo();
      }

      setPlayerTrackObject(null);
      setIsLoading(true);
      setPlayState(PlayStates.LOADING);

      loadTrack(trackId)
        .then((track) => {
          if (request !== generation.current) return;
          resolvedTrack = track;
          if (!isPlayable(track)) throw new Error(track.kind === "youtube" && track.availability?.reason === "region_blocked" ? "Unavailable in your country" : "Video unavailable");
          return track.kind === "youtube" ? loadYoutubeTrack(track) : loadAudioTrack(track);
        })
        .catch((error) => {
          // Before the guard: a superseded load is still a backend failure.
          reportBackendFailure(error, "query");
          if (request !== generation.current) return;
          setPlaybackConfirmedTrackId(null);
          setPlayState(PlayStates.STOPPED);
          setPlayerTrackObject({
            track: resolvedTrack ?? { id: trackId, kind: "audio", streamUrl: "", title: "" },
            isReady: false,
            loadError: error?.message ?? "Failed to load track",
          });
        })
        .finally(() => {
          if (request === generation.current) setIsLoading(false);
        });
    },
    [loadTrack, loadAudioTrack, loadYoutubeTrack, playback.key],
  );

  const stop = useCallback(() => {
    generation.current++;
    terminal.current = true;
    currentTrackIdRef.current = null;
    currentTimeRef.current = 0;
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
    }
    if (youtubePlayerRef.current) {
      youtubePlayerRef.current.destroy();
      youtubePlayerRef.current = null;
    }
    videoContainerRef.current?.replaceChildren();
    setPlayerTrackObject(null);
    setPlaybackConfirmedTrackId(null);
    setDuration(0);
    setIsLoading(false);
    setPlayState(PlayStates.STOPPED);
    setIsPlaying(false);
  }, []);

  const previousPlaybackKey = useRef(playback.key);
  useEffect(() => {
    if (previousPlaybackKey.current === playback.key) return;
    previousPlaybackKey.current = playback.key;
    failures.current.clear();
    if (currentTrackIdRef.current && loadedPlaybackKey.current !== playback.key && playerTrackObject?.track.kind !== "audio") {
      loadTrackForPlayer(currentTrackIdRef.current);
    }
  }, [playback.key, loadTrackForPlayer, playerTrackObject]);

  const [retryTrackId, setRetryTrackId] = useState<string | null>(null);
  useEffect(() => {
    if (!retryTrackId) return;
    setRetryTrackId(null);
    loadTrackForPlayer(retryTrackId);
  }, [retryTrackId, loadTrackForPlayer]);

  const retryPlayback = useCallback(async () => {
    try {
      await playback.refresh(true);
      failures.current.clear();
      setRetryTrackId(currentTrackIdRef.current);
    } catch (error: unknown) {
      setPlayerTrackObject((previous) => previous && ({
        ...previous,
        loadError: error instanceof Error ? error.message : "Unable to refresh playback context",
      }));
    }
  }, [playback]);

  const handleNextTrack = useCallback(
    (trackList: PlayerTrack[], currentTrack: PlayerTrack, onTrackChange: (track: PlayerTrack) => void) => {
      if (!trackList || !currentTrack) return;

      const currentIndex = trackList.findIndex((track) => track.id === currentTrack.id);
      if (currentIndex === -1) return;

      const nextTrack = trackList.slice(currentIndex + 1).find((track) => isPlayable(track) && (track.kind !== "youtube" || !hasPlaybackFailure(track.youtubeVideoId)));
      if (nextTrack) {
        onTrackChange(nextTrack);
        loadTrackForPlayer(nextTrack.id);
      }
    },
    [loadTrackForPlayer, hasPlaybackFailure],
  );

  const handlePreviousTrack = useCallback(
    (trackList: PlayerTrack[], currentTrack: PlayerTrack, onTrackChange: (track: PlayerTrack) => void) => {
      if (!trackList || !currentTrack) return;

      const currentIndex = trackList.findIndex((track) => track.id === currentTrack.id);
      if (currentIndex === -1) return;

      const previousTrack = trackList.slice(0, currentIndex).reverse().find((track) => isPlayable(track) && (track.kind !== "youtube" || !hasPlaybackFailure(track.youtubeVideoId)));
      if (previousTrack) {
        onTrackChange(previousTrack);
        loadTrackForPlayer(previousTrack.id);
      }
    },
    [loadTrackForPlayer, hasPlaybackFailure],
  );

  // Cleanup media on unmount
  useEffect(() => {
    return () => {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      if (youtubePlayerRef.current) {
        youtubePlayerRef.current.destroy();
        youtubePlayerRef.current = null;
      }
    };
  }, []);

  const handlePlayPauseAction = useCallback(() => {
    if (playState === PlayStates.LOADING) return;
    if (!playerTrackObject?.isReady) return;

    const mediaController = playerTrackObject.mediaController;
    if (!mediaController) return;

    if (playState === PlayStates.PLAYING) {
      mediaController.pause();
      setPlayState(PlayStates.PAUSED);
      setIsPlaying(false);
    } else {
      terminal.current = false;
      mediaController.play();
      setPlayState(PlayStates.PLAYING);
      setIsPlaying(true);
    }
  }, [playerTrackObject?.isReady, playerTrackObject?.mediaController, playState]);

  const contextValue = useMemo(
    () => ({
      playerTrackObject,
      hasPlaybackFailure,
      retryPlayback,
      playbackConfirmedTrackId,
      isPlaying,
      setIsPlaying,
      currentTimeRef,
      duration,
      setDuration,
      volume,
      setVolume,
      seekTo,
      playState,
      setPlayState,
      handlePlayPauseAction,
      loadTrackForPlayer,
      stop,
      isLoading,
      handleNextTrack,
      handlePreviousTrack,
      onTrackEnd,
      setOnTrackEnd,
      videoContainerRef,
    }),
    [
      playerTrackObject,
      hasPlaybackFailure,
      retryPlayback,
      playbackConfirmedTrackId,
      isPlaying,
      duration,
      volume,
      playState,
      isLoading,
      handlePlayPauseAction,
      loadTrackForPlayer,
      stop,
      handleNextTrack,
      handlePreviousTrack,
      onTrackEnd,
      setOnTrackEnd,
      seekTo,
      setVolume,
    ],
  );

  return <PlayerContext.Provider value={contextValue}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (context === undefined) {
    throw new Error("usePlayer must be used within a PlayerProvider");
  }
  return context;
}

const VIDEO_SURFACE_FILL_CLASSES = "relative overflow-hidden [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:size-full";

/**
 * Mounts the YouTube IFrame player. Only needed by apps that play `"youtube"`-kind tracks.
 * The iframe fills this element, so size it with `className` (e.g. `aspect-video w-full`).
 */
export function PlayerVideoSurface({ className }: { className?: string }) {
  const { videoContainerRef } = usePlayer();
  return (
    <div
      ref={videoContainerRef}
      className={className ? `${VIDEO_SURFACE_FILL_CLASSES} ${className}` : VIDEO_SURFACE_FILL_CLASSES}
    />
  );
}

// Custom hook for components that need real-time currentTime updates
export function useCurrentTime() {
  const { currentTimeRef } = usePlayer();
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(currentTimeRef.current);
    }, 100); // Update every 100ms for smooth UI

    return () => clearInterval(interval);
  }, [currentTimeRef]);

  return currentTime;
}
