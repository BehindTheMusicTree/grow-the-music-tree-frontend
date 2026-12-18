---
paths:
  - "src/**/*.ts"
  - "src/**/*.tsx"
---

# API responses

A direct `fetch` to an upstream API must parse its JSON with a zod schema (`src/schemas/api/`); grow-core hooks already do this. Reuse an grow-core schema when the caller is a client component — server code can't import grow-core's barrels, which create React contexts at import.
