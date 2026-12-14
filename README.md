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

Use the exact JSON keys and nesting above. Empty record schemas are valid. Choose a dependency's channel by meaning. Use validity if changing an input calls a conclusion into question. For A relying on B, a link written from A to B has reliance "from". The two labels read from the source and target respectively. Support and contest express evidence for and against. Use none for identity, navigation and other associations.

A record declares id (lowercase slug, optional for automatic naming), type and title. Summary, text, fields, sources and basis are optional except that a bottom-level record needs a locator. Field types are string, number, boolean, date, json, {"enum":["a","b"]}, {"ref":"Instrument"} or {"list":"string"}. Put mandatory field names in required. Link rules can restrict from and to to arrays of allowed types. Entities require explicit endpoint declarations and navigational links. For a person speaking, use a typed reference field. Record types and link names have no built-in behavior.

## Start a graph

The bundled presets are case, research, software, ml, biomedical, business and investigation. Run `example software` or replace software with another small example. Use `graph create` for an empty graph. From the checkout, define a short shell command and supply your own input file.

```sh
aske() { node dist/cli/index.js "$@"; }
aske graph create desk --preset research
aske ingest desk notes.txt --reliability B
aske record add desk '{"type":"Observation","id":"reading","title":"First reading"}'
aske record add desk '{"type":"Finding","id":"review","title":"Check the pattern","basis":[{"id":"reading","version":1}]}'
aske link add desk review DEPENDS_ON reading
aske impact desk reading
aske record set desk '{"id":"reading","title":"Corrected reading"}'
aske stale desk
```

For PDFs use `ingest desk paper.pdf`. For code use `ingest desk feature.py --format code --language python`. Supply the returned file ID to `locate desk ID --lines 2:4` or `locate desk ID --pages 1:2` and put that JSON in the record's sources array. Put the corresponding ID and version in basis for change tracking. For repository references supply the bytes at intake with `--format external --uri URI --commit SHA --path PATH`. Only the reference and hash are kept. Run `verify desk ID` to check original bytes, adding `--file PATH` for external files.

## How the files work

One local writer owns a graph. Copy a quiescent folder. The log uses one canonical JSONL block per commit with author, timestamp, header, previous-block and body hashes. Append and fsync precede projection. A reader ignores a torn tail and the next writer truncates it. Keep backups. This protects against interrupted appends and accidental corruption, not deliberate history replacement.

Use `Graph.open(dir, {asOf: n})` to read a historical commit. A write handle must be current. Supply a stable `{author, key}` as the second argument to `commit` for exactly-once retries. Use `replace` or `proposeReplacement` and `acceptReplacement` for atomic changes. Merge links are proposed for reassessment. Context has its own version and lives in context.md outside records. Raw sources are never executed. Line ranges are inclusive and their UTF-8 byte spans are half-open, including captured line endings. PDF page numbers start at one. Time spans use milliseconds and regions use a normalized x, y, width, height box. External bytes must be supplied again to verify them.

Changing a pinned input version makes its direct dependents stale. Recheck indirect effects with impact before withdrawal. Active records traverse active links by declared reliance, including same-level reliance. Downward traversal requires downReason. Work propagates at rank two. Proposed and provisional records, rejected records and retired or superseded history do not contribute. A flag asks for review. Nothing silently updates an assessment.

## Try a case

From this checkout, `node dist/cli/index.js example oj` and `node dist/cli/index.js example faxon` load the original sibling demo.zip. Elsewhere pass `--archive PATH` with that same archive. The importer verifies the archive digest before using the supplied Node data modules. It never opens a graph as a module. No original pages were supplied. The page text is explicitly synthetic, generated from document extracts. The agent thread and agent instructions stay outside the graph.

```sh
node dist/cli/index.js graph list
node dist/cli/index.js graph check oj-simpson
node dist/cli/index.js search oj-simpson Rockingham
node dist/cli/index.js impact oj-simpson docrec-glove-rockingham --event reject
node dist/cli/index.js context oj-simpson docrec-glove-rockingham --bytes 8192
```

The case preset requires a link explanation with `--note`. Original link IDs, authorship, phases and unresolved archive fields survive export. Source strength values are reconstructed from the two authored link dispositions. No strength drives a walk. Inferred attribution requires an assessor and basis. Declarative rules in a record type apply require, forbid or ordered checks to fields. A when clause matches literal strings or boolean presence. The special paths $context and $basis read the graph frame and the record inputs.

## Open the explorer

Run `npm run explore` from the checkout and open http://127.0.0.1:4590 in a browser. Use `node dist/cli/index.js explore --graphs DIR --port 4590` for a different workspace. This read-only server binds to loopback. It is intended for a trusted local machine. Use the host's access policy before sharing a workspace with other users.

The four horizontal levels, source files, left execution lane and right entities panel follow each graph's manifest. Type stacks show counts. Matching links between stacks share one labelled line with a multiplicity. Select a stack to browse it, then choose a record for exact connections, rendered Markdown and a rejection preview. The dot marks the affected end. Select All links for navigation and All statuses for proposals and history. Amber rings mark stale inputs. On small screens scroll the graph vertically to see the source files.

Press / or Command-K to search, ↑ and ↓ to move, Enter to open and Escape to close. Focus the graph and use the arrow keys to orbit, Shift plus arrows to pan, + or − to zoom and 0 to reset. List view offers a keyboard-accessible directory.

## DepthMax and search

Run `node dist/cli/index.js example depthmax`. Choose Project in the explorer. Inspect the failed run, the lagged feature and backtest in Source files and the amber Skill and Experiment. The revised feature supersedes its predecessor. Follow the volume v1 arrow to inspect a department copy whose private source has changed. The switches come from an ordered planes array of graph and label pairs and a shared workspace name in context. Promotions are drawn from actual cross-graph pins.

`promote FROM RECORD TO` deliberately copies a record and directly cited source bytes to another graph, pinning the original version. Authorize disclosure of the entire source first. Hosts must authorize peer reads, isolate workspaces and decide what to share. There is no authentication in this local tool. Neither revisions nor retractions propagate. A missing peer is unverifiable. Keep assessments, including confidence, under human control.

Search defaults to lexical BM25. To opt into local vectors with an already provisioned Ollama on 127.0.0.1 port 21478, run `reembed NAME --embedding ollama:qwen3-embedding:0.6b`, then `search NAME QUERY --vector`. Re-run `reembed NAME` after changes. Only missing vectors need inference. CLI vector queries report BM25 fallback on unavailable models or missing vectors. Fingerprint mismatch and corruption fail closed. No downloads occur. The SDK accepts EmbedPlugin and VectorPlugin implementations. Call `await rebuild(graph)` for an exact local cosine index over graph-owned vectors without inference. Give each active index its own store.
