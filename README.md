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

## Limits and development

The comparison uses NFC normalization and JavaScript lowercasing. Filesystem
rules differ. Reserved device names, path length and full Unicode case folding
are outside this check. Invalid UTF-8 and Git output over 64 MiB fail the scan.

Run `node --test` from this project. See [design notes](docs/EXPLAINER.md)
and the [roadmap](docs/ROADMAP.md). MIT licensed.
