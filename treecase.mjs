import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { readRecords } from './records.mjs';

function normalize(path) {
  return path.normalize('NFC').toLowerCase().normalize('NFC');
}

function pathScope(paths) {
  if (!paths) return;
  const roots = new Set();
  const parents = new Set();
  for (const path of paths) {
    const key = normalize(path.replace(/\/$/, ''));
    if (/^[a-z]:\//.test(key) || key.split('/').some(p => !p || p === '.' || p === '..')) {
      throw new Error('Expected a repository-relative --path, got ' + path);
    }
    roots.add(key);
    for (let parent = key; parent.includes('/');) {
      parent = parent.slice(0, parent.lastIndexOf('/'));
      parents.add(parent);
    }
  }
  return {
    roots,
    includes(key) {
      if (parents.has(key)) return true;
      while (!roots.has(key)) {
        const slash = key.lastIndexOf('/');
        if (slash < 0) return false;
        key = key.slice(0, slash);
      }
      return true;
    }
  };
}

async function audit(revision, scope, isBase = false) {
  const tree = execFileSync('git', ['rev-parse', '--verify', '--end-of-options',
    revision + '^{tree}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  // Include trees so even directories with disjoint children are compared.
  const child = spawn('git', ['ls-tree', '--full-tree', '-rtz', tree],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  const groups = new Map();
  await Promise.all([
    once(child, 'close').then(([code, signal]) => {
      if (code !== 0) throw new Error('git ls-tree failed: ' + (signal ?? code));
    }),
    readRecords(child.stdout, record => {
      const tab = record.indexOf('\t');
      const type = record.slice(0, tab).split(' ')[1];
      const path = record.slice(tab + 1);
      const key = normalize(path);
      if (scope && !scope.includes(key)) return;
      // A canonical spelling is already in the map key. Store just its type
      // until a second spelling requires a full report.
      const first = groups.get(key);
      if (first === undefined) {
        groups.set(key, path === key ? type : { path, type });
      } else if (Array.isArray(first)) {
        first.push({ path, type });
      } else {
        const original = typeof first === 'string' ? { path: key, type: first } : first;
        groups.set(key, [original, { path, type }]);
      }
    })
  ]);
  if (scope && !isBase) {
    for (const root of scope.roots) {
      if (!groups.has(root)) throw new Error('No matching path in target: ' + root);
    }
  }
  const conflicts = [];
  for (const value of groups.values()) {
    if (Array.isArray(value)) conflicts.push(value);
  }
  return conflicts;
}

async function compare(base, target, scope) {
  const known = new Map();
  for (const group of await audit(base, scope, true)) {
    for (const { path, type } of group) known.set(path, type);
  }
  // Removing members cannot introduce a pair. Keep the entire group for context.
  return (await audit(target, scope)).filter(group =>
    group.some(({ path, type }) => known.get(path) !== type));
}

try {
  const { values, positionals } = parseArgs({
    options: {
      base: { type: 'string', multiple: true },
      path: { type: 'string', multiple: true },
      staged: { type: 'boolean' }
    },
    allowPositionals: true
  });
  const [base] = values.base ?? [];
  if (positionals.length > (values.staged ? 0 : 1) || values.base?.length > 1 ||
      base === '' || positionals[0] === '') {
    throw new Error('Usage: node treecase.mjs [--path name]... [--base revision] [--staged | revision]');
  }
  const scope = pathScope(values.path);
  // Let Git build the exact pending tree, including implicit directories.
  const target = values.staged
    ? execFileSync('git', ['write-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    : positionals[0] ?? 'HEAD';
  const conflicts = base === undefined
    ? await audit(target, scope)
    : await compare(base, target, scope);
  console.log(JSON.stringify({ conflicts }, null, 2));
  process.exitCode = conflicts.length ? 1 : 0;
} catch (error) {
  console.error('treecase:', JSON.stringify(error.message));
  process.exitCode = 2;
}
