import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';


const profile = process.argv[3] ?? 'long';
if (!['short', 'long', 'mixed'].includes(profile)) throw new Error('Use short, long or mixed');
const cwd = mkdtempSync('.treecase-bench-');
const git = (args, input = '') =>
  execFileSync('git', args, { cwd, input, maxBuffer: 100 * 1024 * 1024, encoding: 'utf8' }).trim();
const cli = resolve(process.argv[2] ?? 'treecase.mjs');
const runner = `
  process.on('exit', () => console.error('peakKiB', process.resourceUsage().maxRSS));
`;

try {
  git(['init', '-q']);
  const blob = git(['hash-object', '-w', '--stdin']);
  const entries = Array.from({ length: 1000 }, (_, i) =>
    '100644 blob ' + blob + '\t' + String(i).padStart(4, '0') + '-' + (profile === 'short' ? 'src' : 'x'.repeat(115)) + '\0');
  const subtree = git(['mktree', '-z'], entries.join(''));
  for (const count of [100, 400]) {
    const dirs = Array.from({ length: count }, (_, i) =>
      '040000 tree ' + subtree + (profile === 'mixed' && i % 2 ? '\tD' : '\td') + String(i).padStart(4, '0') + '\0');
    const root = git(['mktree', '-z'], dirs.join('') +
      '100644 blob ' + blob + '\tzA\0' + '100644 blob ' + blob + '\tza\0');
    const bytes = Buffer.byteLength(git(['ls-tree', '-rtz', root]));
    for (let trial = 1; trial <= 3; trial++) {
      const start = performance.now();
      const run = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(runner), cli, root],
        { cwd, encoding: 'utf8' });
      const ms = Math.round(performance.now() - start);
      const peakKiB = Number(run.stderr.match(/peakKiB (\d+)/)?.[1]);
      console.log({ profile, count, bytes, trial, ms, peakKiB, status: run.status });
      if (run.status !== 1 || JSON.parse(run.stdout).conflicts.flat()
        .map(entry => entry.path).join(',') !== 'zA,za') {
        throw new Error(run.stderr || 'unexpected findings');
      }
    }
  }
} finally {
  rmSync(cwd, { recursive: true, force: true, maxRetries: 8 });
}
