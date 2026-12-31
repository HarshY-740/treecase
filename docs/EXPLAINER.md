# Design and interview questions

**Why resolve the tree first?** Git verifies a single revision with option
parsing disabled. The resulting immutable tree ID keeps the scan consistent
if the branch advances. Arguments go directly to Git without a shell.

**Why include directories?** Lib/a and lib/b have distinct full paths.
Their parent names still collapse on many checkouts. Recursive ls-tree with
-t emits both parents. Splitting NUL records at the first tab preserves any
tabs and line breaks in a path. Git types distinguish files from trees.

**How does this scale?** A map groups original entries by normalized full
path. Expected processing time and storage grow linearly with the total
listing size. The buffered implementation keeps parsing simple but decoded
strings and groups can occupy several times the input size. A streaming
parser could reduce temporary memory. Grouping would still need an index.

**How do you reproduce this on Windows?** Tests write blobs and trees
directly to a temporary Git object database with hash-object and mktree.
No conflicting paths are ever materialized on disk.
