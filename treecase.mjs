import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { readRecords } from './records.mjs';

async function audit(revision) {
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
      const key = path.normalize('NFC').toLowerCase().normalize('NFC');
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
  const conflicts = [];
  for (const value of groups.values()) {
    if (Array.isArray(value)) conflicts.push(value);
  }
  return conflicts;
}

async function compare(base, target) {
  const known = new Map();
  for (const group of await audit(base)) {
    for (const { path, type } of group) known.set(path, type);
  }
  // Removing members cannot introduce a pair. Keep the entire group for context.
  return (await audit(target)).filter(group =>
    group.some(({ path, type }) => known.get(path) !== type));
}

try {
  const { values, positionals } = parseArgs({
    options: {
      base: { type: 'string', multiple: true },
      staged: { type: 'boolean' }
    },
    allowPositionals: true
  });
  const [base] = values.base ?? [];
  if (positionals.length > (values.staged ? 0 : 1) || values.base?.length > 1 ||
      base === '' || positionals[0] === '') {
    throw new Error('Usage: node treecase.mjs [--base revision] [--staged | revision]');
  }
  // Let Git build the exact pending tree, including implicit directories.
  const target = values.staged
    ? execFileSync('git', ['write-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    : positionals[0] ?? 'HEAD';
  const conflicts = base === undefined ? await audit(target) : await compare(base, target);
  console.log(JSON.stringify({ conflicts }, null, 2));
  process.exitCode = conflicts.length ? 1 : 0;
} catch (error) {
  console.error('treecase:', JSON.stringify(error.message));
  process.exitCode = 2;
}
