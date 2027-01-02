# Treecase roadmap

## [0.6 • Scoped audits](https://github.com/HarshY-740/treecase/milestone/6)
- Select one or more files or directories across revisions and staged snapshots.
- Preserve conflicts in ancestor names and reject missing selections.

## 0.1 • Revision audit
- Detect file aliases, directory aliases and file versus directory conflicts.
- Verify against Git objects on Windows and Linux, including invalid revisions.

## [0.2 • Adoption in existing repositories](https://github.com/HarshY-740/treecase/milestone/2)
- Compare against a base revision and report only newly introduced conflicts.
- Test rename and deletion behavior before enabling a baseline in CI.

## [0.3 • Streaming audits](https://github.com/HarshY-740/treecase/milestone/3)
- Benchmark large trees and remove the fixed Git listing limit.
- Reject incomplete output and preserve UTF-8 across read boundaries.

## [0.4 • Compact path index](https://github.com/HarshY-740/treecase/milestone/4)
- Reduce memory for paths already in normalized form.
- Check peak RSS on short, long and mixed-case trees and verify group order.

## [0.5 • Staged audits](https://github.com/HarshY-740/treecase/milestone/5)
- Check the pending snapshot before committing, with an optional baseline.
- Exercise both index and revision scans on Windows and Linux.

## [0.7 • Windows name checks](https://github.com/HarshY-740/treecase/milestone/7)
- Report incompatible components separately from collisions.
- Preserve existing JSON by default and test staged, baseline and scoped scans.

## [0.8 • Terminal reports](https://github.com/HarshY-740/treecase/milestone/8)
- Present collision groups and Windows findings without changing JSON defaults.

## [0.9 • Subtree exclusions](https://github.com/HarshY-740/treecase/milestone/9)
- Skip named files and subtrees across staged and revision audits.
