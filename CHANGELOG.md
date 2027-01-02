# Changelog

## 0.9

- Exclude files and subtrees with repeatable --exclude across both snapshots.

## 0.8

- Add --format text for terminal review and --format json for explicit JSON.

## 0.7

- Add optional --windows checks for device names, forbidden characters and trailing dots or spaces.

## 0.6

- Select files or directories with repeatable --path options in revision,
  baseline and staged audits. Report parent aliases and reject missing targets.

## 0.5

- Audit the Git index with --staged, optionally against --base REV.
- Exercise staged scans in CI and update checkout and setup-node to v7.

## 0.4

- Reduce path index memory while keeping the CLI and JSON format unchanged.
- Compare short, long and mixed-case paths in [benchmarks](docs/BENCHMARKS.md).

## 0.3

- Stream large Git listings and allocate arrays only for collisions.
- Add a reproducible benchmark. Copy records.mjs with the CLI.

## 0.2

- Compare a target against `--base REV` and report groups with new collisions.
- Exercise the PR merge tree against its base on Windows and Linux.

## 0.1

- Audit committed Git paths for case and canonical Unicode aliases.
- Report grouped JSON findings with separate failure and conflict exit codes.
