import { FaMusic } from "react-icons/fa";

/** Stands in the play control of a track row that shows no playback state. */
export default function TrackPlaceholderIcon() {
  return <FaMusic className="track-placeholder-icon text-[var(--color-text-muted)]" aria-hidden="true" />;
}
