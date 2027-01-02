# Design and interview questions

**Why filter after reading Git paths?** A literal Git path filter for
packages/web could hide Packages/Web. Instead the scanner checks normalized
component boundaries before indexing entries. A set of parent keys keeps
ancestors visible without pulling in their other children. Checking each
selected key against the target prevents a misspelled scope from yielding
a misleading clean report. The baseline can predate a selected directory.

**Why resolve the tree first?** Git verifies a single revision with option
parsing disabled. The resulting immutable tree ID keeps the scan consistent
if the branch advances. Arguments go directly to Git without a shell.

**Why include directories?** Lib/a and lib/b have distinct full paths.
Their parent names still collapse on many checkouts. Recursive ls-tree with
-t emits both parents. Splitting NUL records at the first tab preserves any
tabs and line breaks in a path. Git types distinguish files from trees.

**How does this scale?** A map groups original entries by normalized full
path. Expected processing time and storage grow linearly with the total
listing size. The decoder carries incomplete UTF-8 sequences across reads, and the parser
retains unfinished records until the next NUL. When a path matches its normalized key, its Git type alone is enough to
reconstruct the first entry. Other spellings need the exact path as well.
Only collisions need arrays. Both Git and the parser must finish successfully
before the CLI prints JSON.

**How do you reproduce this on Windows?** Tests write blobs and trees
directly to a temporary Git object database with hash-object and mktree.
No conflicting paths are ever materialized on disk.

**Why can a map detect new pairs?** Each exact path maps to one normalized
key. If every target member already appeared in a baseline conflict with the
same Git type, those members necessarily belonged to the same group. Every
pair therefore existed before. One unmatched member forms a new pair with
each other member. This lets us retain only conflicting base paths and avoid
enumerating a quadratic number of pairs. Comparing object IDs would flag
ordinary edits, including changes to unrelated children of a directory.

## Staged snapshots

The index lists files, but a collision can involve directories whose children
have different names. Git write-tree builds the exact hierarchy, respects
the active index and refuses unmerged entries. Passing its tree ID through
the revision scanner keeps the JSON, Unicode rules and baseline comparison
identical. No HEAD is needed for an initial commit. The trade-off is that
Git needs write access to its object database and may update its index cache.

## Windows name checks

Git lists directories as well as files, so checking each entry's final
component avoids repeating a parent warning for every child. A device
stem is tested independently of any extension. Baseline comparisons keep
name findings separate from alias groups because an existing invalid
name can become part of a new collision without changing its spelling.

## Terminal output

Both formats consume one audit result. That keeps the exit code independent
of presentation. JSON quoting handles newlines and escape bytes. Additional
escaping of C1 controls, direction overrides and line separators helps keep
filenames from changing how neighboring terminal output is displayed.

### Why filter inside Treecase?

Git pathspecs can select a single spelling and hide its aliases. We walk
the normalized parent components of each entry before indexing it. This
costs up to one set lookup per component for exclusions. Git still streams
the complete tree. Applying identical filters before comparison keeps old
findings in scope from being mistaken for new ones.
