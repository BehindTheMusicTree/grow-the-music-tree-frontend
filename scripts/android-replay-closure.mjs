// The packages a playground build reaches, read from the parsed pnpm-lock.yaml. Throws on anything unexpected; the caller then requires a replay.
const PLAYGROUND = "apps/genre-tree-view-playground";
const LIBRARY = "packages/genre-tree-view";
// `dependencies` of both importers are always followed. The library's peers are only listed as its devDependencies, and that copy is what its source imports.
export const BUILD_DEV_ROOTS = { [PLAYGROUND]: ["vite", "@vitejs/plugin-react"], [LIBRARY]: ["@behindthemusictree/ui", "react", "react-dom"] };

export function replayClosure(lock) {
  if (lock?.lockfileVersion !== "9.0") throw new Error(`unsupported lockfileVersion ${lock?.lockfileVersion}`);
  const stack = [];
  for (const [path, dev] of Object.entries(BUILD_DEV_ROOTS)) {
    const importer = lock.importers?.[path];
    if (!importer) throw new Error(`no importer ${path}`);
    const roots = { ...importer.dependencies };
    for (const name of dev) roots[name] = importer.devDependencies?.[name] ?? importer.dependencies?.[name];
    for (const [name, entry] of Object.entries(roots)) {
      if (!entry?.version) throw new Error(`${path} does not resolve ${name}`);
      if (entry.version.startsWith("link:")) {
        if (path !== PLAYGROUND || entry.version !== `link:../../${LIBRARY}`) throw new Error(`unexpected link ${entry.version}`);
      } else stack.push([name, entry.version]);
    }
  }
  const seen = new Map();
  while (stack.length) {
    const [name, version] = stack.pop();
    const key = lock.snapshots?.[`${name}@${version}`] !== undefined ? `${name}@${version}` : version; // npm alias: version is the full key
    if (seen.has(key)) continue;
    const snapshot = lock.snapshots?.[key];
    const resolution = lock.packages?.[key.replace(/\(.*$/, "")]?.resolution;
    if (snapshot === undefined || !resolution) throw new Error(`unresolved ${key}`);
    seen.set(key, JSON.stringify(resolution));
    stack.push(...Object.entries({ ...snapshot.dependencies, ...snapshot.optionalDependencies }));
  }
  return JSON.stringify({ settings: lock.settings, packages: [...seen].sort(([a], [b]) => (a < b ? -1 : 1)) });
}
