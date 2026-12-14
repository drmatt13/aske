# ASKĒ v2 · What held up

**Better PDF evidence. No staleness win over recursive JSON.** M0 (`8f97bc7`) froze 29 inputs before engine work. Tested `92ebd09` once on each sealed split. Numbers are development → confirmation. Fresh reconstructions share templates, so v1 figures are context. Intervals use 5,000 paired cluster resamples. The [cost ledger](../.v2-goal/results/measurements.md) includes all arms, rejected iterations, timings and denominators.

The local run used 131 generations, 11,449 output tokens and 5,612 embedding inputs. Gates passed for 49 unit, 54 integration and seven science harness tests, plus the package dry run.

## B6 · Zero deep skips, excessive reruns

Each split has 1,080 decisions in 12 worlds. Three items, 1,024 bytes, no reader. Vector arms share 2,148 embeddings per split. Waste counts reruns of valid work. The last column totals returned kilobytes, rounded.

| Method | Correct | Wrong skips at depth 2–3 | Waste | kB |
|---|---:|---:|---:|---:|
| No memory | 180→180 | 0→0 | 0→0 | 2→2 |
| Markdown BM25 | 880→850 | 134→161 | 0→0 | 354→353 |
| Filtered cosine | 880→850 | 134→161 | 0→0 | 295→295 |
| Keyed JSON | 918→893 | 134→161 | 28→26 | 99→99 |
| Cosine + direct flags | 918→893 | 134→161 | 28→26 | 295→295 |
| Recursive JSON | 1,002→1,013 | 0→0 | 78→67 | 99→99 |
| ASKĒ | 1,002→1,013 | 0→0 | 78→67 | 295→294 |

ASKĒ caught all 134→161 deep invalidations. Valid reruns were 78/700 → 67/670, **11.14 → 10.00 points** above minimum waste, outside the two-point bar. No memory proceeds on every valid proposal. Against direct flags the gaps were 7.14 → 6.12 points [4.64, 7.81], versus v1’s 5.4. Recursive JSON matched every action with cheaper updates (3.6→3.2 ms versus 330→354 ms for durable writes and rendering).

All 36 focal reissues triggered reruns in each split. No missed leakage, regime or meaning changes. Fresh host checks of timing, sampling and bounds raised **every memory arm** to 1,080/1,080. Each paid 288 receipts, 51,930 bytes and 4.8→3.6 ms extra. A development replay stored all receipts as Validation records without clearing stale pins. These paid checks are outside the primary test.

## B2R · Coverage of cited evidence

Complete answers out of 60→72, followed by total kB at the 8,192-byte ceiling. ASKĒ evidence **60→72 (394→471)**, default 48→58 (289→341), Markdown 48→58 (288→338), nine lexical seeds 41→56 (344→418), filtered cosine 17→25 (121→136), keyed 31→32 (557→673), none 0→0 (1→1).

Clause expansion gained 1.7 points and was rejected. The adopted packet keeps lexical neighbors, then adds positive above-mean cosine context inside a lexically matched file. It costs 337→402 embeddings like flat. Confirmation gained **19.4 points [11.1, 26.4]** over Markdown, all on paraphrases. Both got 24/24 multi-fact questions. V1 got 46/72 overall and 6/24 multi-fact on different PDFs. All 132 target phrases survived, even after trimming packets to charge full source hashes. All 12 topical negatives returned evidence. All 12 unrelated queries abstained.

<div style="break-after: page"></div>

## Retrieval, authoring and scale

**B3** measured known repeats out of 48→16 with one 240-byte item. **B4** reports p95 commit and eager open in milliseconds at 50k chunks. **B5** counts valid first attempts out of 2→5, with generated tokens in parentheses. One Qwen3 4B call per task and arm, capped at 1,600 output tokens.

| Method | B3 hits (kB) | B4 p95 / open | B5 correct (tokens) |
|---|---:|---:|---:|
| ASKĒ | 40→13 (3.7→1.3) | 4.2/210 → 4.5/212 | 1→5 (451→940) |
| None | 0→0 (0) | no storage | 0→0 (421→1,403) |
| Markdown | 30→10 (4.6→1.6) | 3.9/69 → 4.7/120 | 1→5 (316→758) |
| Flat | 40→13 (3.7→1.3) | 3.2/75 → 3.1/70 | 1→1 (392→883) |
| Keyed | 24→8 (1.9→0.7) | 3.3/23 → 3.1/27 | 0→0 (397→661) |

**B3 tied flat on all 60→20 choices**, including 8→3 wrong prior IDs. Exact cosine shared 84→28 embeddings and filtered by horizon and regime before a 0.55 floor. Unfiltered cosine found 32→12 repeats (4.7→1.7 kB). All 24→8 stored code spans matched. V1 tied at 14/16. Retrieval alone establishes no avoided experiment.

**B4 passed** from 1k to 100k chunks and 1k to 10k records, including Markdown rendering. Worst p95 was 5.1→5.6 ms. At 100k, eager open took 646→675 ms against v1’s 1,040 ms on a different workload. Warm source queries survived replay. ASKĒ, Markdown and keys each hit 160/160 twice, hashed flat 135→139 and none zero. Controls skip rendering. Flat used token hashes, with 2,604 term aliases at 100k in confirmation.

**B5 beat v1’s 0/1.** All five held-out domains passed using only the frozen README. BM25 and cosine returned the same volume of guide text in different orders. Small samples limit inference.

## B7 · Walking files

Each arm got four tasks, at most 8,192 cumulative tokens and five calls per task. Values show complete evidence, exact terminal answers and total input plus output tokens.

| Method | Evidence /4 | Correct /4 | Tokens |
|---|---:|---:|---:|
| Scripted files | 4→4 | 2→2 | 9,285→9,546 |
| Qwen file tool | 0→0 | 0→0 | 412→396 |
| SDK packet | 4→4 | 4→4 | 4,318→4,389 |
| Top chunks | 0→0 | 1→0 | 2,517→2,509 |
| None | 0→0 | 0→0 | 259→260 |
| Markdown | 4→4 | 4→4 | 850→878 |
| Flat | 4→4 | 4→4 | 850→878 |
| Keyed JSON | 4→4 | 4→4 | 870→894 |

Generic JSON scored 1/32 in development. Enforcing the specified response keys across arms yielded 19/32 (+56 points [50, 63] over four task clusters). The prompt stayed fixed. Interactive opens offered a verbatim body excerpt. Scripted opens supplied entire files. Flat paid 14 index and 14 pointer embeddings per split. The tool never opened a file. Tiny panels and reader failures preclude parity claims.

<div style="break-after: page"></div>

## Correctness and design decisions

**B0** passed twice (475→520 ms). Kills before, during and after append yielded old, old and new state. Retries wrote once. Replay, byte-identical regeneration, copy, deduplication, renaming, unsafe paths, symlinks, clutter and corruption checks passed. V1 tested rename boundaries. Both authored bundles round-tripped exactly, including statuses, lineage, citations and context. Agent threads and instructions were excluded. Original files were absent, so 183 + 77 pages are marked synthetic.

**B1** reproduced GE-002’s eight flags and one suppression. At three hops the ablation was 16→13→9→9→9→8. Unbounded raw and non-navigation reach the reference 31 and 25 at six hops. Two **other** supports give mean reach 1.397/1.483 as in v1. Counting two total gives 1.338/1.207, matching archive rounding but changing 4/68 and 16/58 origins. Sibling hops stay off. They added 58 and 103 destinations without new relevance labels.

At 590 links per 100 records, upward-only reach was 5.08→4.59. Explicit same-level reliance raised it to 26.51→24.00. Removing levels gave 84.18→84.36. Downward steps require reasons. All stored controls matched destinations. Empty memory reached zero. ASKĒ retained cause paths and took 9.5→8.9 ms versus under 1 ms per indexed control for declared walks.

**B8** passed 7/7 twice (179→177 ms). Entities allow only explicit navigation and never propagate. Execution has rank two. Runs and market regimes ground reasoning. Plans belong to execution. Renaming ML entities left runs current, revising dataset or model cards invalidated them. Changing code invalidated both an analytical Skill and a grounding Experiment. Methodology stays in Analysis. Testing, validation and reproduction retain distinct verbs.

Active, unrejected records traverse. Proposed and provisional work waits for review. Pending follows a proposed successor. Rejection preserves its reason and is reversible. Declines retire with reasons. Superseded history stays in the log. Versioned context.md sits outside records because the frame applies everywhere and cannot be linked.

**B9** All 20 checks passed at 1440×900 and 390×844, then 1280×800 and 375×812 (223→264 s of healthy browser interaction). Zero healthy console errors. Switching preserves full-width bands under three pinned promotion arrows. [Desktop](../.v2-goal/screenshots/confirmation-1280-depthmax-project-volume.png) and [mobile](../.v2-goal/screenshots/confirmation-375-depthmax-project-volume.png) show the same bands. B0/B8/B9 control interfaces are N/A. B7–9 have no matched v1 baseline. On shared ID probes, each stored control hit 19/19 twice, empty memory zero. Markdown, flat and keys used 19.8, 342 and 20.2 kB respectively.

**Limits.** Local single writer. Hosts control access and whole-source disclosure on promotion. File reliability, claim credibility and author confidence remain distinct. For erasure, encrypt each source and its derivatives under separable keys, append a tombstone, destroy keys, purge projections and backups, and replay explicit unavailable references. Design only. All milestones shipped. Omitted the 480-call secondary panel under the 300-call cap.

## Verdicts

1. One declared shape worked across seven presets.
2. B6 failed despite zero deep wrongful skips.
3. Evidence retrieval won at equal ceilings. Authoring and repeat lookup tied the best controls. Recursive JSON was cheaper.
4. O.J. and Faxon preserved 112/133/15 and 90/140/8 records, links and files. The explorer showed all counts and the expected live subsets.
5. Scripted walking beat top chunks on evidence and answers. Compact notes and SDK packets answered more at lower cost. Autonomous walking failed.

**Open question.** Can a cheap, independently verifiable review distinguish valid reissues from material revisions on real research workloads without missing a deep invalidation?
