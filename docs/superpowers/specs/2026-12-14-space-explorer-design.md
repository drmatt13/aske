# Space explorer (3D) for ASKĒ v2 — design

## Intent
A second v2 explorer that keeps every v2 behaviour (server API, staleness, reject-impact preview,
Markdown inspector, search, scope filter, All links, plane switcher) but looks and moves like the v1
explorer: a dark, starfield 3D scene of glowing record spheres in clusters. Clusters are the v2
manifest bands, not v1's planes. The existing flat explorer stays as is; the two run side by side.

## Goals
- Same `npm run explore` server serves the flat app at `/` and the 3D app at `/space/`, each linking to the other.
- Seven clusters per graph, named from the manifest: the four levels, Source files, Execution plane, Entities.
  Empty clusters are omitted.
- Cluster arrangement mirrors the flat poster: levels top→bottom, Source files below Sources,
  Execution plane left, Entities right, with mild depth offsets so orbiting reveals volume.
- v1 chrome: graph title dropdown, stats line, Layers legend (filter by cluster, Stale only, link key),
  Display popover (labels, links, particles, motion, record size), bottom toolbar (zoom, reset, orbit,
  pause), axis gizmo, right-hand glass inspector, help dialog, Records list view.
- Links are first-class: hovering a link highlights it and its two endpoints and shows its label;
  clicking a link opens a link inspector (type, the two human labels, channel, reliance/affected end,
  status, version, note, downReason, both endpoints as clickable rows).
- Reject-impact preview lights flagged records and causal links across the whole map.

## Non-goals
- No change to the engine, server API payloads or the flat explorer's behaviour.
- No new runtime dependencies. No WebGL renderer; v1's Three.js projection onto a 2D canvas.

## Anti-goals
- Any recomputation of staleness or impact in the browser.
- Executing or trusting graph data beyond rendering text.

## Approaches
1. **Separate app under `src/space/`, reusing `src/explorer/model.ts`, served at `/space/` (chosen).**
   Clean separation, the flat app is untouched, shared data logic stays single-sourced.
2. A third "3D" tab inside the flat app. Rejected: light/dark chrome clash and it entangles the two UIs.
3. Real WebGL meshes. Rejected: v1's canvas projection already produces the target look and is tested.

## Decided
- Path `/space/`, build output `dist/space-app`, `npm run build` builds both apps.
- Data from the existing `/graphs` API; `indexGraph`, `search`, `request`, `relationshipLabel`,
  `loadEdges`, `displayType` imported from `src/explorer/model.ts`.
- Link picking: nearest projected quadratic curve within a few pixels, nodes win ties.

## Left to the builder (my calls)
- Cluster colours from v1's palette in band order; the lead (highest-degree) record of each cluster is
  the large bright sphere; each cluster gets a floating "LEVEL n · Label · count" caption.
- Parallel links between the same pair are drawn as separate arcs with alternating bends.
- Server: add a second asset root for the `space` prefix; `/space` redirects to `/space/`.
