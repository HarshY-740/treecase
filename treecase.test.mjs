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
  function output(rev, expected) {
    const result = spawnSync(process.execPath, [cli].concat(rev), { cwd, encoding: 'utf8' });
    assert.equal(result.status, expected, result.stderr);
    if (expected === 2) return assert.equal(result.stdout, '');
    return result.stdout;
  }
  const report = (rev, expected) => JSON.parse(output(rev, expected) ?? 'null');
  const run = (rev, expected) => report(rev, expected)?.conflicts;
  return { file, tree, dir, run, git, report, output };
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

test('baseline ignores old groups and reports a rename into a collision', t => {
  const { file, tree, run } = fixture(t);
  const common = [file('A'), file('a'), file('B')];
  const base = tree(...common, file('other'));
  const target = tree(...common, file('b'));
  assert.deepEqual(run(['--base', base, target], 1), [[
    { path: 'B', type: 'blob' }, { path: 'b', type: 'blob' }
  ]]);
  assert.deepEqual(run(['--base', target, base], 0), []);
});

test('expansion reports the full group, deletion and identical trees pass', t => {
  const { file, tree, run } = fixture(t);
  const pair = tree(file('Ab'), file('ab'));
  const triple = tree(file('AB'), file('Ab'), file('ab'));
  assert.deepEqual(run(['--base', pair, triple], 1), run(triple, 1));
  assert.deepEqual(run(['--base', triple, pair], 0), []);
  assert.deepEqual(run(['--base', pair, pair], 0), []);
  assert.deepEqual(run(['--base', pair, tree()], 0), []);
});

test('replacing one alias or changing its kind creates a new pair', t => {
  const { file, tree, dir, run } = fixture(t);
  const base = tree(file('Ab'), file('ab'));
  for (const entry of [file('AB'), dir('Ab', 'child')]) {
    const target = tree(entry, file('ab'));
    assert.deepEqual(run(['--base', base, target], 1), run(target, 1));
  }
});

test('default HEAD detects a new child conflict under existing directory aliases', t => {
  const { git, tree, dir, run } = fixture(t);
  const base = tree(dir('Src', 'x'), dir('src', 'y'));
  const target = tree(dir('Src', 'x'), dir('src', 'X'));
  const commit = git(['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    'commit-tree', target, '-m', 'fixture']);
  git(['update-ref', 'HEAD', commit]);
  assert.deepEqual(run(['--base', base], 1), [[
    { path: 'Src/x', type: 'blob' }, { path: 'src/X', type: 'blob' }
  ]]);
});

test('bad comparisons fail without emitting a report', t => {
  const { tree, run } = fixture(t);
  const valid = tree();
  for (const args of [['--base'], ['--base', 'missing', valid],
    ['--base', valid, 'missing'], ['--base', valid, '--base', valid, valid],
    ['--base=', valid], ['--base', valid, valid, valid]]) {
    run(args, 2);
  }
});

test('a missing subtree fails after Git emits a partial listing', t => {
  const { git, file, run } = fixture(t);
  const missing = '0'.repeat(git(['hash-object', '--stdin']).length - 1) + '1';
  const root = git(['mktree', '-z', '--missing'],
    file('A') + file('a') + '040000 tree ' + missing + '\tz\0');
  run(root, 2);
});

test('a compact first entry retains its type, spelling and group order', t => {
  const { file, dir, tree, run } = fixture(t);
  // Kelvin sign normalizes to K, long after lowercase k in Git byte order.
  const base = tree(dir('k', 'leaf'), file('xA'), file('xa'));
  const target = tree(dir('k', 'leaf'), file('xA'), file('xa'), file('\u212a'));
  const group = [{ path: 'k', type: 'tree' }, { path: '\u212a', type: 'blob' }];
  assert.deepEqual(run(target, 1), [
    group, [{ path: 'xA', type: 'blob' }, { path: 'xa', type: 'blob' }]
  ]);
  assert.deepEqual(run(['--base', base, target], 1), [group]);
});

test('a canonical blob can collide with a later normalized directory', t => {
  const { file, dir, tree, run } = fixture(t);
  const target = tree(file('k'), dir('\u212a', 'leaf'));
  assert.deepEqual(run(target, 1), [[
    { path: 'k', type: 'blob' }, { path: '\u212a', type: 'tree' }
  ]]);
});

test('staged audit works before the first commit and without a checkout', t => {
  const { git, dir, file, tree, run } = fixture(t);
  assert.deepEqual(run('--staged', 0), []);
  const pending = tree(dir('Notes', 'a'), dir('notes', 'b'), file('x'));
  git(['read-tree', pending]);
  const before = git(['ls-files', '--stage', '-z']);
  assert.deepEqual(run('--staged', 1), run(pending, 1));
  assert.equal(git(['ls-files', '--stage', '-z']), before);
  assert.throws(() => git(['rev-parse', '--verify', '--quiet', 'HEAD']));
});

test('staged comparison excludes old conflicts and honors staged deletions', t => {
  const { git, file, tree, run } = fixture(t);
  const base = tree(file('A'), file('a'), file('b'));
  const target = tree(file('A'), file('a'), file('B'), file('b'));
  git(['read-tree', target]);
  assert.deepEqual(run(['--staged', '--base', base], 1), [
    [{ path: 'B', type: 'blob' }, { path: 'b', type: 'blob' }]
  ]);
  git(['read-tree', base]);
  assert.deepEqual(run(['--base', target, '--staged'], 0), []);
});

test('unresolved index entries and ambiguous targets produce no JSON', t => {
  const { git, tree, run } = fixture(t);
  run(['--staged', tree()], 2);
  const hash = git(['hash-object', '-w', '--stdin'], 'unmerged');
  git(['update-index', '--index-info'], '100644 ' + hash + ' 2\tconflict\n');
  run('--staged', 2);
});

test('a scoped file retains parent collisions but excludes unrelated siblings', t => {
  const { dir, file, tree, run } = fixture(t);
  const target = tree(dir('Lib', 'one'), dir('lib', 'two'), file('LIBS'), file('libs'));
  assert.deepEqual(run(['--path', 'lib/ONE', target], 1), [[
    { path: 'Lib', type: 'tree' }, { path: 'lib', type: 'tree' }
  ]]);
});

test('matching respects component boundaries, Unicode and duplicate selections', t => {
  const { file, tree, run } = fixture(t);
  const target = tree(file('é'), file('e\u0301'), file('Docs'), file('docs'), file('doc'));
  assert.deepEqual(run(['--path', 'doc', target], 0), []);
  const selected = run(['--path', 'É', '--path', 'doc', '--path', 'é', target], 1);
  assert.deepEqual(selected, [[
    { path: 'e\u0301', type: 'blob' }, { path: 'é', type: 'blob' }
  ]]);
});

test('scoped staged comparisons allow new directories and exclude old aliases', t => {
  const { git, dir, file, tree, run } = fixture(t);
  const base = tree(file('X'), file('x'));
  const target = tree(file('X'), file('x'), dir('Src', 'A'), dir('src', 'a'));
  git(['read-tree', target]);
  const args = ['--staged', '--path', 'src/', '--path', 'X', '--base'];
  assert.deepEqual(run([...args, base], 1), run(['--path', 'src', target], 1));
  assert.equal(run(['--path', 'src', target], 1).length, 2);
  assert.deepEqual(run([...args, target], 0), []);
});

test('bad scopes fail instead of silently passing a typo', t => {
  const { tree, file, run } = fixture(t);
  const target = tree(file('valid'));
  for (const path of ['', '/', '/valid', 'C:/valid', '..', './valid', 'a//b', 'missing']) {
    run(['--path', 'valid', '--path', path, target], 2);
  }
});

test('Windows checks are opt-in and recognize device stems and superscripts', t => {
  const { file, tree, report } = fixture(t);
  const names = ['AUX', 'COM9.log', 'Lpt¹', 'con.tar.gz', 'nul', 'prn.txt'];
  const target = tree(...names.map(file), file('COM10'), file('auxiliary'), file('.con'));
  assert.deepEqual(report(target, 0), { conflicts: [] });
  assert.deepEqual(report(['--windows', target], 1), {
    conflicts: [],
    invalidNames: names.map(path => ({ path, type: 'blob', reasons: ['reserved-device'] }))
  });
});

test('Windows findings preserve control characters and combine reasons', t => {
  const { file, tree, report } = fixture(t);
  const target = tree(file('a\tb'), file('bad?.'), file('trailing '));
  assert.deepEqual(report(['--windows', target], 1).invalidNames, [
    { path: 'a\tb', type: 'blob', reasons: ['forbidden-character'] },
    { path: 'bad?.', type: 'blob', reasons: ['forbidden-character', 'trailing-dot-or-space'] },
    { path: 'trailing ', type: 'blob', reasons: ['trailing-dot-or-space'] }
  ]);
});

test('a scoped Windows audit reports an invalid parent once', t => {
  const { dir, file, tree, report } = fixture(t);
  const target = tree(dir('NUL', 'valid'), file('CON'));
  assert.deepEqual(report(['--windows', '--path', 'nul/valid', target], 1).invalidNames,
    [{ path: 'NUL', type: 'tree', reasons: ['reserved-device'] }]);
});

test('Windows baseline tracks type changes independently of collisions', t => {
  const { dir, file, tree, report } = fixture(t);
  const base = tree(file('NUL'), file('AUX'));
  const target = tree(dir('NUL', 'ok'), file('AUX'), file('aux'));
  const result = report(['--windows', '--base', base, target], 1);
  assert.deepEqual(result.invalidNames.map(x => x.path), ['NUL', 'aux']);
  assert.deepEqual(result.conflicts[0].map(x => x.path), ['AUX', 'aux']);
  assert.deepEqual(report(['--windows', '--base', target, target], 0),
    { conflicts: [], invalidNames: [] });
});

test('Windows mode accepts a clean staged tree', t => {
  const { git, tree, file, report } = fixture(t);
  git(['read-tree', tree(file('console.txt'))]);
  assert.deepEqual(report(['--staged', '--windows'], 0), { conflicts: [], invalidNames: [] });
});

test('terminal reports group collisions and explain Windows findings', t => {
  const { output, tree, file } = fixture(t);
  const root = tree(file('A'), file('a'), file('bad?.'));
  assert.equal(output(['--format=text', '--windows', root], 1),
    'Collision 1\n  blob  "A"\n  blob  "a"\nInvalid Windows names\n' +
    '  "bad?." — forbidden character, trailing dot or space\n\n2 findings.\n');
  assert.equal(output(['--format=json', root], 1), output(root, 1));
});

test('text escapes terminal controls and distinguishes clean baselines', t => {
  const { output, tree, file, run } = fixture(t);
  const root = tree(file('A\n\x1b\u202e'), file('a\n\x1b\u202e'));
  assert.match(output(['--format=text', root], 1), /A\\n\\u001b\\u202e/);
  assert.equal(output(['--format=text', '--base', root, root], 0), 'No new findings.\n');
  assert.equal(output(['--format=text', '--staged'], 0), 'No findings.\n');
  run(['--format=html', root], 2);
  run(['--format=text', '--format=json', root], 2);
});

test('exclusions remove normalized aliases and descendants but keep adjacent names', t => {
  const { tree, dir, file, report } = fixture(t);
  const target = tree(dir('Build', 'NUL'), dir('build', 'nul'), file('AUX'), dir('builder', 'CON'));
  assert.deepEqual(report(['--windows', '--exclude', 'BUILD/', '--exclude', 'aux', target], 1), {
    conflicts: [],
    invalidNames: [{ path: 'builder/CON', type: 'blob', reasons: ['reserved-device'] }]
  });
});

test('staged exclusions compose with positive scopes and a baseline', t => {
  const { tree, dir, git, output } = fixture(t);
  const old = [dir('src', 'a'), dir('Src', 'b')];
  const base = tree(...old);
  git(['read-tree', tree(...old, dir('SRC', 'c'), dir('other', 'x'), dir('Other', 'y'))]);
  const args = ['--format', 'text', '--base', base, '--staged', '--path', 'src'];
  assert.match(output([...args, '--exclude', 'src/a'], 1), /"SRC"/);
  assert.match(output(['--staged', '--base', base, '--exclude', 'src', '--exclude', 'other',
    '--format', 'text'], 0), /No new findings/);
});

test('exclusions reject ambiguous scopes and invalid roots but tolerate absent paths', t => {
  const { tree, file, run } = fixture(t);
  const target = tree(file('x'));
  for (const bad of ['', '../x', '/src', 'a//b', 'C:/tmp']) {
    run(['--exclude', bad, target], 2);
  }
  run(['--exclude', 'X', '--path', 'x', target], 2);
  run(['--exclude', 'src', '--path', 'Src/lib', target], 2);
  assert.deepEqual(run(['--exclude', 'missing', target], 0), []);
});
