"use client";

import {
  GenreTreeMergedRadial,
  type GenreTreeMergedRadialProps,
} from "@behindthemusictree/genre-tree-view";

import { TreeMarkIcon } from "../TreeMarkIcon";
import type { GenreFocusProps } from "./TreeWheelRadialPopCore";

export type GenrePlaylistTreeMergedRadialProps = Omit<
  GenreTreeMergedRadialProps,
  "focusNodeId" | "onFocusChange" | "breadcrumbHomeIcon"
> &
  GenreFocusProps;

/** The merged layout: every genre once, with no play or edit affordances on the nodes. */
export default function GenrePlaylistTreeMergedRadial({
  focusNodeId,
  onFocusNodeChange,
  ...props
}: GenrePlaylistTreeMergedRadialProps) {
  return (
    <GenreTreeMergedRadial
      {...props}
      breadcrumbHomeIcon={<TreeMarkIcon className="h-3.5 w-3.5" />}
      {...(onFocusNodeChange
        ? { focusNodeId: focusNodeId!, onFocusChange: onFocusNodeChange }
        : { focusNodeId: undefined, onFocusChange: undefined })}
    />
  );
}
