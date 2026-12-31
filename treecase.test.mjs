import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./treecase.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync('.fixture-');
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (args, input = '') =>
    execFileSync('git', args, { cwd, input, encoding: 'utf8' }).trim();
  git(['init', '-q']);
  const blob = git(['hash-object', '-w', '--stdin'], 'sample');
  const file = name => '100644 blob ' + blob + '\t' + name + '\0';
  const tree = (...entries) => git(['mktree', '-z'], entries.join(''));
  const dir = (name, child) => '040000 tree ' + tree(file(child)) + '\t' + name + '\0';
  function run(rev, expected) {
    const result = spawnSync(process.execPath, [cli, rev], { cwd, encoding: 'utf8' });
    assert.equal(result.status, expected, result.stderr);
    if (expected === 2) return assert.equal(result.stdout, '');
    return JSON.parse(result.stdout).conflicts;
  }
  return { file, tree, dir, run };
}

test('same filename under unrelated directories is safe', t => {
  const { tree, dir, run } = fixture(t);
  assert.deepEqual(run(tree(dir('one', 'A'), dir('two', 'a')), 0), []);
});

test('groups three aliases with embedded delimiters', t => {
  const { file, tree, run } = fixture(t);
  const names = ['AB', 'Ab', 'ab'].map(s => s + '\tline\n');
  assert.deepEqual(run(tree(...names.map(file)), 1),
    [names.map(path => ({ path, type: 'blob' }))]);
});

test('directory aliases with different children and mixed kinds', t => {
  const { file, tree, dir, run } = fixture(t);
  const root = tree(dir('Lib', 'a'), dir('lib', 'b'), file('LIB'));
  assert.deepEqual(run(root, 1), [[
    { path: 'LIB', type: 'blob' },
    { path: 'Lib', type: 'tree' },
    { path: 'lib', type: 'tree' }
  ]]);
});

test('canonical Unicode equivalents collide', t => {
  const { file, tree, run } = fixture(t);
  assert.equal(run(tree(file('é'), file('e\u0301')), 1).length, 1);
});

test('unknown revisions and flags fail without a clean report', t => {
  const { run } = fixture(t);
  run('missing', 2);
  run('--help', 2);
});
