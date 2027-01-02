import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { readRecords } from './records.mjs';

function normalize(path) {
  return path.normalize('NFC').toLowerCase().normalize('NFC');
}

function scopeKey(path, flag) {
  const key = normalize(path.replace(/\/$/, ''));
  if (/^[a-z]:\//.test(key) || key.split('/').some(p => !p || p === '.' || p === '..')) {
    throw new Error('Expected a repository-relative --' + flag + ', got ' + path);
  }
  return key;
}

function under(key, roots) {
  while (!roots.has(key)) {
    const slash = key.lastIndexOf('/');
    if (slash < 0) return false;
    key = key.slice(0, slash);
  }
  return true;
}

function pathScope(paths = [], exclusions = []) {
  if (!paths.length && !exclusions.length) return;
  const excluded = new Set(exclusions.map(path => scopeKey(path, 'exclude')));
  const roots = new Set();
  const parents = new Set();
  for (const path of paths) {
    const key = scopeKey(path, 'path');
    if (under(key, excluded)) throw new Error('Excluded --path: ' + path);
    roots.add(key);
    for (let parent = key; parent.includes('/');) {
      parent = parent.slice(0, parent.lastIndexOf('/'));
      parents.add(parent);
    }
  }
  return {
    roots,
    includes(key) {
      if (excluded.size && under(key, excluded)) return false;
      return !roots.size || parents.has(key) || under(key, roots);
    }
  };
}

// ls-tree -t emits directories separately. Check each component once.
function windowsReasons(path) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const reasons = [];
  const stem = name.split('.', 1)[0].replace(/ +$/, '');
  if (/^(con|prn|aux|nul|(?:com|lpt)[1-9¹²³])$/i.test(stem)) reasons.push('reserved-device');
  if (/[<>:"\\|?*\x00-\x1f]/.test(name)) reasons.push('forbidden-character');
  if (/[. ]$/.test(name)) reasons.push('trailing-dot-or-space');
  return reasons;
}

async function audit(revision, { scope, windows }, isBase = false) {
  const tree = execFileSync('git', ['rev-parse', '--verify', '--end-of-options',
    revision + '^{tree}'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  // Include trees so even directories with disjoint children are compared.
  const child = spawn('git', ['ls-tree', '--full-tree', '-rtz', tree],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  const groups = new Map();
  const invalidNames = [];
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
      if (windows) {
        const reasons = windowsReasons(path);
        if (reasons.length) invalidNames.push({ path, type, reasons });
      }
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
  return windows ? { conflicts, invalidNames } : { conflicts };
}

async function compare(base, target, options) {
  const previous = await audit(base, options, true);
  const known = new Map();
  for (const group of previous.conflicts) {
    for (const { path, type } of group) known.set(path, type);
  }
  // Removing members cannot introduce a pair. Keep the entire group for context.
  const result = await audit(target, options);
  result.conflicts = result.conflicts.filter(group =>
    group.some(({ path, type }) => known.get(path) !== type));
  if (options.windows) {
    const existing = new Map(previous.invalidNames.map(entry => [entry.path, entry.type]));
    result.invalidNames = result.invalidNames.filter(entry => existing.get(entry.path) !== entry.type);
  }
  return result;
}

function quote(value) {
  return JSON.stringify(value).replace(/[\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
    c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function textReport({ conflicts, invalidNames = [] }, baseline) {
  const reasons = {
    'reserved-device': 'reserved device name',
    'forbidden-character': 'forbidden character',
    'trailing-dot-or-space': 'trailing dot or space'
  };
  const lines = [];
  for (const [index, group] of conflicts.entries()) {
    lines.push('Collision ' + (index + 1));
    for (const { type, path } of group) lines.push('  ' + type + '  ' + quote(path));
  }
  if (invalidNames.length) lines.push('Invalid Windows names');
  for (const entry of invalidNames) {
    lines.push('  ' + quote(entry.path) + ' — ' + entry.reasons.map(r => reasons[r]).join(', '));
  }
  if (!lines.length) return baseline ? 'No new findings.' : 'No findings.';
  const count = conflicts.length + invalidNames.length;
  lines.push('', count + (baseline ? ' new' : '') + (count === 1 ? ' finding.' : ' findings.'));
  return lines.join('\n');
}

try {
  const { values, positionals } = parseArgs({
    options: {
      base: { type: 'string', multiple: true },
      path: { type: 'string', multiple: true },
      exclude: { type: 'string', multiple: true },
      windows: { type: 'boolean' },
      format: { type: 'string', multiple: true },
      staged: { type: 'boolean' }
    },
    allowPositionals: true
  });
  const [base] = values.base ?? [];
  const [format = 'json'] = values.format ?? [];
  if (values.format?.length > 1 || !['json', 'text'].includes(format)) {
    throw new Error('Specify --format json or --format text once');
  }
  if (positionals.length > (values.staged ? 0 : 1) || values.base?.length > 1 ||
      base === '' || positionals[0] === '') {
    throw new Error('Usage: node treecase.mjs [--format json|text] [--windows] [--path name]... [--exclude name]... [--base revision] [--staged | revision]');
  }
  const options = { scope: pathScope(values.path, values.exclude), windows: values.windows };
  // Let Git build the exact pending tree, including implicit directories.
  const target = values.staged
    ? execFileSync('git', ['write-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    : positionals[0] ?? 'HEAD';
  const result = base === undefined
    ? await audit(target, options)
    : await compare(base, target, options);
  console.log(format === 'text' ? textReport(result, base !== undefined) : JSON.stringify(result, null, 2));
  process.exitCode = result.conflicts.length || result.invalidNames?.length ? 1 : 0;
} catch (error) {
  console.error('treecase:', quote(error.message));
  process.exitCode = 2;
}
