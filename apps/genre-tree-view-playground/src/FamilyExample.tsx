import { useState } from "react";
import { GenreNodeFamily, type GenreNodeIconRenderer, type InfoPanelChild } from "@behindthemusictree/genre-tree-view";
import { PublicIcon } from "./icons";

const ROOT_FILL = "#c2410c";
const TINT = "#f7f3ea";
const TEXT = "#1f2937";

const HIP_HOP_CHILDREN = [
  "African hip-hop", "Afroswing", "American hip-hop", "Alternative hip-hop", "Abstract hip-hop", "Boom bap",
  "Bounce", "British hip-hop", "Chicano rap", "Christian hip-hop", "Cloud rap", "Comedy hip-hop",
  "Conscious hip-hop", "Crunk", "Drill", "Emo rap", "Experimental hip-hop", "French hip-hop",
  "G-funk", "Gangsta rap", "Hardcore hip-hop", "Hip house", "Horrorcore", "Hyphy", "Instrumental hip-hop",
  "Jazz rap", "Latin hip-hop", "Lo-fi hip-hop", "Mafioso rap", "Memphis rap", "Miami bass",
  "Nerdcore", "Old-school hip-hop", "Political hip-hop", "Pop rap", "Rap rock", "Snap music",
  "Southern hip-hop", "Trap music", "Turntablism", "Underground hip-hop", "West Coast hip-hop",
  "East Coast hip-hop", "Wonky", "Phonk", "Plugg", "Regional hip-hop scenes of the Americas",
];

const LONG_NAMES = [
  "Progressive electronic dance music", "Neue Deutsche Härte", "Música popular brasileira",
  "Supercalifragilisticexpialidocious-core", "Minimal", "Detroit techno",
];

const child = (name: string, i: number, parentId: string, isOverview = false): InfoPanelChild => ({
  node: { id: `${parentId}-${i}`, parentId, name, itemCount: 1000 - i, isOverview },
  fill: TINT,
  textColor: TEXT,
});

const relative = (id: string, name: string): InfoPanelChild => ({
  node: { id, parentId: null, name, itemCount: 1 },
  fill: TINT,
  textColor: TEXT,
});

type Case = { title: string; name: string; parent: InfoPanelChild | null; children: InfoPanelChild[] };

const cases: Case[] = [
  {
    title: "Parent + 47 children",
    name: "Hip-hop",
    parent: relative("music", "Music"),
    children: HIP_HOP_CHILDREN.map((name, i) => child(name, i, "hip-hop")),
  },
  {
    title: "Root (no parent) + 12 children",
    name: "Electronic music",
    parent: null,
    children: [...HIP_HOP_CHILDREN.slice(0, 11), "Progressive electronic dance music"].map((name, i) => child(name, i, "electronic")),
  },
  {
    title: "Long names + overview children (globe icon)",
    name: "A genre with a fairly long name",
    parent: relative("long-parent", "Parent genre with a long name"),
    children: [
      ...LONG_NAMES.map((name, i) => child(name, i, "long")),
      child("Electronic music of Europe", 90, "long", true),
      child("Electronic music of the Americas", 91, "long", true),
    ],
  },
  {
    title: "Parent + 3 children",
    name: "Techno",
    parent: relative("electronic", "Electronic music"),
    children: ["Detroit techno", "Minimal techno", "Acid techno"].map((name, i) => child(name, i, "techno")),
  },
  {
    title: "Parent + 2 children",
    name: "House",
    parent: relative("electronic", "Electronic music"),
    children: ["Deep house", "Progressive house"].map((name, i) => child(name, i, "house")),
  },
  {
    title: "Parent + 1 child",
    name: "Trip hop",
    parent: relative("electronic", "Electronic music"),
    children: [child("Bristol sound", 0, "trip-hop")],
  },
  {
    title: "Leaf (parent, no children)",
    name: "Bristol sound",
    parent: relative("trip-hop", "Trip hop"),
    children: [],
  },
];

const WIDTHS = { grow: 408, narrow: 320, wide: 520 } as const;

const renderIcon: GenreNodeIconRenderer = (node) => (node.isOverview ? <PublicIcon size={32} /> : null);

function Panel({ example, width, onSelect }: { example: Case; width: number; onSelect: (id: string) => void }) {
  return (
    <section
      aria-label={example.title}
      style={{ width, padding: 16, boxSizing: "border-box", background: "#fff", border: "1px solid #e4e4e7", borderRadius: 8 }}
    >
      <h2 style={{ margin: "0 0 12px", fontSize: 12, color: "#71717a" }}>{example.title}</h2>
      <GenreNodeFamily
        node={{ id: `${example.name}-node`, parentId: example.parent?.node.id ?? null, name: example.name, itemCount: 1 }}
        fill={ROOT_FILL}
        textColor="#fff"
        parentNode={example.parent}
        childNodes={example.children}
        onSelectNode={onSelect}
        renderNodeIcon={renderIcon}
      />
    </section>
  );
}

export function FamilyExample() {
  const [width, setWidth] = useState<keyof typeof WIDTHS>("grow");
  const [picked, setPicked] = useState<string>();
  return (
    <main style={{ padding: 24, fontFamily: "Inter, system-ui, sans-serif", background: "#f4f4f5", minHeight: "100vh" }}>
      <header style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16, fontSize: 14 }}>
        <strong>Family section</strong>
        <label>
          Panel width{" "}
          <select value={width} onChange={(event) => setWidth(event.target.value as keyof typeof WIDTHS)}>
            {Object.entries(WIDTHS).map(([key, px]) => <option key={key} value={key}>{key} ({px}px)</option>)}
          </select>
        </label>
        <output>{picked && `Selected: ${picked}`}</output>
      </header>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        {cases.map((example) => (
          <Panel key={example.title} example={example} width={WIDTHS[width]} onSelect={setPicked} />
        ))}
      </div>
    </main>
  );
}
