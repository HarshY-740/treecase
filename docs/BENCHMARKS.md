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
