import { ActionCircleButton, IconButton } from "@behindthemusictree/ui";
import { Maximize2, Minimize2 } from "lucide-react";

type PanelExpandButtonProps = {
  expanded: boolean;
  onToggle: () => void;
  /** In a header action group, the control is a circle of the group. */
  grouped: boolean;
  /** Takes the header's accent color, as the header's Close does. */
  inheritColor: boolean;
};

export function PanelExpandButton({ expanded, onToggle, grouped, inheritColor }: PanelExpandButtonProps) {
  const label = expanded ? "Shrink panel" : "Extend panel";
  if (grouped) {
    return (
      <ActionCircleButton
        aria-label={label}
        onClick={onToggle}
        icon={expanded ? <Minimize2 aria-hidden="true" className="h-5 w-5" /> : <Maximize2 aria-hidden="true" className="h-5 w-5" />}
      />
    );
  }
  return (
    <IconButton aria-label={label} style={inheritColor ? { color: "inherit" } : undefined} onClick={onToggle}>
      {expanded ? <Minimize2 aria-hidden="true" className="h-4 w-4" /> : <Maximize2 aria-hidden="true" className="h-4 w-4" />}
    </IconButton>
  );
}
