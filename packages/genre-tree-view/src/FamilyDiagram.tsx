import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Keep the selection near the heading even for genres with hundreds of children.
const MAX_CENTER_OFFSET = 120;

function measureFamily(tree: HTMLElement) {
  const origin = tree.getBoundingClientRect();
  const column = (name: string) => {
    const element = tree.querySelector<HTMLElement>(`.gtv-info-panel-mini-tree-${name}`);
    if (!element) return [];
    const top = element.getBoundingClientRect().top;
    return Array.from(element.querySelectorAll(".gtv-info-panel-mini-dot, .gtv-info-panel-mini-icon"), (dot) => {
      const box = dot.getBoundingClientRect();
      return { left: box.left - origin.left, right: box.right - origin.left, y: box.top + box.height / 2 - top };
    });
  };
  const parents = column("parent");
  const children = column("children");
  const [node] = column("node");
  const midpoint = (dots: typeof parents) => {
    if (!dots.length) return 0;
    const middle = Math.floor(dots.length / 2);
    const axis = (dots[middle].y + dots[Math.floor((dots.length - 1) / 2)].y) / 2;
    return axis - dots[0].y;
  };
  const parentMid = midpoint(parents);
  const childMid = midpoint(children);
  const center = Math.min(MAX_CENTER_OFFSET, Math.max(parentMid, childMid));
  const parentOffset = Math.max(0, center - parentMid);
  const childOffset = Math.max(0, center - childMid);
  const currentY = center + node.y;
  const branch = (x: number, y: number, end: number, gutter: number) => {
    // Bend in the gutter, not across the labels below the dots.
    const bend = Math.sign(currentY - y) * Math.min(40, Math.abs(currentY - y) / 2);
    return `M${x},${y} C${gutter},${y} ${gutter},${y + bend / 2} ${gutter},${y + bend} V${currentY - bend} C${gutter},${currentY - bend / 2} ${gutter},${currentY} ${end},${currentY}`;
  };
  const bounds = tree.querySelector(".gtv-info-panel-mini-tree-node")!.getBoundingClientRect();
  const paths = [
    ...parents.map((dot) => branch(dot.right, parentOffset + dot.y, node.left, bounds.left - origin.left)),
    ...children.map((dot) => branch(dot.left, childOffset + dot.y, node.right, bounds.right - origin.left)),
  ];
  return { center, parentOffset, childOffset, paths };
}

export function FamilyDiagram({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  useLayoutEffect(() => {
    const tree = ref.current!;
    const measure = () => {
      const { center, parentOffset, childOffset, paths } = measureFamily(tree);
      tree.style.setProperty("--gtv-node-offset", `${center}px`);
      tree.style.setProperty("--gtv-parent-offset", `${parentOffset}px`);
      tree.style.setProperty("--gtv-child-offset", `${childOffset}px`);
      setPaths(paths);
    };
    measure();
    let frame = 0;
    // The offsets resize the observed tree: applying them inside the callback raises a ResizeObserver loop error.
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(tree);
    tree.querySelectorAll("li, .gtv-info-panel-mini-tree-node").forEach((item) => observer.observe(item));
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [children]);
  return (
    <div ref={ref} className="gtv-info-panel-mini-tree">
      <svg className="gtv-family-links" aria-hidden="true">
        {paths.map((path, index) => <path key={index} d={path} />)}
      </svg>
      {children}
    </div>
  );
}
