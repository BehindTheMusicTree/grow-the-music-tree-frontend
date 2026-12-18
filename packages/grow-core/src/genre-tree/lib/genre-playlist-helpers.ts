import { CriteriaPlaylistSimple } from "../schemas/criteria-playlist/simple";

/** Whether `nodes` contains a root node (`parentId === null`) named exactly "Mainstream Pop" —
 * the precondition `GenreTreeWheelRadialPopCore` requires before rendering. */
export const hasMainstreamPopRoot = (nodes: { parentId: string | null; name: string }[]): boolean =>
  nodes.some((node) => node.parentId === null && node.name === "Mainstream Pop");
