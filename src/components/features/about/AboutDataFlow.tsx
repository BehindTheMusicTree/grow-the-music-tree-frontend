import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown } from "lucide-react";

const CURATION_LOOP_LABEL =
  "Curation loop: sources feed a pipeline, which compares them with the canonical registries and lists the differences. Curators accept or reject each difference, and accepted ones update the registries.";

const PUBLICATION_LABEL =
  "Publication: the genre registry and the region registry pass shared checks, then build the genre tree and the map. MusicBrainz songs are attached to genres, and regional overviews are derived from the region graph and the places of genres.";

const STEPS = [
  {
    title: "Sources",
    description:
      "Wikidata for genres, MusicBrainz for songs and geographic datasets for regions. They suggest changes; they do not decide how genres or regions are organized.",
  },
  {
    title: "Pipeline",
    description:
      "It compares the sources with the registries and reports the differences. It never changes a registry on its own.",
  },
  {
    title: "Curators",
    description: "People accept or reject each difference.",
  },
  {
    title: "Canonical registries",
    description:
      "One for genres, with their classification, expressions, derivations, influences and places, and one for regions. Shared checks cover both, for example against cycles and broken parent links.",
  },
  {
    title: "Publication",
    description:
      "The map and the genre tree are built from the registries, and regional overviews are derived from the region graph and the places of genres. Songs are still imported from MusicBrainz and attached to the genres of the registry.",
  },
];

function Node({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex flex-col items-center justify-center w-full px-3 py-2 text-center bg-gray-50 border border-gray-200 rounded-lg">
      <span className="text-body font-medium text-gray-900">{title}</span>
      {detail && <span className="text-caption text-gray-600">{detail}</span>}
    </div>
  );
}

function Down() {
  return <ArrowDown className="w-4 h-4 shrink-0 self-center justify-self-center text-gray-400" />;
}

function CurationLoopDiagram() {
  return (
    <div className="flex flex-col gap-2 w-full max-w-sm mx-auto">
      <div role="img" aria-label={CURATION_LOOP_LABEL} className="flex flex-col gap-2">
        <div className="flex flex-col gap-2 pr-8">
          <Node title="Sources" detail="suggest" />
          <Down />
        </div>
        <div className="flex">
          <div className="flex flex-col gap-2 flex-1">
            <Node title="Pipeline" detail="compares" />
            <Down />
            <Node title="Differences" />
            <Down />
            <Node title="Curators" detail="accept or reject" />
            <Down />
            <Node title="Canonical registries" />
          </div>
          {/* The return path from the registries to the pipeline. */}
          <div className="relative w-8 my-6 border-y border-r border-gray-400 rounded-r-lg">
            <ArrowLeft className="absolute -top-2 -left-1 w-4 h-4 text-gray-400" />
          </div>
        </div>
      </div>
      <p className="text-caption text-center text-gray-600">The next comparison starts from the registries.</p>
    </div>
  );
}

function PublicationDiagram() {
  return (
    <div role="img" aria-label={PUBLICATION_LABEL} className="flex flex-col gap-2 w-full max-w-sm mx-auto">
      <div className="grid grid-cols-2 gap-2">
        <Node title="Genre registry" />
        <Node title="Region registry" />
        <Down />
        <Down />
      </div>
      <Node title="Shared checks" detail="cycles, parents" />
      <div className="grid grid-cols-2 gap-2">
        <Down />
        <Down />
        <Node title="Genre tree" />
        <Node title="Map" />
        <ArrowUp className="w-4 h-4 shrink-0 justify-self-center text-gray-400" />
        <span />
        <Node title="Songs" detail="from MusicBrainz" />
        <span />
      </div>
      <Node title="Regional overviews" detail="derived from the region graph and the places of genres" />
    </div>
  );
}

export default function AboutDataFlow() {
  return (
    <details className="group">
      <summary className="flex items-center justify-between gap-3 list-none cursor-pointer [&::-webkit-details-marker]:hidden">
        <h2 className="text-heading text-gray-900">Where our data is heading</h2>
        <ChevronDown aria-hidden="true" className="w-5 h-5 shrink-0 text-gray-400 group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-6 pt-3">
        <p className="text-body leading-relaxed text-gray-600">
          This is the target we are working towards, not how all of the data is built today.
        </p>
        <CurationLoopDiagram />
        <PublicationDiagram />
        <ol className="pl-5 space-y-1.5 text-body leading-relaxed text-gray-600 list-decimal">
          {STEPS.map(({ title, description }) => (
            <li key={title}>
              <span className="font-medium text-gray-900">{title}.</span> {description}
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
