"use client";

import {
  GenreTreeMergedRadial as MergedRadial,
  type GenreTreeMergedRadialProps as MergedRadialProps,
} from "@behindthemusictree/genre-tree-view";

import { TreeMarkIcon } from "../TreeMarkIcon";
import type { GenreFocusProps } from "./TreeWheelRadialPopCore";

export type GenreTreeMergedRadialProps = Omit<
  MergedRadialProps,
  "focusNodeId" | "onFocusChange" | "breadcrumbHomeIcon"
> &
  GenreFocusProps;

/** The merged layout: every genre once, with no play or edit affordances on the nodes. */
export default function GenreTreeMergedRadial({
  focusNodeId,
  onFocusNodeChange,
  ...props
}: GenreTreeMergedRadialProps) {
  return (
    <MergedRadial
      {...props}
      breadcrumbHomeIcon={<TreeMarkIcon className="h-3.5 w-3.5" />}
      {...(onFocusNodeChange
        ? { focusNodeId: focusNodeId!, onFocusChange: onFocusNodeChange }
        : { focusNodeId: undefined, onFocusChange: undefined })}
    />
  );
}
