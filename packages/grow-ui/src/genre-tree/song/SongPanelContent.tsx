"use client";

import { useState, type ReactNode } from "react";
import InlineError from "../../feedback/InlineError";
import { Pause, Play } from "lucide-react";
import { ActionBand, ActionButton, FieldList, PANEL_LABEL_CLASS, PanelBleed, PanelSection, Skeleton } from "@behindthemusictree/ui";
import { PlayStates, usePlayer } from "@behindthemusictree/grow-core/player";
import {
  ArtistNames,
  musicBrainzRecordingUrl,
  songUnplayableReason,
  useSongHistory,
  useTrackList,
  type CriteriaMinimum,
  type GenreSelectionNode,
  type RenderArtistLink,
  type SongDetailed,
} from "@behindthemusictree/grow-core/genre-tree";
import type { GenreScope } from "@behindthemusictree/grow-core/genre-tree";
import ShareActionButton from "../ShareActionButton";
import type { GenreTreeShareTarget } from "../share";

export type SongPanelContentProps = {
  song: SongDetailed;
  scope: GenreScope;
  getBackendBaseUrl: () => string;
  shareUrl?: string;
  renderArtistLink: RenderArtistLink;
} & (
  | {
      /** One root-to-genre trail per placement of the song's genre; empty when the tree doesn't hold it. */
      genrePaths: GenreSelectionNode[][];
      onSelectGenreNode: (node: GenreSelectionNode, trail: GenreSelectionNode[]) => void;
      onSelectGenre?: never;
    }
  | {
      /** The genre alone opens, for a host without a tree. */
      onSelectGenre: (genre: CriteriaMinimum) => void;
      genrePaths?: never;
      onSelectGenreNode?: never;
    }
);

const MAX_GENRE_TRAILS = 5;
const numberFormat = new Intl.NumberFormat("en");
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

const externalLink = "text-[var(--color-primary)] hover:underline focus-visible:underline";

function SongHistory({ uuid, getBackendBaseUrl }: { uuid: string; getBackendBaseUrl: () => string }) {
  const [open, setOpen] = useState(false);
  const history = useSongHistory(uuid, getBackendBaseUrl, open);
  let body: ReactNode = null;
  if (history.status === "loading") body = <Skeleton className="h-10" aria-busy="true" />;
  else if (history.status === "error") body = <InlineError message="Could not load the history." onRetry={history.retry} />;
  else if (history.status === "success")
    body =
      history.entries.length === 0 ? (
        <p className="text-[var(--color-text-muted)]">No changes yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--color-border)]">
          {history.entries.map((entry) => (
            <li key={entry.uuid} className="py-1.5 text-body">
              <span className="font-medium">{entry.action}</span>
              {entry.oldValue !== null || entry.newValue !== null ? (
                <span className="text-[var(--color-text-muted)]">
                  {" "}
                  — {entry.oldValue ?? "none"} → {entry.newValue ?? "none"}
                </span>
              ) : null}
              <span className="block text-caption text-[var(--color-text-muted)]">
                {entry.actorPseudo ?? "Anonymous"} · {dateFormat.format(new Date(entry.createdOn))}
              </span>
            </li>
          ))}
        </ul>
      );

  return (
    <PanelBleed padded className="border-t border-[var(--color-border)]">
      <details onToggle={(event) => setOpen(event.currentTarget.open)} className="pb-2.5">
        <summary className={`mt-2.5 cursor-pointer ${PANEL_LABEL_CLASS}`}>
          History
        </summary>
        <div className="mt-1.5">{body}</div>
      </details>
    </PanelBleed>
  );
}

export default function SongPanelContent(props: SongPanelContentProps) {
  const { song, scope, getBackendBaseUrl, shareUrl, renderArtistLink } = props;
  const { playNewTrackListFromTrackUuid } = useTrackList<SongDetailed>();
  const { playerTrackObject, playState, handlePlayPauseAction } = usePlayer();
  const unplayableReason = songUnplayableReason(song);
  const isCurrent = playerTrackObject?.track.id === song.uuid;
  const isPlaying = isCurrent && playState === PlayStates.PLAYING;
  const shareTarget: GenreTreeShareTarget = { kind: "song", uuid: song.uuid, name: song.title, scope };
  const musicBrainzUrl = musicBrainzRecordingUrl(song);

  const fields: { label: string; value: ReactNode }[] = [];
  if (song.genre) {
    const paths = props.genrePaths && props.genrePaths.length > 0 ? props.genrePaths.slice(0, MAX_GENRE_TRAILS) : null;
    const { onSelectGenre } = props;
    const genre = song.genre;
    fields.push({
      label: "Genre",
      value: onSelectGenre ? (
        <button type="button" onClick={() => onSelectGenre(genre)} className="hover:underline">
          {genre.name}
        </button>
      ) : paths ? (
        <span className="flex flex-col gap-1">
          {paths.map((path) => (
            <span key={path.map((node) => node.uuid).join()} className="flex flex-wrap items-center gap-x-1">
              {path.map((node, index) => (
                <span key={node.uuid}>
                  {index > 0 && <span aria-hidden="true">› </span>}
                  <button
                    type="button"
                    onClick={() => props.onSelectGenreNode?.(node, path.slice(0, index + 1))}
                    className="hover:underline"
                  >
                    {node.name}
                  </button>
                </span>
              ))}
            </span>
          ))}
        </span>
      ) : (
        song.genre.name
      ),
    });
  } else {
    fields.push({ label: "Genre", value: <span className="text-[var(--color-text-muted)]">No genre</span> });
  }
  if (song.firstReleaseYear) fields.push({ label: "First released", value: song.firstReleaseYear });
  const viewCount = song.youtubeVideo?.viewCount;
  if (viewCount !== null && viewCount !== undefined)
    fields.push({ label: "YouTube views", value: numberFormat.format(viewCount) });
  fields.push({ label: "Plays", value: numberFormat.format(song.playCount) });
  const links: ReactNode[] = [];
  if (musicBrainzUrl)
    links.push(
      <a key="mb" href={musicBrainzUrl} target="_blank" rel="noopener noreferrer" className={externalLink}>
        MusicBrainz
      </a>,
    );
  if (song.youtubeVideo)
    links.push(
      <a
        key="yt"
        href={`https://www.youtube.com/watch?v=${encodeURIComponent(song.youtubeVideo.id)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={externalLink}
      >
        YouTube
      </a>,
    );
  if (links.length > 0)
    fields.push({
      label: "Links",
      value: <span className="flex gap-3">{links}</span>,
    });

  return (
    <>
      <PanelBleed>
      <ActionBand>
        <ActionButton
          icon={isPlaying ? <Pause aria-hidden="true" className="w-5 h-5" /> : <Play aria-hidden="true" className="w-5 h-5" />}
          label={isPlaying ? "Pause" : "Play"}
          disabled={!!unplayableReason}
          title={unplayableReason ?? undefined}
          onClick={() => (isCurrent ? handlePlayPauseAction() : playNewTrackListFromTrackUuid(song, scope))}
        />
        {shareUrl && <ShareActionButton target={shareTarget} url={shareUrl} />}
      </ActionBand>
      </PanelBleed>
      {song.artists && song.artists.length > 0 && (
        <p className="text-[var(--color-text-muted)]">
          <ArtistNames artists={song.artists} renderArtistLink={renderArtistLink} />
        </p>
      )}
      <FieldList items={fields} />
      {song.essentialGenres && song.essentialGenres.length > 0 && (
        <PanelSection title="Essential in">
          <ul>
            {song.essentialGenres.map((genre) => (
              <li key={genre.uuid} className="py-0.5">
                {genre.name}
              </li>
            ))}
          </ul>
        </PanelSection>
      )}
      <SongHistory uuid={song.uuid} getBackendBaseUrl={getBackendBaseUrl} />
    </>
  );
}
