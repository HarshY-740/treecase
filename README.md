# Treecase

Check a Git revision for paths that may collide on a case-insensitive checkout.
For example, a merge can put config in a file named LIB and source files in
Lib/. Treecase reports both paths and their Git object types before checkout.

## Run

Install Git 2.40+ and Node.js 24. No package installation is needed.
From a repository containing the revision, run the script by its path.

    node /path/to/treecase.mjs origin/main
    node /path/to/treecase.mjs HEAD~1

Omit the revision for HEAD. Fetch remote revisions first. The scan covers the
entire committed tree, including when run inside a subdirectory. Uncommitted
changes and submodule contents are outside its scope.

Example JSON for the conflict above

    {"conflicts":[[{"path":"LIB","type":"blob"},{"path":"Lib","type":"tree"}]]}

Exit 0 means no matches, 1 means conflicts, and 2 means the scan failed.
On failure check stderr and the revision before retrying. Rename one side on
a case-sensitive checkout, update its references and rerun against the new commit.

## Check Windows filenames

    node treecase.mjs --windows HEAD
    node treecase.mjs --windows --staged --base HEAD --path docs

A single name can make a checkout unusable even without a collision. With
`--windows`, the JSON report adds an `invalidNames` array. Either a collision
or an invalid name sets exit code 1. Omitting the flag preserves the original
report format.

    {"conflicts":[],"invalidNames":[{"path":"docs/NUL.txt","type":"blob","reasons":["reserved-device"]}]}

The checks follow [Microsoft's naming conventions](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file).
They cover reserved device stems (including extensions and superscript port
numbers), forbidden characters and ASCII controls, and a final dot or space.
Reason codes are `reserved-device`, `forbidden-character` and
`trailing-dot-or-space`. An entry can have more than one reason.

A directory with an invalid name is reported once, including when it is
an ancestor of a selected path. A baseline suppresses unchanged path and
object-type pairs. A rename or type change is evaluated again. These checks
do not cover every Windows namespace or filesystem policy.

## Check one package or file

    node treecase.mjs --path packages/web --path docs HEAD
    node treecase.mjs --staged --path packages/web --base HEAD

Each `--path` selects a file or directory relative to the repository root.
Use forward slashes and literal names. A trailing slash is optional.
Repeated selections are combined. A selection must exist in the target
under Treecase's normalization rules. A typo exits with code 2. A new
package can be missing from the baseline.

Selecting `packages/web` checks its descendants and reports aliases of
`packages` and `packages/web` themselves. For example, `Packages/Web`
could collide during checkout. Unrelated siblings such as `packages/web-old`
are excluded. The scanner still reads the whole Git listing to find aliases,
but only indexes the selected paths and their ancestors.

## Check staged changes before committing

    node /path/to/treecase.mjs --staged
    node /path/to/treecase.mjs --staged --base HEAD

The first command scans the complete index, even before your first commit.
The second reports only collisions introduced relative to HEAD. Use it in
a pre-commit hook once the branch has a commit. For example, staging a new
`readme.md` alongside a tracked `README.md` reports both names even if only
one changed. Unstaged edits and untracked files are ignored.

Git's `write-tree` records the snapshot in the local object database and
may refresh index metadata. It leaves staged content, files and branch
references unchanged. Unresolved merges fail with exit 2. Resolve and stage
the conflicts first. A positional target cannot accompany `--staged`.

## Adopt Treecase in a repository with existing conflicts

    node treecase.mjs --base origin/main HEAD
    node treecase.mjs --base HEAD~1

The second command checks the latest commit against its first parent.
Both revisions must be available locally. Treecase compares the two snapshots
directly. To compare a feature branch against its fork point, pass the output
of `git merge-base origin/main HEAD` as the base.

If the base contains `Lib` and `lib`, keeping both or removing one passes.
Adding `LIB` reports all three. Renaming `Lib` to `LIB` while keeping `lib`
also fails. Changing a conflicting file into a directory counts as a new
conflict. Editing file contents alone passes. The JSON and exit codes stay
the same, with exit 0 meaning no new conflicts.

For GitHub Actions, check out the PR merge commit with `fetch-depth: 2`
to include its parents. Compare HEAD against the event's base SHA as in
[our workflow](.github/workflows/test.yml). We also run a full audit because
Treecase starts clean. Repositories with known conflicts can use just the
comparison as their PR gate.

## Limits and development

The comparison uses NFC normalization and JavaScript lowercasing. Filesystem
rules differ. Path length and full Unicode case folding
are outside this check. Invalid UTF-8 or an incomplete listing fails the scan.

Treecase streams Git output without a fixed listing size limit. Memory still
grows with indexed paths and reported conflicts. See [benchmarks](docs/BENCHMARKS.md).
Keep records.mjs beside treecase.mjs when copying the CLI.

Run `node --test` from this project. See [design notes](docs/EXPLAINER.md)
and the [roadmap](docs/ROADMAP.md). MIT licensed.

## Terminal reports

Use plain text for local review. JSON remains the default for scripts.

    node treecase.mjs --format text --staged --windows
    node treecase.mjs --format text --base origin/main --path docs

Example output

    Collision 1
      blob  "README.md"
      blob  "readme.md"
    Invalid Windows names
      "docs/NUL.txt" — reserved device name

    2 findings.

Each collision group counts once, as does each invalid Windows name,
even if a path appears in both sections. Quoted paths escape controls.
A clean baseline comparison prints "No new findings." Existing problems
may still be present. Use --format json for explicit machine output.
Both formats share the same exit codes.

## Exclude generated or vendored paths

    node treecase.mjs --exclude vendor --exclude docs/build --windows
    node treecase.mjs --path src --exclude src/generated --staged --base HEAD

Each exclusion skips the named file or directory and everything below it
in both snapshots. Use repository-relative paths with forward slashes.
Matching uses the same case and Unicode normalization as collision detection.
Excluding `out` also hides `OUT` and their mutual collision, while `output`
and the ancestors of excluded paths remain eligible. There are no globs.
Missing exclusions are harmless. Selecting an excluded path with `--path`
is an error. A clean report covers only the remaining scope.
