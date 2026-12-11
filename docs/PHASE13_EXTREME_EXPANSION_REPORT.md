# Phase 13: ten additional certified Extreme puzzles

Generated and merged on 2026-12-11. The source database now contains **68 puzzles**:
**9 Easy, 9 Medium, 10 Hard, 10 Expert and 30 Extreme**. Exactly ten newly generated Extreme puzzles were added.
All 58 existing records are identical to those on `main` (verified against the pre-merge backup).

## Generation and certification

- Fresh seeds: 26121201, 26121202, 26121203, 26121204. A separate research archive was used; earlier archives
  (including the unmerged run `extreme-20261211-5`) were neither reused nor modified.
- Existing `production-batch`, clue range 22-30, minimal puzzles, 12 requested Extreme candidates per seed,
  shortlist 24 with `--min-per-band 3`, probe 15 s, runtime budget 3600 s.
- Generator, registry, thresholds, proof rules and certification budgets are unchanged; algorithm fingerprint
  `3ccb7aa047be7ecb90b09da5e40e080e99727c85970e94463b5d697169cee805`, certification configuration fingerprint `bdf36558d8bce796429d3cd1abf393b0eadb08d4739ed7c1076817a58feed4e1`.
- Generation: 567 attempts, 560 unique, 54 preliminary Extreme candidates,
  47 passed the scope/prefilter, 24 shortlisted.
- 15 candidates were certified: 10 accepted, 5 probe timeouts excluded
  (not promoted; timeouts are inconclusive, never certificates).
- Final default-config certifications: nine minimum-rating 30 and one minimum-rating 35; every new record is `CERTIFIED_EXTREME`.
- Batch time: 591.7 s (observed, not a guarantee).

## Verification and preservation

- Dry-run re-certified ten new puzzles, skipped zero and wrote nothing.
- Final `production-merge` re-certified all ten with the default policy, saved a SHA-256 verified backup and passed
  its built-in post-write validation.
- Standalone `scripts/validate_production_database.py`: 68/68 puzzles freshly re-validated.
- All 68 IDs, puzzle strings and solutions are distinct.
- Frontend unit tests: 86/86 passed. `build_pages.mjs` produced a `dist` with 68 puzzles.
- Technique-profile similarity warnings (cosine 0.98-0.996 against some existing Extreme records) are
  informational only; exact, ID, solution, clue-mask and symmetry duplicate checks found none.

## New records

| ID | Clues | Certified minimum | Bottlenecks | Seed | Certification seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| puzzle-2dd53b4252eb7a4b80ce | 23 | 30 | 5 | 26121202 | 1.572 |
| puzzle-4b6267ee88bc96d55080 | 26 | 30 | 7 | 26121204 | 1.010 |
| puzzle-54548c2d2cd928f954b0 | 25 | 30 | 6 | 26121204 | 1.290 |
| puzzle-72eb40659e354479925a | 25 | 30 | 7 | 26121202 | 1.388 |
| puzzle-af4491e25b3c55644dc8 | 24 | 30 | 6 | 26121203 | 1.483 |
| puzzle-dd67a3a184af97f170c7 | 24 | 30 | 7 | 26121201 | 1.433 |
| puzzle-df2ec0933f7183a7099f | 24 | 30 | 6 | 26121202 | 1.008 |
| puzzle-e3b5b9cd9c24885b8fa8 | 25 | 30 | 7 | 26121204 | 0.725 |
| puzzle-ed9f14e8150e077d7a00 | 25 | 30 | 8 | 26121204 | 1.301 |
| puzzle-f67e733d4e07061848df | 25 | 35 | 5 | 26121201 | 1.057 |

## Reproducibility

Batch and merge reports: [batch_report.json](../reports/extreme-plus10-20261211/batch_report.json),
[merge.json](../reports/extreme-plus10-20261211/merge.json). Full proof evidence is in the production database.
The research archive, checkpoints, log and backup stay local.

No application or generator code was changed for this content expansion.
