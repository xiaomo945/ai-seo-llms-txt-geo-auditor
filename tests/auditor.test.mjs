import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import auditor from '../src/auditor.js';
import actionMod from '../src/action.js';

const { ACTION_FAST49_URL, runAction } = actionMod;

const {
  SUBMIT_FAST49_URL,
  auditHtmlOrSchemaContent,
  auditLlmsFullContent,
  auditLlmsTxtContent,
  auditRobotsTxtContent,
  auditWorkspaceFiles,
  buildStarterLlmsTxt,
  fetchBadgeEmbedSnippets,
  runLiveApiGeoAudit,
  sanitizeDomain,
} = auditor;

test('sanitizeDomain normalizes public domains and blocks localhost/private IPs', () => {
  assert.equal(sanitizeDomain('https://Acme.AI/pricing'), 'acme.ai');
  assert.equal(sanitizeDomain('http://localhost:3000'), '');
  assert.equal(sanitizeDomain('127.0.0.1'), '');
  assert.equal(sanitizeDomain('192.168.1.5'), '');
});

test('auditLlmsTxtContent and buildStarterLlmsTxt achieve >= 90% on starter template', () => {
  const starter = buildStarterLlmsTxt({
    projectName: 'Acme AI',
    origin: 'https://acme.ai',
    summary: 'Acme AI automates enterprise invoice compliance with transparent pricing.',
  });
  const res = auditLlmsTxtContent(starter, 'llms.txt');
  assert.equal(res.score, 30);
  assert.equal(res.hasH1, true);
  assert.equal(res.linkCount, 4);

  const soft404 = auditLlmsTxtContent('<!DOCTYPE html><html><body>404</body></html>', 'llms.txt');
  assert.equal(soft404.score, 0);
  assert.equal(soft404.findings[0].code, 'LLMS_TXT_HTML_SOFT404');
});

test('auditRobotsTxtContent catches Disallow: / blockers on AI crawlers', () => {
  const blocked = auditRobotsTxtContent('User-agent: GPTBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n', 'robots.txt');
  assert.equal(blocked.score, 0);
  assert.deepEqual(blocked.blockedCrawlers, ['GPTBot']);
  assert.equal(blocked.findings[0].code, 'AI_BOT_BLOCKED');

  const clean = auditRobotsTxtContent(
    'User-agent: GPTBot\nAllow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n',
    'robots.txt',
  );
  assert.equal(clean.score, 10);
});

test('auditHtmlOrSchemaContent scores JSON-LD @graph + explicit SSR pricing', () => {
  const html = `<!doctype html><html><head>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"SoftwareApplication","name":"Acme","offers":{"@type":"Offer","price":"49"}}]}</script>
  </head><body><h1>Acme</h1><p>Starter $49/mo · Pro $199/mo</p></body></html>`;
  const res = auditHtmlOrSchemaContent(html, 'index.html');
  assert.equal(res.schemaScore, 25);
  assert.equal(res.pricingScore, 15);
  assert.equal(res.findings.length, 0);
});

test('auditWorkspaceFiles aggregates 100/100 score and guesses domain from package.json', () => {
  const files = new Map();
  files.set('package.json', JSON.stringify({ name: 'acme', homepage: 'https://acme.ai' }));
  files.set(
    'llms.txt',
    buildStarterLlmsTxt({
      projectName: 'Acme AI',
      origin: 'https://acme.ai',
      summary: 'Acme AI delivers deterministic B2B workflow automation for finance teams.',
    }),
  );
  files.set('llms-full.txt', '# Acme AI Full Docs\n' + 'Detailed architecture and pricing benchmarks. '.repeat(8));
  files.set('robots.txt', 'User-agent: GPTBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n');
  files.set(
    'index.html',
    '<html><script type="application/ld+json">{"@graph":[{"@type":"SoftwareApplication"}]}</script><body><p>$49/mo Pro</p></body></html>',
  );

  const res = auditWorkspaceFiles(files);
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A');
  assert.equal(res.guessedDomain, 'acme.ai');
  assert.equal(auditLlmsFullContent(files.get('llms-full.txt')).score, 20);
});

test('runLiveApiGeoAudit and fetchBadgeEmbedSnippets integrate api.useaitools.me with offline fallback', async () => {
  const mockFetch = async (url) => {
    if (String(url).includes('/v1/public/geo-quick-check')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, domain: 'acme.ai', score: 62, grade: 'C' }),
      };
    }
    throw new Error('network offline');
  };

  const live = await runLiveApiGeoAudit('https://acme.ai', mockFetch);
  assert.equal(live.score, 62);
  assert.equal(live.grade, 'C');

  const embed = await fetchBadgeEmbedSnippets({ domain: 'acme.ai', theme: 'dark', style: 'pill' }, mockFetch);
  assert.match(embed.snippets.markdown, /https:\/\/api\.useaitools\.me\/v1\/badge\/geo\/acme\.ai\.svg/);
  assert.match(embed.snippets.html, /https:\/\/useaitools\.me\/audit\/\?d=acme\.ai/);
  assert.equal(
    SUBMIT_FAST49_URL,
    'https://useaitools.me/submit/?tier=fast49&utm_source=openvsx&utm_medium=ide_ext&utm_campaign=geo_auditor',
  );
});

test('GitHub Action runner writes Job Summary, outputs, badge URL, and Track A fast49 CTA', async () => {
  fs.mkdirSync('E:\\Temp', { recursive: true });
  const tmpDir = fs.mkdtempSync('E:\\Temp\\geo-action-');
  try {
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'acme', homepage: 'https://acme.ai' }));
    fs.writeFileSync(path.join(tmpDir, 'robots.txt'), 'User-agent: GPTBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n');
    const summaryPath = path.join(tmpDir, 'summary.md');
    const outputPath = path.join(tmpDir, 'output.txt');

    const res = await runAction({
      targetDir: tmpDir,
      minScore: 0,
      stepSummaryPath: summaryPath,
      githubOutputPath: outputPath,
    });

    assert.equal(res.ok, true);
    assert.equal(res.domain, 'acme.ai');
    const summary = fs.readFileSync(summaryPath, 'utf8');
    const outputs = fs.readFileSync(outputPath, 'utf8');
    assert.match(summary, /https:\/\/api\.useaitools\.me\/v1\/badge\/geo\/acme\.ai\.svg/);
    assert.match(summary, /https:\/\/useaitools\.me\/submit\/\?tier=fast49&utm_source=github_action/);
    assert.match(outputs, /score=\d+/);
    assert.match(outputs, /badge_url=https:\/\/api\.useaitools\.me\/v1\/badge\/geo\/acme\.ai\.svg/);
    assert.equal(ACTION_FAST49_URL, 'https://useaitools.me/submit/?tier=fast49&utm_source=github_action&utm_medium=ci_summary&utm_campaign=geo_auditor');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('strict Track A compliance across package, action.yml, and source files', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const banned = [
    new RegExp(['tryouraitools', 'com'].join('\\.'), 'i'),
    new RegExp(['creem', 'io'].join('\\.'), 'i'),
    new RegExp(['workers', 'dev'].join('\\.'), 'i'),
    new RegExp(['gmail', 'com'].join('\\.'), 'i'),
    new RegExp(['per', 'manent'].join('') + '|' + ['life', 'time'].join('') + '|' + ['for', 'ever'].join('') + '|' + ['per', 'petual'].join(''), 'i'),
    new RegExp(['u', 'sdt'].join('') + '|' + ['trc', '20'].join('') + '|' + ['erc', '20'].join(''), 'i'),
    /\u2014/,
  ];

  const files = [
    'package.json',
    'action.yml',
    'README.md',
    'CHANGELOG.md',
    'src/auditor.js',
    'src/extension.js',
    'src/action.js',
    'tests/auditor.test.mjs',
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const rx of banned) {
      assert.equal(rx.test(content), false, `Compliance violation (${rx}) in ${rel}`);
    }
  }
});

test('Directory links select the advertised submit tier and retain attribution', () => {
  for (const [raw,tier,source] of [
    [auditor.SUBMIT_FEATURED199_URL,'spot199','openvsx'],
    [actionMod.ACTION_FEATURED199_URL,'spot199','github_action'],
    [SUBMIT_FAST49_URL,'fast49','openvsx'],
    [ACTION_FAST49_URL,'fast49','github_action'],
  ]) {
    const u = new URL(raw);
    assert.equal(u.origin + u.pathname, 'https://useaitools.me/submit/');
    assert.deepEqual(u.searchParams.getAll('tier'), [tier]);
    assert.equal(u.searchParams.get('utm_source'), source);
  }
  const readme = fs.readFileSync(new URL('../README.md',import.meta.url),'utf8');
  assert.match(readme,/submit\/\?tier=spot199&/);
  for (const file of ['README.md','src/action.js','src/extension.js','package.json']) {
    const text = fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
    assert.doesNotMatch(text,/tier=featured199|Fast-Track Fix|Get Indexed in|48h Indexing|Custom GEO Pack|newsletter feature|fastTrackAction/i);
  }
});
