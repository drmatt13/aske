# ASKĒ v2

A portable knowledge graph for local use. Requires Node 26. Install pinned dependencies with `npm ci --ignore-scripts`.

## Build and check

Use `npm run build` then `npm run aske -- --help`. The command reads `knowledge-graphs/` by default. Pass `--graphs DIR` for another workspace. Run `npm run check` for strict compilation, unit and integration tests and a local package dry run. PDF intake needs macOS PDFKit and Swift. Reopening captured text is portable.

## Author a manifest

A preset is one inert JSON object. Supply it with `graph create my-graph --manifest PATH`. The graph name comes from the command. The four levels are in top-to-bottom order. List every type once in a level, entities or execution and once as a key in records. Provide a pair of human-readable labels for each link. Set channel to validity, support, contest or none. Set reliance to the affected endpoint from, to, both or none. Navigation uses none for both settings.

```json
{
  "levels": [
    {"label":"Direction","types":["Purpose"]},
    {"label":"Analysis","types":["Inference"]},
    {"label":"Grounding","types":["Reading"]},
    {"label":"Sources","types":["Entry"]}
  ],
  "entities":["Instrument"],
  "execution":["Check"],
  "records":{
    "Purpose":{}, "Inference":{}, "Reading":{"fields":{"value":"number"}},
    "Entry":{}, "Instrument":{}, "Check":{}
  },
  "links":{
    "USES":{"channel":"validity","reliance":"from","labels":["Uses","Used by"]},
    "NAMES":{"channel":"none","reliance":"none","labels":["Names","Named by"],"to":["Instrument"]}
  }
}
```

A record declares id (lowercase slug, optional for automatic naming), type and title. Summary, text, fields, sources and basis are optional except that a bottom-level record needs a locator. Field types are string, number, boolean, date, json, {"enum":["a","b"]}, {"ref":"Instrument"} or {"list":"string"}. Put mandatory field names in required. Link rules can restrict from and to to arrays of allowed types. Entities require explicit endpoint declarations and navigational links. For a person speaking, use a typed reference field. Record types and link names have no built-in behavior.

## How the files work

One local writer owns a graph. Copy a quiescent folder. The log uses one canonical JSONL block per commit with author, timestamp, header, previous-block and body hashes. Append and fsync precede projection. A reader ignores a torn tail and the next writer truncates it. Keep backups. This protects against interrupted appends and accidental corruption, not deliberate history replacement.

Use `Graph.open(dir, {asOf: n})` to read a historical commit. A write handle must be current. Supply a stable `{author, key}` as the second argument to `commit` for exactly-once retries. Use `replace` or `proposeReplacement` and `acceptReplacement` for atomic changes. Merge links are proposed for reassessment. Context has its own version and lives in context.md outside records. Raw sources are never executed. Line ranges are inclusive and their UTF-8 byte spans are half-open, including captured line endings. PDF page numbers start at one. Time spans use milliseconds and regions use a normalized x, y, width, height box. External bytes must be supplied again to verify them.

Changing a pinned input version makes its direct dependents stale. Recheck indirect effects with impact before withdrawal. Active records traverse active links by declared reliance, including same-level reliance. Downward traversal requires downReason. Work propagates at rank two. Proposed and provisional records, rejected records and retired or superseded history do not contribute. A flag asks for review. Nothing silently updates an assessment.
