# ASKĒ v2

Use Node 26 and strict ESM TypeScript under src/. Relative imports end in .js. Write a failing colocated test before changing behavior. Run npm run check before committing. Use temporary workspaces for tests. Never modify graph data as a build step.

Keep domain knowledge in inert JSON. The log owns history. Preserve exact basis versions, author decisions and original bytes. Models may suggest changes only. Never execute a source or load code selected by graph data. Read the README for the format and host responsibilities.

## Working from files

Use `node dist/cli/index.js` for `aske` from this checkout. Inspect graph.json before authoring. Create a new file at records/TYPE/id.md with a lowercase hyphenated identifier and a declared type. Use a fenced frontmatter block, one key and one JSON literal per line. This minimal new file works in records/Observation/reading.md under the research preset.

```md
---
title: "Morning observation"
fields: {"conditions":"Synthetic run"}
links: []
---
Brief description.
```

On existing files, edit the JSON frontmatter or the text between the body and generated comments. Keep the original version, identity and audit stamps. Choose one place to edit the body. The visible heading, summary copy, evidence, stale markers and backlink list are generated. Outgoing links in frontmatter accept objects like `{"type":"DEPENDS_ON","to":"reading"}` on the dependent record. Keep existing link IDs and versions. Removing an outgoing link from the array records its retirement. File deletion just regenerates the record. Retire explicitly with a reason.

Run `aske commit NAME --author AUTHOR` to validate the full set and append one block. Invalid edits stay on disk for correction. A stale version needs a manual rebase. Commit before switching writers or copying a workspace. New dependencies need explicit versioned basis entries to participate in the stale list. A link by itself controls impact.

## Using evidence

After reembed, `aske evidence NAME QUERY --file HASH --bytes 8192` preserves lexical seeds and their immediate neighbors, then spends remaining space on semantic passages. The file filter is optional. A lexical match in an explicitly selected file permits additional positive, above-file-mean candidates. Otherwise the cosine floor is 0.55. Passage IDs are source hashes. Page numbers start at one. Start and end are half-open byte offsets on that page. The SDK equivalent is `(await rebuild(graph)).evidence(query, vector, {file, bytes})`. Check the cited passages before drawing conclusions. This mode needs a current vector index.
