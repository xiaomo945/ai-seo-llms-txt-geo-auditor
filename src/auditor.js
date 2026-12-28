'use strict';

const fs = require('node:fs');
const path = require('node:path');

const TRACK_A_ORIGIN = 'https://useaitools.me';
const API_ORIGIN = 'https://api.useaitools.me';
const SUBMIT_FAST49_URL = `${TRACK_A_ORIGIN}/submit/?utm_content=fast49&utm_source=geo_auditor&utm_medium=ide_ext&utm_campaign=geo_auditor#subBriefBuilder`;
const SUBMIT_FEATURED199_URL = `${TRACK_A_ORIGIN}/submit/?utm_content=spot199&utm_source=geo_auditor&utm_medium=ide_ext&utm_campaign=geo_auditor#subBriefBuilder`;
const ADVERTISE_SPRINT_URL = `${TRACK_A_ORIGIN}/advertise/?utm_source=openvsx&utm_medium=ide_ext&utm_campaign=geo_auditor`;
const BADGES_HUB_URL = `${TRACK_A_ORIGIN}/badges/`;
const LEADERBOARD_URL = `${TRACK_A_ORIGIN}/leaderboard/`;
const AUDIT_HUB_URL = `${TRACK_A_ORIGIN}/audit/`;

const AI_CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot'];

function sanitizeDomain(raw) {
  let clean = String(raw || '').trim().toLowerCase();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) {
    try {
      clean = new URL(clean).hostname.toLowerCase();
    } catch {
      return '';
    }
  } else {
    clean = clean.split('/')[0].split('?')[0].split('#')[0].split(':')[0].trim();
  }
  if (!clean || clean.length > 253 || !clean.includes('.')) return '';
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(clean)) {
    return '';
  }
  if (!/^[a-z0-9.-]+$/.test(clean) || clean.startsWith('.') || clean.endsWith('.') || clean.includes('..')) {
    return '';
  }
  return clean;
}

function gradeForScore(score) {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 55) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

function isHtmlSoft404(text) {
  const s = String(text || '').trim().slice(0, 600).toLowerCase();
  return s.startsWith('<!doctype html') || s.startsWith('<html') || /<head[\s>]/i.test(s);
}

function auditLlmsTxtContent(raw, filePath = 'llms.txt') {
  const findings = [];
  const text = String(raw || '').replace(/\r\n/g, '\n');
  if (!text.trim()) {
    findings.push({
      severity: 'HIGH',
      code: 'LLMS_TXT_EMPTY',
      target: 'llms.txt',
      line: 1,
      detail: 'llms.txt is empty. Add a "# Project Name" H1, "> summary", "## Docs" sections, and >=3 HTTPS Markdown links.',
      filePath,
    });
    return { score: 0, maxScore: 30, present: false, hasH1: false, linkCount: 0, findings };
  }

  if (isHtmlSoft404(text)) {
    findings.push({
      severity: 'CRITICAL',
      code: 'LLMS_TXT_HTML_SOFT404',
      target: 'llms.txt',
      line: 1,
      detail: 'llms.txt contains HTML tags instead of plain-text Markdown (-30 pts).',
      filePath,
    });
    return { score: 0, maxScore: 30, present: false, hasH1: false, linkCount: 0, findings };
  }

  const lines = text.split('\n');
  const firstNonEmptyIdx = lines.findIndex((l) => l.trim().length > 0);
  let h1Count = 0;
  let h1Title = '';
  let firstH1Idx = -1;
  let summaryText = '';
  let firstSummaryIdx = -1;
  let h2Count = 0;
  let validLinks = 0;
  let descriptiveLinks = 0;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.trim();
    if (!line) return;

    if (/^#\s+/.test(line)) {
      h1Count += 1;
      if (!h1Title) {
        h1Title = line.replace(/^#\s+/, '').trim();
        firstH1Idx = idx;
      }
    } else if (/^>\s+/.test(line)) {
      if (!summaryText) {
        summaryText = line.replace(/^>\s+/, '').trim();
        firstSummaryIdx = idx;
      }
    } else if (/^##\s+/.test(line)) {
      h2Count += 1;
    } else if (/^[-*]\s+/.test(line)) {
      const m = line.match(/^[-*]\s+\[([^\]]+)\]\(([^)\s]+)\)(?::\s*(.*))?$/);
      if (m) {
        validLinks += 1;
        if (/^http:\/\//i.test(m[2])) {
          findings.push({
            severity: 'WARN',
            code: 'LLMS_INSECURE_HTTP_LINK',
            target: m[2],
            line: lineNum,
            detail: 'Use https:// URLs in llms.txt so AI citation agents treat links as canonical.',
            filePath,
          });
        }
        if ((m[3] || '').trim().length >= 6) {
          descriptiveLinks += 1;
        }
      } else {
        findings.push({
          severity: 'WARN',
          code: 'LLMS_MALFORMED_LINK',
          target: line.slice(0, 48),
          line: lineNum,
          detail: 'Use standard "- [Page Title](https://domain.com/path): short summary" format.',
          filePath,
        });
      }
    }
  });

  const hasSingleH1First = h1Count === 1 && firstH1Idx === firstNonEmptyIdx;
  const hasBlockquote = Boolean(summaryText) && firstSummaryIdx > firstH1Idx && summaryText.length >= 25;
  const hasDescriptions = validLinks > 0 && descriptiveLinks >= Math.ceil(validLinks * 0.6);

  if (!hasSingleH1First) {
    findings.push({
      severity: 'HIGH',
      code: 'LLMS_MISSING_H1',
      target: 'llms.txt',
      line: 1,
      detail: 'Start llms.txt with a single "# Product Name" H1 header on line 1.',
      filePath,
    });
  }
  if (!hasBlockquote) {
    findings.push({
      severity: 'WARN',
      code: 'LLMS_MISSING_SUMMARY',
      target: 'llms.txt',
      line: Math.max(1, firstH1Idx + 2),
      detail: 'Add a "> concise product summary (>=25 chars)" blockquote directly below H1.',
      filePath,
    });
  }
  if (h2Count === 0) {
    findings.push({
      severity: 'WARN',
      code: 'LLMS_MISSING_H2_SECTIONS',
      target: 'llms.txt',
      line: 1,
      detail: 'Group links under "## Docs", "## Pricing", or "## API" H2 headings.',
      filePath,
    });
  }
  if (validLinks < 3) {
    findings.push({
      severity: 'HIGH',
      code: 'LLMS_TOO_FEW_LINKS',
      target: 'llms.txt',
      line: 1,
      detail: `Only ${validLinks} valid Markdown link(s) found; include at least 3 canonical URLs (Docs, Pricing, Changelog/API).`,
      filePath,
    });
  } else if (!hasDescriptions) {
    findings.push({
      severity: 'WARN',
      code: 'LLMS_LOW_LINK_CONTEXT',
      target: 'llms.txt',
      line: 1,
      detail: 'Add ": concise explanation" after >=60% of Markdown links to boost LLM retrieval precision.',
      filePath,
    });
  }

  let score = 0;
  if (hasSingleH1First) score += 8;
  else if (h1Title) score += 4;
  if (hasBlockquote) score += 6;
  if (h2Count >= 1) score += 4;
  if (validLinks >= 3) score += 8;
  else if (validLinks >= 1) score += 4;
  if (hasDescriptions) score += 4;

  return {
    score: Math.min(30, score),
    maxScore: 30,
    present: true,
    hasH1: hasSingleH1First,
    h2Count,
    linkCount: validLinks,
    findings,
  };
}

function auditLlmsFullContent(raw, filePath = 'llms-full.txt') {
  const findings = [];
  const text = String(raw || '').trim();
  if (!text) {
    findings.push({
      severity: 'HIGH',
      code: 'LLMS_FULL_EMPTY',
      target: 'llms-full.txt',
      line: 1,
      detail: 'llms-full.txt is empty. Include full markdown documentation & pricing facts for deep AI citations.',
      filePath,
    });
    return { score: 0, maxScore: 20, present: false, findings };
  }
  if (isHtmlSoft404(text)) {
    findings.push({
      severity: 'CRITICAL',
      code: 'LLMS_FULL_HTML_SOFT404',
      target: 'llms-full.txt',
      line: 1,
      detail: 'llms-full.txt contains HTML instead of plain Markdown context (-20 pts).',
      filePath,
    });
    return { score: 0, maxScore: 20, present: false, findings };
  }
  if (text.length < 200) {
    findings.push({
      severity: 'WARN',
      code: 'LLMS_FULL_THIN',
      target: 'llms-full.txt',
      line: 1,
      detail: `llms-full.txt is only ${text.length} chars; expand to >=200 chars with product specs & pricing tables.`,
      filePath,
    });
    return { score: 10, maxScore: 20, present: true, findings };
  }
  return { score: 20, maxScore: 20, present: true, findings };
}

function auditRobotsTxtContent(raw, filePath = 'robots.txt') {
  const findings = [];
  const text = String(raw || '').replace(/\r\n/g, '\n');
  if (!text.trim()) {
    findings.push({
      severity: 'HIGH',
      code: 'ROBOTS_EMPTY',
      target: 'robots.txt',
      line: 1,
      detail: 'robots.txt is empty. Add explicit Allow: / directives for GPTBot, OAI-SearchBot, PerplexityBot, and ClaudeBot.',
      filePath,
    });
    return { score: 0, maxScore: 10, explicitAllowed: [], blockedCrawlers: [], findings };
  }

  const lines = text.split('\n');
  let activeAgents = [];
  const blocked = new Map();
  const allowed = new Set();

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const clean = rawLine.replace(/#.*$/, '').trim();
    if (!clean) {
      activeAgents = [];
      return;
    }
    const uaMatch = clean.match(/^User-agent:\s*(.+)$/i);
    if (uaMatch) {
      activeAgents.push(uaMatch[1].trim());
      return;
    }
    const disMatch = clean.match(/^Disallow:\s*(.*)$/i);
    if (disMatch) {
      const rulePath = disMatch[1].trim();
      if (rulePath === '/') {
        for (const ua of activeAgents) {
          if (ua === '*') {
            for (const bot of AI_CRAWLERS) {
              if (!blocked.has(bot)) blocked.set(bot, lineNum);
            }
          } else {
            const matchedBot = AI_CRAWLERS.find((b) => b.toLowerCase() === ua.toLowerCase());
            if (matchedBot) blocked.set(matchedBot, lineNum);
          }
        }
      }
      return;
    }
    const allowMatch = clean.match(/^Allow:\s*(.*)$/i);
    if (allowMatch) {
      const rulePath = allowMatch[1].trim();
      if (rulePath === '/' || rulePath === '') {
        for (const ua of activeAgents) {
          const matchedBot = AI_CRAWLERS.find((b) => b.toLowerCase() === ua.toLowerCase());
          if (matchedBot) {
            allowed.add(matchedBot);
            blocked.delete(matchedBot);
          }
        }
      }
    }
  });

  for (const [bot, lineNum] of blocked.entries()) {
    findings.push({
      severity: 'CRITICAL',
      code: 'AI_BOT_BLOCKED',
      target: bot,
      line: lineNum,
      detail: `${bot} is blocked by Disallow: / on line ${lineNum}. Add "User-agent: ${bot}" with "Allow: /".`,
      filePath,
    });
  }

  const explicitAllowed = Array.from(allowed);
  const blockedCrawlers = Array.from(blocked.keys());

  let score = 0;
  if (blockedCrawlers.length > 0) {
    score = 0;
  } else if (explicitAllowed.length >= 2) {
    score = 10;
  } else if (explicitAllowed.length === 1) {
    score = 7;
    findings.push({
      severity: 'WARN',
      code: 'ROBOTS_PARTIAL_AI_ALLOW',
      target: 'robots.txt',
      line: 1,
      detail: `Only ${explicitAllowed[0]} is explicitly allowed; add GPTBot, OAI-SearchBot, and PerplexityBot.`,
      filePath,
    });
  } else {
    score = 4;
    findings.push({
      severity: 'WARN',
      code: 'ROBOTS_NO_EXPLICIT_AI_ALLOW',
      target: 'robots.txt',
      line: 1,
      detail: 'Add explicit Allow: / directives for GPTBot, OAI-SearchBot, PerplexityBot, and ClaudeBot.',
      filePath,
    });
  }

  return { score, maxScore: 10, explicitAllowed, blockedCrawlers, findings };
}

function auditHtmlOrSchemaContent(raw, filePath = 'index.html') {
  const findings = [];
  const text = String(raw || '');
  const lines = text.split(/\r?\n/);

  const ldMatches = [...text.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let hasGraph = false;
  let hasEntity = false;
  let hasValidJsonLd = false;

  for (const m of ldMatches) {
    const snippet = m[1] || '';
    try {
      const parsed = JSON.parse(snippet);
      hasValidJsonLd = true;
      const serialized = JSON.stringify(parsed);
      if (parsed && Array.isArray(parsed['@graph'])) hasGraph = true;
      if (/"@type"\s*:\s*"?(?:SoftwareApplication|WebApplication|Organization|Product|FAQPage)/i.test(serialized)) {
        hasEntity = true;
      }
    } catch {
      const idx = text.slice(0, m.index || 0).split(/\r?\n/).length;
      findings.push({
        severity: 'HIGH',
        code: 'JSONLD_PARSE_ERROR',
        target: path.basename(filePath),
        line: idx,
        detail: 'Malformed JSON-LD script block detected; fix JSON syntax so AI engines parse your entity graph.',
        filePath,
      });
    }
  }

  // Fallback check for JSX/Astro dynamic JSON-LD templates
  if (!hasValidJsonLd && /application\/ld\+json/i.test(text)) {
    hasValidJsonLd = true;
    if (/@graph/i.test(text)) hasGraph = true;
    if (/SoftwareApplication|WebApplication|Organization|Product|FAQPage/i.test(text)) hasEntity = true;
  }

  let schemaScore = 0;
  if (hasGraph && hasEntity) {
    schemaScore = 25;
  } else if (hasValidJsonLd) {
    schemaScore = 15;
    const ldLine = Math.max(1, lines.findIndex((l) => /ld\+json/i.test(l)) + 1);
    findings.push({
      severity: 'WARN',
      code: 'JSONLD_MISSING_GRAPH_ENTITY',
      target: path.basename(filePath),
      line: ldLine,
      detail: 'Upgrade JSON-LD to include "@graph" combining SoftwareApplication + Organization + Offer schema (+10 pts).',
      filePath,
    });
  } else {
    findings.push({
      severity: 'HIGH',
      code: 'JSONLD_MISSING',
      target: path.basename(filePath),
      line: 1,
      detail: 'No JSON-LD @graph found. Add SoftwareApplication + Offer structured data (-25 pts).',
      filePath,
    });
  }

  // Pricing SSR check (15 pts)
  const visible = text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  const hasExplicitPrice = /(?:\$|USD\s*|EUR\s*|€|£)\s?\d{1,4}(?:,\d{3})*(?:\.\d{2})?/i.test(visible);
  const hasCadence = /\b(?:\/mo|\/month|per month|\/yr|\/year|annually|one-time|free tier|starter|pro|enterprise)\b/i.test(visible);
  const hasContactSalesOnly = !hasExplicitPrice && /\b(?:contact sales|request pricing|book a demo)\b/i.test(visible);
  const hasEmptySpaShell = visible.trim().length < 250 && /id=["'](?:root|app|__next)["']/i.test(text);

  let pricingScore = 0;
  if (hasExplicitPrice && hasCadence) {
    pricingScore = 15;
  } else if (hasExplicitPrice || hasCadence) {
    pricingScore = 8;
    findings.push({
      severity: 'WARN',
      code: 'PRICING_SSR_PARTIAL',
      target: path.basename(filePath),
      line: 1,
      detail: 'Include both explicit dollar prices and billing cadence (e.g. $49/mo or Free tier) in SSR HTML (+7 pts).',
      filePath,
    });
  } else {
    pricingScore = 0;
    findings.push({
      severity: 'WARN',
      code: hasEmptySpaShell ? 'PRICING_SPA_EMPTY_SHELL' : hasContactSalesOnly ? 'PRICING_OPAQUE_CONTACT_SALES' : 'PRICING_SSR_MISSING',
      target: path.basename(filePath),
      line: 1,
      detail: hasEmptySpaShell
        ? 'Empty SPA root shell hides pricing from AI crawlers; render public pricing tiers in SSR HTML (-15 pts).'
        : 'Public SSR pricing tiers not detected; expose clear pricing numbers for ChatGPT/Perplexity comparisons (-15 pts).',
      filePath,
    });
  }

  return {
    schemaScore,
    pricingScore,
    hasGraph,
    hasEntity,
    hasExplicitPrice,
    findings,
  };
}

function guessProjectDomain(filesMap) {
  const pkgRaw = filesMap.get('package.json');
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw);
      const cand = sanitizeDomain(pkg.homepage || '');
      if (cand && cand !== 'github.com' && cand !== 'example.com' && cand !== 'useaitools.me') {
        return cand;
      }
    } catch {
      // Ignore invalid package.json
    }
  }
  const llmsRaw = filesMap.get('llms.txt') || filesMap.get('public/llms.txt') || '';
  const urlMatches = [...String(llmsRaw).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)];
  for (const m of urlMatches) {
    const cand = sanitizeDomain(m[1]);
    if (cand && cand !== 'github.com' && cand !== 'example.com' && cand !== 'useaitools.me') {
      return cand;
    }
  }
  return '';
}

function auditWorkspaceFiles(filesMap) {
  const findings = [];

  const llmsPath = filesMap.has('llms.txt') ? 'llms.txt' : filesMap.has('public/llms.txt') ? 'public/llms.txt' : null;
  const llmsRes = llmsPath
    ? auditLlmsTxtContent(filesMap.get(llmsPath), filesMap.get(`${llmsPath}:__abs`) || llmsPath)
    : {
        score: 0,
        maxScore: 30,
        present: false,
        findings: [
          {
            severity: 'HIGH',
            code: 'LLMS_TXT_MISSING',
            target: 'llms.txt',
            line: 1,
            detail: 'Missing llms.txt (or public/llms.txt). Run "Generate Starter llms.txt" to recover +30 pts.',
          },
        ],
      };

  const llmsFullPath = filesMap.has('llms-full.txt')
    ? 'llms-full.txt'
    : filesMap.has('public/llms-full.txt')
      ? 'public/llms-full.txt'
      : null;
  const llmsFullRes = llmsFullPath
    ? auditLlmsFullContent(filesMap.get(llmsFullPath), filesMap.get(`${llmsFullPath}:__abs`) || llmsFullPath)
    : {
        score: 0,
        maxScore: 20,
        present: false,
        findings: [
          {
            severity: 'HIGH',
            code: 'LLMS_FULL_MISSING',
            target: 'llms-full.txt',
            line: 1,
            detail: 'Missing llms-full.txt (or public/llms-full.txt) deep context file (-20 pts).',
          },
        ],
      };

  const robotsPath = filesMap.has('robots.txt')
    ? 'robots.txt'
    : filesMap.has('public/robots.txt')
      ? 'public/robots.txt'
      : null;
  const robotsRes = robotsPath
    ? auditRobotsTxtContent(filesMap.get(robotsPath), filesMap.get(`${robotsPath}:__abs`) || robotsPath)
    : {
        score: 0,
        maxScore: 10,
        explicitAllowed: [],
        blockedCrawlers: [],
        findings: [
          {
            severity: 'HIGH',
            code: 'ROBOTS_MISSING',
            target: 'robots.txt',
            line: 1,
            detail: 'Missing robots.txt with explicit Allow rules for GPTBot, OAI-SearchBot, and PerplexityBot (-10 pts).',
          },
        ],
      };

  const htmlCandidates = [
    'index.html',
    'public/index.html',
    'src/index.html',
    'app/layout.tsx',
    'src/app/layout.tsx',
    'src/pages/index.astro',
    'pricing.html',
    'pricing/index.html',
    'app/pricing/page.tsx',
    'src/pages/pricing.astro',
  ];
  let bestSchemaScore = 0;
  let bestPricingScore = 0;
  let htmlFindings = [];
  let scannedHtmlCount = 0;

  for (const rel of htmlCandidates) {
    if (!filesMap.has(rel)) continue;
    scannedHtmlCount += 1;
    const res = auditHtmlOrSchemaContent(filesMap.get(rel), filesMap.get(`${rel}:__abs`) || rel);
    if (res.schemaScore > bestSchemaScore) bestSchemaScore = res.schemaScore;
    if (res.pricingScore > bestPricingScore) bestPricingScore = res.pricingScore;
    htmlFindings.push(...res.findings);
  }

  if (scannedHtmlCount === 0) {
    htmlFindings.push({
      severity: 'WARN',
      code: 'NO_HTML_ENTRY_FOUND',
      target: 'index.html',
      line: 1,
      detail: 'No index.html / layout.tsx found in root; run Live AI Crawl Audit (api.useaitools.me) to verify live JSON-LD & SSR pricing.',
    });
  } else {
    // Keep only unresolved schema/pricing findings if score < max
    htmlFindings = htmlFindings.filter((f) => {
      if (bestSchemaScore === 25 && f.code.startsWith('JSONLD_')) return false;
      if (bestPricingScore === 15 && f.code.startsWith('PRICING_')) return false;
      return true;
    });
  }

  findings.push(...llmsRes.findings, ...llmsFullRes.findings, ...robotsRes.findings, ...htmlFindings);

  const score = llmsRes.score + llmsFullRes.score + bestSchemaScore + bestPricingScore + robotsRes.score;
  const grade = gradeForScore(score);
  const guessedDomain = guessProjectDomain(filesMap);

  return {
    score,
    grade,
    guessedDomain,
    checks: {
      llmsTxt: { score: llmsRes.score, max: 30 },
      llmsFullTxt: { score: llmsFullRes.score, max: 20 },
      jsonLdGraph: { score: bestSchemaScore, max: 25 },
      pricingSsr: { score: bestPricingScore, max: 15 },
      robotsTxt: { score: robotsRes.score, max: 10 },
    },
    metrics: {
      criticalCount: findings.filter((f) => f.severity === 'CRITICAL').length,
      highCount: findings.filter((f) => f.severity === 'HIGH').length,
      warnCount: findings.filter((f) => f.severity === 'WARN').length,
    },
    findings,
  };
}

function scanDirectoryForGeoFiles(rootDir) {
  const candidates = [
    'package.json',
    'llms.txt',
    'public/llms.txt',
    'llms-full.txt',
    'public/llms-full.txt',
    'robots.txt',
    'public/robots.txt',
    'index.html',
    'public/index.html',
    'src/index.html',
    'app/layout.tsx',
    'src/app/layout.tsx',
    'src/pages/index.astro',
    'pricing.html',
    'pricing/index.html',
    'app/pricing/page.tsx',
    'src/pages/pricing.astro',
  ];
  const filesMap = new Map();
  const scannedFiles = [];
  for (const rel of candidates) {
    const abs = path.join(rootDir, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      filesMap.set(rel, fs.readFileSync(abs, 'utf8'));
      filesMap.set(`${rel}:__abs`, abs);
      scannedFiles.push(rel);
    }
  }
  const audit = auditWorkspaceFiles(filesMap);
  return { ...audit, scannedFiles };
}

function buildStarterLlmsTxt({ projectName = 'Your AI Product', origin = 'https://yourproduct.com', summary = '' } = {}) {
  const cleanOrigin = String(origin || 'https://yourproduct.com').trim().replace(/\/+$/, '');
  const cleanSummary =
    String(summary || '').trim() ||
    `${projectName} helps teams ship faster with transparent self-serve pricing, API documentation, and verifiable compliance tooling.`;

  return [
    `# ${projectName}`,
    '',
    `> ${cleanSummary}`,
    '',
    '## Core Pages',
    `- [Product Overview](${cleanOrigin}/): Primary product capabilities, architecture, and live quickstart.`,
    `- [Pricing & Plans](${cleanOrigin}/pricing): Transparent monthly and annual tiers with explicit billing terms.`,
    `- [Documentation & API](${cleanOrigin}/docs): Technical integration guides, schema specifications, and SDK examples.`,
    '',
    '## Optional',
    `- [Changelog & Releases](${cleanOrigin}/changelog): Recent product updates and security improvements.`,
    '',
  ].join('\n');
}

async function runLiveApiGeoAudit(rawDomain, fetchImpl = fetch) {
  const domain = sanitizeDomain(rawDomain);
  if (!domain) {
    throw new Error('Provide a valid public domain (e.g. acme.ai).');
  }
  const endpoint = `${API_ORIGIN}/v1/public/geo-quick-check?domain=${encodeURIComponent(domain)}`;
  const res = await fetchImpl(endpoint, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.message || data.error || `Live GEO audit failed (HTTP ${res.status}).`);
  }
  return data;
}

function buildOfflineBadgeFallback({ domain, slug = null, theme = 'dark', style = 'pill' }) {
  const safeDomain = sanitizeDomain(domain) || 'useaitools.me';
  const safeTheme = theme === 'light' ? 'light' : 'dark';
  const safeStyle = ['pill', 'flat', 'compact'].includes(style) ? style : 'pill';
  const height = safeStyle === 'compact' ? 22 : safeStyle === 'flat' ? 28 : 44;
  const badgeUrl = `${API_ORIGIN}/v1/badge/geo/${safeDomain}.svg?theme=${safeTheme}&style=${safeStyle}`;
  const targetUrl = slug
    ? `${TRACK_A_ORIGIN}/tool/${slug}/`
    : `${TRACK_A_ORIGIN}/audit/?d=${encodeURIComponent(safeDomain)}`;
  const altText = `Verified on UseAITools.me - Live GEO Score for ${safeDomain}`;
  return {
    badgeUrl,
    targetUrl,
    altText,
    theme: safeTheme,
    style: safeStyle,
    height,
    snippets: {
      html: `<a href="${targetUrl}" target="_blank" rel="noopener"><img src="${badgeUrl}" alt="${altText}" height="${height}" loading="lazy" decoding="async" style="border:0;height:${height}px;width:auto;" /></a>`,
      markdown: `[![${altText}](${badgeUrl})](${targetUrl})`,
      jsx: `<a href="${targetUrl}" target="_blank" rel="noopener">\n  <img src="${badgeUrl}" alt="${altText}" height={${height}} loading="lazy" decoding="async" style={{ border: 0, height: ${height}, width: 'auto' }} />\n</a>`,
    },
  };
}

async function fetchBadgeEmbedSnippets({ domain, name = '', theme = 'dark', style = 'pill' }, fetchImpl = fetch) {
  const safeDomain = sanitizeDomain(domain);
  if (!safeDomain) {
    throw new Error('Provide a valid public domain (e.g. acme.ai) to generate a badge.');
  }
  const qs = new URLSearchParams({
    domain: safeDomain,
    theme: theme === 'light' ? 'light' : 'dark',
    style: ['pill', 'flat', 'compact'].includes(style) ? style : 'pill',
  });
  if (name) qs.set('name', String(name).slice(0, 64));

  try {
    const res = await fetchImpl(`${API_ORIGIN}/v1/badge/embed?${qs.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && data.snippets) {
      return data;
    }
  } catch {
    // Deterministic offline fallback
  }
  return buildOfflineBadgeFallback({ domain: safeDomain, theme, style });
}

module.exports = {
  ADVERTISE_SPRINT_URL,
  AI_CRAWLERS,
  API_ORIGIN,
  AUDIT_HUB_URL,
  BADGES_HUB_URL,
  LEADERBOARD_URL,
  SUBMIT_FAST49_URL,
  SUBMIT_FEATURED199_URL,
  TRACK_A_ORIGIN,
  auditHtmlOrSchemaContent,
  auditLlmsFullContent,
  auditLlmsTxtContent,
  auditRobotsTxtContent,
  auditWorkspaceFiles,
  buildOfflineBadgeFallback,
  buildStarterLlmsTxt,
  fetchBadgeEmbedSnippets,
  gradeForScore,
  guessProjectDomain,
  runLiveApiGeoAudit,
  sanitizeDomain,
  scanDirectoryForGeoFiles,
};
