"use client";

import { MdMusicNote, MdVisibility } from "react-icons/md";
import { RingLoader, SegmentedControl } from "@behindthemusictree/ui";

import type { GenreTreeSizeMetric } from "./playlist-tree/size-metric";

export function SizeMetricToggle({
  value,
  onChange,
  pending = false,
}: {
  value: GenreTreeSizeMetric;
  onChange: (value: GenreTreeSizeMetric) => void;
  pending?: boolean;
}) {
  const icon = (metric: GenreTreeSizeMetric, Icon: typeof MdMusicNote) =>
    pending && value === metric ? <RingLoader size={18} /> : <Icon size={18} aria-hidden />;

  // The status sits outside the options so it does not change their accessible names.
  return (
    <>
      <SegmentedControl
        variant="floating"
        aria-label="Size nodes by"
        value={value}
        onChange={onChange}
        options={[
          { value: "songs", label: icon("songs", MdMusicNote), "aria-label": "Size by songs", title: "Node size by song count" },
          { value: "views", label: icon("views", MdVisibility), "aria-label": "Size by views", title: "Node size by song views" },
        ]}
      />
      {pending && (
        <span role="status" className="sr-only">
          Updating node sizes…
        </span>
      )}
    </>
  );
}
