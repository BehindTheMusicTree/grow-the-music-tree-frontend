import { CriteriaPlaylistSimple } from "../schemas/criteria-playlist/simple";

/** Whether `nodes` contains a root node (`parentId === null`) named exactly "Mainstream Pop" —
 * the precondition `GenreTreeWheelRadialPopCore` requires before rendering. */
export const hasMainstreamPopRoot = (rootNodes: readonly { name: string }[]): boolean =>
  rootNodes.some((node) => node.name === "Mainstream Pop");
