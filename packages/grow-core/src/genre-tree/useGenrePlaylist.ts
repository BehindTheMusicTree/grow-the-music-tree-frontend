"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ReferenceGenrePlaylistSchema } from "./schemas/reference-genre";
import { useFetchWrapper } from "../transport/useFetchWrapper";
import { useQueryWithParse } from "../transport/lib/use-query-with-parse";
import { genrePlaylistEndpoints, genrePlaylistQueryKeys } from "./api/genre-playlists";
import { libraryQueryKeys } from "./api/library";
import { assertReferenceScope, type GenreScope } from "./lib/reference-scope";

export const useListFullGenrePlaylists = (scope: GenreScope, getBackendBaseUrl: () => string) => {
  assertReferenceScope(scope);
  const queryClient = useQueryClient();
  const { fetch } = useFetchWrapper(getBackendBaseUrl);
  const queryKey = [...genrePlaylistQueryKeys.reference.full(getBackendBaseUrl()), "genreMusicV1"];

  const query = useQueryWithParse({
    queryKey,
    queryFn: () => fetch(genrePlaylistEndpoints.reference.tree(), true, false, {}, { treeName: "global" }),
    schema: ReferenceGenrePlaylistSchema,
    context: "useListFullGenrePlaylists",
  });

  const invalidateFullGenrePlaylists = () => {
    queryClient.invalidateQueries({ queryKey });
  };

  return {
    ...query,
    invalidateFullGenrePlaylists,
  };
};

export const useInvalidateAllGenrePlaylistQueries = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: genrePlaylistQueryKeys.reference.all }),
      queryClient.invalidateQueries({ queryKey: libraryQueryKeys.reference.songs.all }),
    ]);
};
