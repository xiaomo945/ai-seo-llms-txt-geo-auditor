'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  BADGES_HUB_URL,
  TRACK_A_ORIGIN,
  buildOfflineBadgeFallback,
  runLiveApiGeoAudit,
  sanitizeDomain,
  scanDirectoryForGeoFiles,
} = require('./auditor');

const ACTION_FAST49_URL = `${TRACK_A_ORIGIN}/submit/?utm_content=fast49&utm_source=github_action&utm_medium=ci_summary&utm_campaign=geo_auditor#subBriefBuilder`;
const ACTION_FEATURED199_URL = `${TRACK_A_ORIGIN}/submit/?utm_content=spot199&utm_source=github_action&utm_medium=ci_summary&utm_campaign=geo_auditor#subBriefBuilder`;

function buildJobSummaryMarkdown({ localAudit, liveAudit = null, domain = '', badgeEmbed }) {
  const c = localAudit.checks;
  const lines = [
    `## AI SEO, llms.txt & GEO Audit Report`,
    '',
    `- **Local GEO Score**: **${localAudit.score}/100 (Grade ${localAudit.grade})**`,
    `- **Scanned Files**: ${localAudit.scannedFiles.length > 0 ? localAudit.scannedFiles.map((f) => `\`${f}\``).join(', ') : '_none found in target-dir_'}`,
  ];

  if (liveAudit) {
    lines.push(`- **Live Crawl Check (\`api.useaitools.me\`)**: **${liveAudit.score}/100 (Grade ${liveAudit.grade})** for \`${liveAudit.domain}\``);
  }

  lines.push(
    '',
    '| GEO Pillar | Score | Max |',
    '| :--- | :---: | :---: |',
    `| \`/llms.txt\` Readiness | ${c.llmsTxt.score} | ${c.llmsTxt.max} |`,
    `| \`/llms-full.txt\` Deep Context | ${c.llmsFullTxt.score} | ${c.llmsFullTxt.max} |`,
    `| \`JSON-LD @graph\` & Schema | ${c.jsonLdGraph.score} | ${c.jsonLdGraph.max} |`,
    `| Public SSR Pricing | ${c.pricingSsr.score} | ${c.pricingSsr.max} |`,
    `| \`robots.txt\` AI Crawlers | ${c.robotsTxt.score} | ${c.robotsTxt.max} |`,
    '',
  );

  if (localAudit.findings.length > 0) {
    lines.push('### Findings & Fixes', '');
    for (const f of localAudit.findings.slice(0, 20)) {
      lines.push(`- **[${f.severity}] \`${f.code}\`** (\`${f.target}\` L${f.line}): ${f.detail}`);
    }
    lines.push('');
  } else {
    lines.push('### Status', '', '- All 5 GEO pillars passed local checks (100/100).', '');
  }

  const badgeDomainLabel = domain || 'your-domain.com';
  const badgeCustomUrl = domain ? `${BADGES_HUB_URL}?domain=${encodeURIComponent(domain)}` : BADGES_HUB_URL;

  lines.push(
    '### Verified GEO Badge & AI Directory Fast-Track (UseAITools.me)',
    '',
    `- **Live SVG Badge URL**: \`${badgeEmbed.badgeUrl}\``,
    `- **Customize Badge Theme**: [UseAITools.me Badge Generator](${badgeCustomUrl})`,
    '- **Markdown Embed (`README.md`)**:',
    '```markdown',
    badgeEmbed.snippets.markdown,
    '```',
    '- **HTML Embed (Homepage Footer / Pricing)**:',
    '```html',
    badgeEmbed.snippets.html,
    '```',
    `- **Optional directory promotion (no guaranteed approval or indexing)** [Fast-Track Review ($49)](${ACTION_FAST49_URL}) | [Same-Day Spotlight Launch ($199/30d)](${ACTION_FEATURED199_URL})`,
    '',
  );

  if (!domain) {
    lines.push(`_Tip: Pass \`domain: '${badgeDomainLabel}'\` in your workflow step to bind the SVG badge directly to your production domain._`, '');
  }

  return lines.join('\n');
}

function writeGithubOutputs(outputFilePath, values) {
  if (!outputFilePath) return;
  const lines = Object.entries(values).map(([k, v]) => `${k}=${String(v ?? '').replace(/\r?\n/g, ' ')}`);
  fs.appendFileSync(outputFilePath, lines.join('\n') + '\n', 'utf8');
}

async function runAction({
  targetDir = '.',
  domainInput = '',
  liveCheck = false,
  minScore = 0,
  failOnCritical = false,
  stepSummaryPath = process.env.GITHUB_STEP_SUMMARY || '',
  githubOutputPath = process.env.GITHUB_OUTPUT || '',
  fetchImpl = fetch,
} = {}) {
  const resolvedDir = path.resolve(String(targetDir || '.'));
  const localAudit = scanDirectoryForGeoFiles(resolvedDir);
  const domain = sanitizeDomain(domainInput) || localAudit.guessedDomain || '';

  let liveAudit = null;
  if (liveCheck && domain) {
    try {
      liveAudit = await runLiveApiGeoAudit(domain, fetchImpl);
    } catch (err) {
      console.warn(`[WARN] Live api.useaitools.me audit skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const badgeEmbed = buildOfflineBadgeFallback({
    domain: domain || 'useaitools.me',
    theme: 'dark',
    style: 'pill',
  });

  const summaryMd = buildJobSummaryMarkdown({ localAudit, liveAudit, domain, badgeEmbed });
  if (stepSummaryPath) {
    fs.appendFileSync(stepSummaryPath, summaryMd + '\n', 'utf8');
  }

  writeGithubOutputs(githubOutputPath, {
    score: localAudit.score,
    grade: localAudit.grade,
    badge_url: badgeEmbed.badgeUrl,
    findings_count: localAudit.findings.length,
  });

  console.log(`AI SEO & GEO Score: ${localAudit.score}/100 (Grade ${localAudit.grade}) | Findings: ${localAudit.findings.length}`);
  console.log(`Verified GEO Badge URL: ${badgeEmbed.badgeUrl}`);
  console.log(`Fast-Track Review (24–48h) ($49): ${ACTION_FAST49_URL}`);

  const minNum = Number(minScore) || 0;
  const failedScore = minNum > 0 && localAudit.score < minNum;
  const failedCritical = Boolean(failOnCritical) && localAudit.metrics.criticalCount > 0;
  const ok = !failedScore && !failedCritical;

  return {
    ok,
    localAudit,
    liveAudit,
    domain,
    badgeEmbed,
    summaryMd,
  };
}

if (require.main === module) {
  const isTrue = (v) => String(v || '').trim().toLowerCase() === 'true';
  runAction({
    targetDir: process.env.INPUT_TARGET_DIR || '.',
    domainInput: process.env.INPUT_DOMAIN || '',
    liveCheck: isTrue(process.env.INPUT_LIVE_CHECK),
    minScore: Number(process.env.INPUT_MIN_SCORE || '0'),
    failOnCritical: isTrue(process.env.INPUT_FAIL_ON_CRITICAL),
  })
    .then((res) => {
      if (!res.ok) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}

module.exports = {
  ACTION_FAST49_URL,
  ACTION_FEATURED199_URL,
  buildJobSummaryMarkdown,
  runAction,
  writeGithubOutputs,
};
