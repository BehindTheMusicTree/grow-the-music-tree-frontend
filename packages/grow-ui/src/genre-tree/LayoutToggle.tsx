"use client";

import { Network, Share2 } from "lucide-react";
import { SegmentedControl } from "@behindthemusictree/ui";

/** "duplicates" draws a genre once under each of its parents; "merged" draws it once, linked to all of them. */
export type GenreTreeLayout = "duplicates" | "merged";

export function LayoutToggle({ value, onChange }: { value: GenreTreeLayout; onChange: (value: GenreTreeLayout) => void }) {
  return (
    <SegmentedControl
      variant="floating"
      aria-label="Tree layout"
      value={value}
      onChange={onChange}
      options={[
        { value: "duplicates", label: <Network size={18} aria-hidden />, "aria-label": "Repeated layout", title: "Draw a genre under each of its parents" },
        { value: "merged", label: <Share2 size={18} aria-hidden />, "aria-label": "Merged layout", title: "Draw each genre once, linked to all its parents" },
      ]}
    />
  );
}
