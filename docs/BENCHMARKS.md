# Large tree benchmark

Run from the repository root with Node 24 and Git. The benchmark creates
a temporary repository here, then removes it. Pass an optional CLI path
to compare another version. For example, in PowerShell

    git show v0.2.0:treecase.mjs | Set-Content -Encoding utf8NoBOM old.mjs
    node bench/large.mjs old.mjs
    node bench/large.mjs

The old scan stops at the first oversized listing with ENOBUFS. Each tree
reuses a 1,000-file subtree under 100 or 400 distinct directories, followed
by zA and za. Every successful trial must find just that final collision.
The benchmark measures the scanner process separately from fixture creation
and the byte count. Peak RSS excludes the Git child and benchmark driver.
Elapsed time includes process startup and Git. These are warm synthetic
workloads with long ASCII names and shared objects, not disk throughput tests.

Windows, Node 24.12.0, Git 2.50.1, medians of three successful trials

| Listing bytes | Version | Elapsed | Peak scanner RSS |
|---:|---|---:|---:|
| 18,006,012 | 0.2 | 681 ms | 163,096 KiB |
| 18,006,012 | 0.3 | 593 ms | 124,564 KiB |
| 72,023,712 | 0.2 | failed on first trial | n/a |
| 72,023,712 | 0.3 | 1,779 ms | 364,284 KiB |

Streaming alone still used 166,672 KiB on the smaller tree. Deferring
array allocation until a second spelling appeared reduced that median by
about 25%. The index still grows with the number and length of paths.

## 0.4 compact index comparison

These are fresh measurements of both versions on Windows with Node 24.12.0
and Git 2.50.1. Each cell is the median of three trials. All 36 scans found
the expected final pair. The short profile uses eight-character file names.
Long uses 120 characters. Mixed uses long names and capitalizes the directory
prefix for half the paths, requiring the index to preserve their spelling.

| Files | Profile | 0.3 peak KiB | 0.4 peak KiB | 0.3 ms | 0.4 ms |
|---:|---|---:|---:|---:|---:|
| 100,002 | short | 88,480 | 66,156 | 407 | 403 |
| 100,002 | long | 124,908 | 97,492 | 522 | 529 |
| 100,002 | mixed | 125,172 | 118,816 | 520 | 524 |
| 400,002 | short | 204,268 | 129,092 | 997 | 997 |
| 400,002 | long | 363,416 | 266,152 | 1,476 | 1,457 |
| 400,002 | mixed | 363,688 | 317,568 | 1,598 | 1,488 |

On the larger trees, peak scanner RSS fell by 37%, 27% and 13% respectively.
The size of the saving depends on how often paths equal their normalized
keys. The timing differences are too small and variable to promise a speedup.

To reproduce in PowerShell, use a fresh sibling directory for the 0.3 files.

    git worktree add --detach ../treecase-v03 v0.3.0
    foreach ($profileName in 'short', 'long', 'mixed') {
        node bench/large.mjs ../treecase-v03/treecase.mjs $profileName
        node bench/large.mjs treecase.mjs $profileName
    }
