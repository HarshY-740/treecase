import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

function git(...args) {
  return execFileSync('git', args, {
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

function audit(revision) {
  const tree = git('rev-parse', '--verify', '--end-of-options', revision + '^{tree}')
    .toString().trim();
  // Include trees so even directories with disjoint children are compared.
  const raw = git('ls-tree', '--full-tree', '-rtz', tree);
  const records = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  const groups = new Map();
  for (const record of records.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    const type = record.slice(0, tab).split(' ')[1];
    const path = record.slice(tab + 1);
    const key = path.normalize('NFC').toLowerCase().normalize('NFC');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ path, type });
  }
  return [...groups.values()].filter(group => group.length > 1);
}

function compare(base, target) {
  const known = new Map();
  for (const group of audit(base)) {
    for (const { path, type } of group) known.set(path, type);
  }
  // Removing members cannot introduce a pair. Keep the entire group for context.
  return audit(target).filter(group =>
    group.some(({ path, type }) => known.get(path) !== type));
}

try {
  const { values, positionals } = parseArgs({
    options: { base: { type: 'string', multiple: true } },
    allowPositionals: true
  });
  const [target = 'HEAD'] = positionals;
  const [base] = values.base ?? [];
  if (positionals.length > 1 || values.base?.length > 1 || base === '' || !target) {
    throw new Error('Usage: node treecase.mjs [--base revision] [revision]');
  }
  const conflicts = base === undefined ? audit(target) : compare(base, target);
  console.log(JSON.stringify({ conflicts }, null, 2));
  process.exitCode = conflicts.length ? 1 : 0;
} catch (error) {
  console.error('treecase:', JSON.stringify(error.message));
  process.exitCode = 2;
}
