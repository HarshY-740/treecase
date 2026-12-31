import { execFileSync } from 'node:child_process';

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

try {
  if (process.argv.length > 3) throw new Error('Usage: node treecase.mjs [revision]');
  const conflicts = audit(process.argv[2] ?? 'HEAD');
  console.log(JSON.stringify({ conflicts }, null, 2));
  process.exitCode = conflicts.length ? 1 : 0;
} catch (error) {
  console.error('treecase:', JSON.stringify(error.message));
  process.exitCode = 2;
}
