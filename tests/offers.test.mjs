import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import auditor from '../src/auditor.js';
import action from '../src/action.js';

const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
test('Quick Fix offers no paid submission for any diagnostic', () => {
  const vscode = { TreeItem: class {}, CodeAction: class {}, CodeActionKind: { QuickFix: 'quickfix' } };
  const ctx = { module: {}, require: name => name === 'vscode' ? vscode : {} };
  const provider = vm.runInNewContext(read('src/extension.js') + '\ncreateQuickFixProvider()', ctx);
  const commands = source => Array.from(provider.provideCodeActions(null, null, { diagnostics: [{source}] }), a => a.command.command);
  assert.deepEqual(commands('Other extension'), []);
  assert.deepEqual(commands('AI SEO & GEO Auditor'), [
    'aiSeoGeoAuditor.generateLlmsStarter', 'aiSeoGeoAuditor.runLiveAudit',
  ]);
});

test('IDE, documentation and CI preserve the two distinct submission intents', () => {
  const docs = Array.from(read('README.md').matchAll(/https:\/\/useaitools\.me\/submit\/\?[^)]+/g), m => m[0]);
  assert.equal(docs.length, 2);
  for (const [fast, spotlight, medium] of [
    [auditor.SUBMIT_FAST49_URL, auditor.SUBMIT_FEATURED199_URL, 'ide_ext'],
    [action.ACTION_FAST49_URL, action.ACTION_FEATURED199_URL, 'ci_summary'],
    [...docs, 'readme'],
  ]) {
    for (const [href, intent] of [[fast,'fast49'], [spotlight,'spot199']]) {
      const url = new URL(href);
      assert.equal(url.origin + url.pathname, 'https://useaitools.me/submit/');
      assert.equal(url.searchParams.get('utm_content'), intent);
      assert.equal(url.searchParams.get('utm_medium'), medium);
      assert.equal(url.searchParams.has('tier'), false);
      assert.equal(url.hash, '#subBriefBuilder');
      assert.equal(url.searchParams.get('utm_source'), medium === 'ci_summary' ? 'github_action' : 'geo_auditor');
    }
  }
});

test('Commercial copy excludes unsupported ranking, engineering and indexing promises', () => {
  for (const file of ['package.json','README.md','src/extension.js','src/action.js']) {
    assert.doesNotMatch(read(file), /48h (directory approval|indexing)|#1 category|custom (geo|llms\.txt)|get indexed in|fast-track fix|week leaderboard/i, file);
  }
});
