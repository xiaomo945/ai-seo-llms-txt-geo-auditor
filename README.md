[![Listed in ToolIndex](https://toolindex.org/badges/toolindex.svg)](https://toolindex.org/)

# AI SEO, llms.txt & GEO Auditor (UseAITools.me)

- **Install on VS Code Marketplace**: [marketplace.visualstudio.com/items?itemName=flyinghippo.ai-seo-llms-txt-geo-auditor](https://marketplace.visualstudio.com/items?itemName=flyinghippo.ai-seo-llms-txt-geo-auditor)
- **Install on Open VSX (Cursor / Windsurf / VSCodium)**: [open-vsx.org/extension/flyinghippo/ai-seo-llms-txt-geo-auditor](https://open-vsx.org/extension/flyinghippo/ai-seo-llms-txt-geo-auditor)
- **GitHub Marketplace Action**: [github.com/marketplace/actions/ai-seo-llms-txt-geo-auditor](https://github.com/marketplace/actions/ai-seo-llms-txt-geo-auditor)

[![Verified on UseAITools.me](https://api.useaitools.me/v1/badge/geo/useaitools.me.svg?theme=dark&style=pill)](https://useaitools.me/audit/)

Audit your SaaS or AI product repository inside **Cursor, Windsurf, VS Code, or VSCodium** for ChatGPT, Perplexity, and Claude search visibility, generate an AI-ready `/llms.txt`, and grab your live **UseAITools.me Verified GEO SVG Badge** in one click.

The directory form starts on **Free**. Select a paid option only if you want promotion. Paid review does not change your audit score or guarantee search visibility.

| Tier | What You Get | Price | Action |
|---|---|---|---|
| **Free IDE & Live Audit** | Unlimited local `llms.txt` / `robots.txt` / `JSON-LD @graph` scoring + 10/day live `api.useaitools.me` crawl checks + dynamic SVG badge | `$0` | Included |
| **Fast-Track Review** | Priority editorial review in 24–48 hours. Approval is not guaranteed. | `$49` one-time | [Choose Fast-Track on the form](https://useaitools.me/submit/?utm_source=geo_auditor&utm_medium=readme&utm_campaign=exp011_geo_auditor&utm_content=fast49#subBriefBuilder) |
| **Same-Day Spotlight Launch** | 30-day spotlight. Check the submission page for launch terms and current placement details. | `$199 / 30d` | [Choose Spotlight on the form](https://useaitools.me/submit/?utm_source=geo_auditor&utm_medium=readme&utm_campaign=exp011_geo_auditor&utm_content=spot199#subBriefBuilder) |

## What It Audits (Calibrated 100-Point Scale)
1. **`/llms.txt` Readiness (30 pts)**: Checks single `# H1`, `> summary`, `## Section` headers, `>=3` HTTPS Markdown links, and descriptive link context.
2. **`/llms-full.txt` Deep Context (20 pts)**: Verifies full markdown ingestion dossier and flags HTML Soft-404 responses.
3. **`JSON-LD @graph` & Schema (25 pts)**: Checks `application/ld+json` with `@graph` binding `SoftwareApplication`, `Organization`, `Product`, or `Offer`.
4. **SSR Pricing Clarity (15 pts)**: Flags empty SPA shells and opaque "Contact Sales" pages that hide pricing from LLM comparison engines.
5. **`robots.txt` AI Crawler Directives (10 pts)**: Catches `Disallow: /` blocks and verifies explicit `Allow: /` rules for `GPTBot`, `OAI-SearchBot`, `PerplexityBot`, and `ClaudeBot`.

## Built-In IDE Growth & Verification Tools
- **Live `api.useaitools.me` Crawl Diagnostics**: Inspect your live public domain score (`0-100`, Grade `A-F`) directly inside the IDE.
- **1-Click Dynamic SVG Badge Snippets**: Copy ready-to-paste `Markdown`, `HTML`, or `React/JSX` badges pointing to `https://api.useaitools.me/v1/badge/geo/<your-domain>.svg`.
- **Starter `llms.txt` Generator**: Creates an AI-ready `llms.txt` in seconds.
- **Weekly AI Launch Leaderboard**: Compete organically with transparent GEO scores at [https://useaitools.me/leaderboard/](https://useaitools.me/leaderboard/).

## GitHub Action (CI/CD Zero-Config Audit)
Add automated `llms.txt`, `JSON-LD @graph`, and AI crawler checks to every pull request:

```yaml
name: GEO & llms.txt Audit
on: [push, pull_request]
jobs:
  geo-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: xiaomo945/ai-seo-llms-txt-geo-auditor@v1
        with:
          target-dir: '.'
          domain: 'yourproduct.com'
          live-check: 'false'
          min-score: '0'
```

## Quick Publish / Build
```bash
npm test
npm run package
```

## 2027 Q1 AI Startup GEO Readiness Benchmark (n=200 Deduplicated AI SaaS)
- **Full Interactive Report (UseAITools.me)**: [https://useaitools.me/blog/2027-q1-ai-startup-geo-readiness-benchmark/](https://useaitools.me/blog/2027-q1-ai-startup-geo-readiness-benchmark/?utm_source=github&utm_medium=readme&utm_campaign=reportA_geo200)
- **Open Benchmark Markdown & SVG (GitHub Gist)**: [https://gist.github.com/xiaomo945/fc38f9e5af5e8e0d3aafe925c2c9c8ce](https://gist.github.com/xiaomo945/fc38f9e5af5e8e0d3aafe925c2c9c8ce)
