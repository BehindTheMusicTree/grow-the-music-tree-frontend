"use client";

import { useState } from "react";
import { YOUTUBE_UNPLAYABLE_REASON_LABELS } from "@behindthemusictree/grow-core/genre-tree";
import { BasePopup } from "@behindthemusictree/grow-ui/popup";
import { INLINE_ERROR_META, usePlaybackQuery } from "@behindthemusictree/grow-core/transport";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
import { Button, Input, RingLoader, Select } from "@behindthemusictree/ui";
import { useUpdateSongVideo } from "@hooks/curation/useUpdateSongVideo";
import { BANNER_HEIGHT } from "@lib/constants/layout";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { SongVideoDetailSchema } from "@schemas/api/curation";
import { extractYoutubeId } from "@utils/youtubeId";

interface Props {
  song: { uuid: string; title: string };
  onClose: () => void;
}

export default function SongVideoDialog({ song, onClose }: Props) {
  const { data, isLoading, isError, refetch } = usePlaybackQuery({
    queryKey: ["referenceSongs", "detail", song.uuid],
    getBackendBaseUrl: getGrowBackendBaseUrl,
    queryFn: (fetch) => fetch(`library/songs/${song.uuid}/`, true, false),
    schema: SongVideoDetailSchema,
    context: "SongVideoDialog",
    meta: INLINE_ERROR_META,
  });
  const { mutate, isPending } = useUpdateSongVideo();

  return (
    <BasePopup title={`Video for ${song.title}`} topOffset={BANNER_HEIGHT} isDismissable onClose={onClose}>
      {isError ? (
        <InlineError message="Could not load this song's video." onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <RingLoader />
      ) : (
        <VideoForm
          key={data.uuid}
          songUuid={song.uuid}
          current={{
            youtubeVideoId: data.youtubeVideoId ?? null,
            youtubeUnplayableReason: data.youtubeUnplayableReason ?? null,
          }}
          isPending={isPending}
          onSave={(video, previous) => {
            mutate({ uuid: song.uuid, video, previous }, { onSuccess: onClose });
          }}
          onCancel={onClose}
        />
      )}
    </BasePopup>
  );
}

interface VideoFormProps {
  songUuid: string;
  current: { youtubeVideoId: string | null; youtubeUnplayableReason: string | null };
  isPending: boolean;
  onSave: (
    video: { youtubeVideoId: string | null; youtubeUnplayableReason: string | null },
    previous: VideoFormProps["current"],
  ) => void;
  onCancel: () => void;
}

export function VideoForm({ current, isPending, onSave, onCancel }: VideoFormProps) {
  const [text, setText] = useState(current.youtubeVideoId ?? "");
  const [reason, setReason] = useState(current.youtubeUnplayableReason ?? "");
  const videoId = extractYoutubeId(text);
  const invalid = text.trim() !== "" && videoId === null;

  return (
    <form
      className="flex flex-col gap-3 min-w-[320px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid && !isPending)
          onSave({ youtubeVideoId: videoId, youtubeUnplayableReason: reason || null }, current);
      }}
    >
      <label className="flex flex-col gap-1 text-body font-medium">
        YouTube URL or ID
        <Input type="text" value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      {invalid && (
        <p role="alert" className="text-red-600">
          Not a YouTube link or video ID.
        </p>
      )}
      {videoId && (
        <iframe
          title="Video preview"
          src={`https://www.youtube-nocookie.com/embed/${videoId}`}
          className="w-full aspect-video"
          allow="encrypted-media"
        />
      )}
      <label className="flex flex-col gap-1 text-body font-medium">
        Unplayable reason
        <Select value={reason} onChange={(event) => setReason(event.target.value)}>
          <option value="">None</option>
          {Object.entries(YOUTUBE_UNPLAYABLE_REASON_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </label>
      <div className="flex justify-end gap-3">
        {current.youtubeVideoId && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => onSave({ youtubeVideoId: null, youtubeUnplayableReason: null }, current)}
            className="px-4 py-2 text-red-600 border rounded cursor-pointer hover:bg-gray-100 disabled:opacity-50"
          >
            Remove video
          </button>
        )}
        <button type="button" onClick={onCancel} className="px-4 py-2 border rounded cursor-pointer hover:bg-gray-100">
          Cancel
        </button>
        <Button
          type="submit"
          disabled={invalid}
          pending={isPending}
          className="px-4 py-2 text-white bg-blue-600 rounded cursor-pointer hover:bg-blue-700 disabled:opacity-50"
        >
          Save
        </Button>
      </div>
    </form>
  );
}
