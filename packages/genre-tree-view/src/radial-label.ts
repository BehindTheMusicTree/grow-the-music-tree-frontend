import { TEXT_COLOR } from "./constants";
import { svgLabelHalo } from "./label-halo-style";

/** What a radial label shows. Its owner (a node or root group) keeps the spec until the overlay
 * mounts the text, so hidden labels cost no DOM. */
export interface RadialLabelSpec {
  text: string;
  pointerEvents?: "all";
}

const specs = new WeakMap<Element, RadialLabelSpec>();

export function recordRadialLabel(owner: Element, spec: RadialLabelSpec): void {
  specs.set(owner, spec);
}

export function radialLabelSpec(owner: Element): RadialLabelSpec {
  const spec = specs.get(owner);
  if (!spec) throw new Error("Radial label owner was rendered without a deferred label spec");
  return spec;
}

/** Creates an unpositioned label; the overlay sets its position, anchor and size. */
export function createRadialLabel(spec: RadialLabelSpec): SVGTextElement {
  const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
  text.setAttribute("class", "gtv-node-label");
  text.setAttribute("data-gtv-radial-label", "");
  text.setAttribute("dominant-baseline", "middle");
  text.setAttribute("fill", TEXT_COLOR);
  text.setAttribute("stroke", svgLabelHalo(TEXT_COLOR).stroke);
  text.style.strokeWidth = svgLabelHalo(TEXT_COLOR).strokeWidth;
  if (spec.pointerEvents) text.setAttribute("pointer-events", spec.pointerEvents);
  text.textContent = spec.text;
  return text as SVGTextElement;
}
