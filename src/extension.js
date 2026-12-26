'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const {
  ADVERTISE_SPRINT_URL,
  BADGES_HUB_URL,
  LEADERBOARD_URL,
  SUBMIT_FAST49_URL,
  SUBMIT_FEATURED199_URL,
  buildStarterLlmsTxt,
  fetchBadgeEmbedSnippets,
  runLiveApiGeoAudit,
  sanitizeDomain,
  scanDirectoryForGeoFiles,
} = require('./auditor');

const REVIEW_STATE_KEY = 'aiSeoGeoAuditor.reviewPromptState';

class GeoTreeItem extends vscode.TreeItem {
  constructor(label, description = '', command = undefined) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = description;
    this.command = command;
  }
}

class GeoTreeProvider {
  constructor() {
    this._emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._emitter.event;
    this.lastLocalAudit = null;
    this.lastLiveAudit = null;
  }

  refresh(localAudit, liveAudit) {
    if (localAudit !== undefined) this.lastLocalAudit = localAudit;
    if (liveAudit !== undefined) this.lastLiveAudit = liveAudit;
    this._emitter.fire();
  }

  getTreeItem(el) {
    return el;
  }

  getChildren(el) {
    if (el) return [];
    const activeScore = this.lastLiveAudit
      ? `${this.lastLiveAudit.score}/100 (Live ${this.lastLiveAudit.grade})`
      : this.lastLocalAudit
        ? `${this.lastLocalAudit.score}/100 (Local ${this.lastLocalAudit.grade})`
        : 'Not scanned yet';

    const items = [
      new GeoTreeItem(`GEO Score: ${activeScore}`, '30/20/25/15/10 AI Readiness', {
        command: 'aiSeoGeoAuditor.scanWorkspace',
        title: 'Scan Local Workspace',
      }),
      new GeoTreeItem('Scan Local Workspace (Free)', 'llms.txt, robots.txt, JSON-LD @graph', {
        command: 'aiSeoGeoAuditor.scanWorkspace',
        title: 'Scan Local Workspace',
      }),
      new GeoTreeItem('Live AI Crawl Audit (Free 10/day)', 'Calls api.useaitools.me', {
        command: 'aiSeoGeoAuditor.runLiveAudit',
        title: 'Run Live AI Crawl Audit',
      }),
      new GeoTreeItem('Copy Verified GEO SVG Badge', 'HTML / Markdown / JSX snippet', {
        command: 'aiSeoGeoAuditor.copyBadgeSnippet',
        title: 'Copy Verified GEO SVG Badge',
      }),
      new GeoTreeItem('Generate Starter llms.txt (Free)', '90+ AI-ready template', {
        command: 'aiSeoGeoAuditor.generateLlmsStarter',
        title: 'Generate Starter llms.txt',
      }),
      new GeoTreeItem('Fast-Track Directory Review ($49 once)', 'Priority editorial review, subject to approval', {
        command: 'aiSeoGeoAuditor.openSubmitFast49',
        title: 'Fast-Track 48h Review ($49)',
      }),
      new GeoTreeItem('Weekly AI Launch Leaderboard', 'Compete for #1-#3 Verified Badge', {
        command: 'aiSeoGeoAuditor.openLeaderboard',
        title: 'Open Weekly Leaderboard',
      }),
    ];

    if (this.lastLocalAudit) {
      const m = this.lastLocalAudit.metrics;
      items.push(
        new GeoTreeItem(
          `Findings: ${m.criticalCount} CRIT / ${m.highCount} HIGH / ${m.warnCount} WARN`,
          `${this.lastLocalAudit.scannedFiles.length} file(s)`,
        ),
      );
      for (const f of this.lastLocalAudit.findings.slice(0, 25)) {
        const lineIdx = Math.max(0, (f.line || 1) - 1);
        items.push(
          new GeoTreeItem(
            `[${f.severity}] ${f.code}`,
            `${f.target}: ${f.detail}`,
            f.filePath && fs.existsSync(f.filePath)
              ? {
                  command: 'vscode.open',
                  title: 'Open Finding',
                  arguments: [vscode.Uri.file(f.filePath), { selection: new vscode.Range(lineIdx, 0, lineIdx, 0) }],
                }
              : undefined,
          ),
        );
      }
    }
    return items;
  }
}

function publishDiagnostics(collection, audit) {
  collection.clear();
  const byFile = new Map();
  for (const f of audit.findings || []) {
    if (!f.filePath) continue;
    if (!byFile.has(f.filePath)) byFile.set(f.filePath, []);
    const lineIdx = Math.max(0, (f.line || 1) - 1);
    const sev =
      f.severity === 'CRITICAL' || f.severity === 'HIGH'
        ? vscode.DiagnosticSeverity.Error
        : vscode.DiagnosticSeverity.Warning;
    const diag = new vscode.Diagnostic(new vscode.Range(lineIdx, 0, lineIdx, 120), `[${f.code}] ${f.detail}`, sev);
    diag.source = 'AI SEO & GEO Auditor';
    byFile.get(f.filePath).push(diag);
  }
  for (const [fp, list] of byFile.entries()) {
    collection.set(vscode.Uri.file(fp), list);
  }
}

function createQuickFixProvider() {
  return {
    provideCodeActions(document, range, context) {
      const relevant = (context.diagnostics || []).filter((d) => d.source === 'AI SEO & GEO Auditor');
      if (relevant.length === 0) return [];
      const first = relevant[0];

      const starterAction = new vscode.CodeAction(
        'GEO Auditor: Generate Starter llms.txt (Free)',
        vscode.CodeActionKind.QuickFix,
      );
      starterAction.command = {
        command: 'aiSeoGeoAuditor.generateLlmsStarter',
        title: 'Generate Starter llms.txt',
      };
      starterAction.diagnostics = [first];

      const liveAction = new vscode.CodeAction(
        'GEO Auditor: Run Live AI Crawl Check & Get Verified Badge (Free)',
        vscode.CodeActionKind.QuickFix,
      );
      liveAction.command = {
        command: 'aiSeoGeoAuditor.runLiveAudit',
        title: 'Run Live AI Crawl Audit',
      };
      liveAction.diagnostics = [first];

      return [starterAction, liveAction];
    },
  };
}

function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection('ai-seo-llms-geo-auditor');
  const treeProvider = new GeoTreeProvider();
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 98);
  statusBar.command = 'aiSeoGeoAuditor.scanWorkspace';
  statusBar.tooltip = 'Click to audit llms.txt, JSON-LD @graph & AI crawler readiness';
  statusBar.show();

  let latestLocal = null;
  let latestLive = null;

  vscode.window.registerTreeDataProvider('aiSeoGeoAuditorView', treeProvider);
  context.subscriptions.push(
    diagnostics,
    statusBar,
    vscode.languages.registerCodeActionsProvider(
      [
        { pattern: '**/llms.txt' },
        { pattern: '**/llms-full.txt' },
        { pattern: '**/robots.txt' },
        { pattern: '**/index.html' },
        { pattern: '**/layout.tsx' },
        { pattern: '**/index.astro' },
      ],
      createQuickFixProvider(),
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
    ),
  );

  function updateStatusBar() {
    if (latestLive) {
      const fixSuffix = latestLive.score < 80 ? ', Fix' : '';
      statusBar.text = `${latestLive.score < 80 ? '$(warning)' : '$(pulse)'} GEO: ${latestLive.score}/100 (${latestLive.grade}${fixSuffix})`;
      return;
    }
    if (latestLocal) {
      const fixSuffix = latestLocal.score < 75 ? ', Fix' : '';
      statusBar.text = `${latestLocal.score < 75 ? '$(warning)' : '$(pulse)'} GEO: ${latestLocal.score}/100 (${latestLocal.grade}${fixSuffix})`;
      return;
    }
    statusBar.text = '$(pulse) GEO: Scan Ready';
  }

  async function maybePromptReview() {
    const prev = context.globalState.get(REVIEW_STATE_KEY, { scans: 0, dismissed: false });
    const nextScans = (prev.scans || 0) + 1;
    await context.globalState.update(REVIEW_STATE_KEY, { scans: nextScans, dismissed: Boolean(prev.dismissed) });
    if (prev.dismissed || nextScans !== 3) return;
    const choice = await vscode.window.showInformationMessage(
      'AI SEO & GEO Auditor completed 3 scans! Help fellow builders discover this free extension.',
      'Review on Open VSX',
      'Review on VS Code',
      "Don't ask again",
    );
    if (choice === 'Review on Open VSX') {
      vscode.env.openExternal(vscode.Uri.parse('https://open-vsx.org/extension/flyinghippo/ai-seo-llms-txt-geo-auditor'));
    } else if (choice === 'Review on VS Code') {
      vscode.env.openExternal(vscode.Uri.parse('https://marketplace.visualstudio.com/items?itemName=flyinghippo.ai-seo-llms-txt-geo-auditor'));
    }
    if (choice) {
      await context.globalState.update(REVIEW_STATE_KEY, { scans: nextScans, dismissed: true });
    }
  }

  async function runLocalScan(silent = false) {
    const folders = vscode.workspace.workspaceFolders;
    const activeDoc = vscode.window.activeTextEditor?.document;
    const targetDir =
      (folders && folders.length > 0 && folders[0].uri.fsPath) ||
      (activeDoc && activeDoc.uri.scheme === 'file' ? path.dirname(activeDoc.uri.fsPath) : '');
    if (!targetDir) {
      if (!silent) vscode.window.showInformationMessage('Open a web/SaaS project folder or llms.txt/index.html file to run the local GEO audit.');
      return null;
    }
    const audit = scanDirectoryForGeoFiles(targetDir);
    latestLocal = audit;
    publishDiagnostics(diagnostics, audit);
    treeProvider.refresh(latestLocal, latestLive);
    updateStatusBar();

    if (!silent) {
      await maybePromptReview();
      if (audit.score < 75 || audit.findings.length > 0) {
        const pick = await vscode.window.showQuickPick(
          [
            {
              label: '$(eye) Preview Local GEO Fix Checklist & Starter llms.txt (.md)',
              description: `Score ${audit.score}/100 (${audit.grade}) - ${audit.findings.length} gap(s) found`,
              action: 'preview',
            },
            {
              label: '$(wrench) Generate Starter llms.txt in Project (Free)',
              description: 'Writes compliant /llms.txt for ChatGPT, Perplexity & Claude crawlers',
              action: 'generate',
            },
            {
              label: '$(pulse) Run Live AI Crawl Audit via api.useaitools.me (Free)',
              description: 'Verify live HTTP crawlability, robots.txt & JSON-LD @graph',
              action: 'live',
            },
            {
              label: '$(rocket) Fast-Track Directory Review ($49 once)',
              description: 'Priority editorial review, subject to approval',
              url: SUBMIT_FAST49_URL,
            },
            {
              label: '$(star-full) Featured Launch Spotlight ($199 / 30d)',
              description: 'Homepage spotlight + #1 category placement',
              url: SUBMIT_FEATURED199_URL,
            },
          ],
          { placeHolder: `Local GEO Score ${audit.score}/100 (${audit.grade}) - Choose remediation or launch action` },
        );
        if (!pick) return audit;
        if (pick.action === 'preview') {
          const gapLines = (audit.findings || []).slice(0, 12).map((f) => `- **[${f.severity || 'WARN'}]** ${f.file || 'project'}: ${f.message || f.detail || f.rule || 'GEO gap'}`);
          const previewMd = [
            `# UseAITools Local GEO Audit (${audit.score}/100, Grade ${audit.grade})`,
            '',
            '## Detected Gaps',
            ...(gapLines.length > 0 ? gapLines : ['- Missing starter `/llms.txt` or structured JSON-LD `@graph`.']),
            '',
            '## Starter `llms.txt` Remediation Snippet',
            '```markdown',
            buildStarterLlmsTxt({
              projectName: path.basename(targetDir),
              origin: audit.guessedDomain ? `https://${audit.guessedDomain}` : 'https://yourproduct.com',
              summary: 'Add a concise 1-sentence AI summary and canonical pricing/docs endpoints.',
            }).trim(),
            '```',
            '',
            `- Fast-Track Directory Review ($49 once): ${SUBMIT_FAST49_URL}`,
          ].join('\n');
          const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: previewMd });
          await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
        } else if (pick.action === 'generate') {
          await vscode.commands.executeCommand('aiSeoGeoAuditor.generateLlmsStarter');
        } else if (pick.action === 'live') {
          await vscode.commands.executeCommand('aiSeoGeoAuditor.runLiveAudit');
        } else if (pick.url) {
          vscode.env.openExternal(vscode.Uri.parse(pick.url));
        }
      } else {
        const pick = await vscode.window.showInformationMessage(
          `Local GEO Score: ${audit.score}/100 (Grade ${audit.grade}). Grab your live UseAITools.me Verified GEO Badge!`,
          'Copy SVG Badge',
          'Directory review ($49 once)',
          'Dismiss',
        );
        if (pick === 'Copy SVG Badge') {
          vscode.commands.executeCommand('aiSeoGeoAuditor.copyBadgeSnippet');
        } else if (pick === 'Directory review ($49 once)') {
          vscode.env.openExternal(vscode.Uri.parse(SUBMIT_FAST49_URL));
        }
      }
    }
    return audit;
  }

  async function promptDomain() {
    const defaultDomain = latestLocal?.guessedDomain || '';
    const input = await vscode.window.showInputBox({
      prompt: 'Enter your public SaaS or product domain (e.g. acme.ai)',
      placeHolder: 'acme.ai',
      value: defaultDomain,
      ignoreFocusOut: true,
    });
    if (!input) return '';
    const clean = sanitizeDomain(input);
    if (!clean) {
      vscode.window.showErrorMessage('Please enter a valid public domain name (e.g. acme.ai).');
      return '';
    }
    return clean;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('aiSeoGeoAuditor.scanWorkspace', () => runLocalScan(false)),

    vscode.commands.registerCommand('aiSeoGeoAuditor.runLiveAudit', async () => {
      const domain = await promptDomain();
      if (!domain) return;
      try {
        const report = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Notification, title: `Auditing ${domain} via api.useaitools.me...` },
          () => runLiveApiGeoAudit(domain),
        );
        latestLive = report;
        treeProvider.refresh(latestLocal, latestLive);
        updateStatusBar();
        await maybePromptReview();

        const pick = await vscode.window.showInformationMessage(
          `Live AI Crawl Score for ${report.domain}: ${report.score}/100 (Grade ${report.grade}).`,
          'Copy Verified SVG Badge',
          ...(report.score < 80 ? [] : ['Join Weekly Leaderboard']),
          'View Full Web Audit',
        );
        if (pick === 'Copy Verified SVG Badge') {
          const embed = await fetchBadgeEmbedSnippets({ domain: report.domain });
          await vscode.env.clipboard.writeText(embed.snippets.markdown);
          vscode.window.showInformationMessage(`Copied Markdown GEO badge for ${report.domain} to clipboard!`);
        } else if (pick === 'Join Weekly Leaderboard') {
          vscode.env.openExternal(vscode.Uri.parse(LEADERBOARD_URL));
        } else if (pick === 'View Full Web Audit') {
          vscode.env.openExternal(vscode.Uri.parse(`https://useaitools.me/audit/?d=${encodeURIComponent(report.domain)}`));
        }
      } catch (err) {
        vscode.window.showErrorMessage(`Live GEO audit failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }),

    vscode.commands.registerCommand('aiSeoGeoAuditor.copyBadgeSnippet', async () => {
      const domain = await promptDomain();
      if (!domain) return;
      try {
        const embed = await fetchBadgeEmbedSnippets({ domain, theme: 'dark', style: 'pill' });
        const fmt = await vscode.window.showQuickPick(
          [
            { label: 'Copy Markdown Badge (README.md)', code: embed.snippets.markdown },
            { label: 'Copy HTML Badge (Homepage Footer / Pricing)', code: embed.snippets.html },
            { label: 'Copy React / JSX Badge', code: embed.snippets.jsx },
            { label: 'Customize Theme & Style on UseAITools.me/badges/', url: `${BADGES_HUB_URL}?domain=${encodeURIComponent(domain)}` },
          ],
          { placeHolder: `Choose Verified GEO Badge format for ${domain}` },
        );
        if (!fmt) return;
        if (fmt.url) {
          vscode.env.openExternal(vscode.Uri.parse(fmt.url));
        } else if (fmt.code) {
          await vscode.env.clipboard.writeText(fmt.code);
          vscode.window.showInformationMessage(`Copied ${domain} Verified GEO Badge snippet to clipboard!`);
        }
      } catch (err) {
        vscode.window.showErrorMessage(`Badge snippet error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }),

    vscode.commands.registerCommand('aiSeoGeoAuditor.generateLlmsStarter', async () => {
      const folders = vscode.workspace.workspaceFolders;
      if (!folders || folders.length === 0) {
        vscode.window.showInformationMessage('Open a workspace folder first to write llms.txt.');
        return;
      }
      const rootDir = folders[0].uri.fsPath;
      const pkgPath = path.join(rootDir, 'package.json');
      let pkgName = path.basename(rootDir);
      let pkgOrigin = latestLocal?.guessedDomain ? `https://${latestLocal.guessedDomain}` : 'https://yourproduct.com';
      let pkgDesc = '';
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
          if (pkg.name) pkgName = String(pkg.name);
          if (pkg.homepage && /^https?:\/\//i.test(pkg.homepage)) pkgOrigin = pkg.homepage.replace(/\/+$/, '');
          if (pkg.description) pkgDesc = String(pkg.description);
        } catch {
          // Ignore malformed package.json
        }
      }
      const targetSubdir = fs.existsSync(path.join(rootDir, 'public')) ? path.join(rootDir, 'public') : rootDir;
      const outPath = path.join(targetSubdir, 'llms.txt');
      if (fs.existsSync(outPath)) {
        const doc = await vscode.workspace.openTextDocument(outPath);
        await vscode.window.showTextDocument(doc);
        vscode.window.showInformationMessage(`Opened existing ${path.relative(rootDir, outPath)}.`);
        return;
      }
      const content = buildStarterLlmsTxt({ projectName: pkgName, origin: pkgOrigin, summary: pkgDesc });
      fs.writeFileSync(outPath, content, 'utf8');
      const doc = await vscode.workspace.openTextDocument(outPath);
      await vscode.window.showTextDocument(doc);
      await runLocalScan(true);
      vscode.window.showInformationMessage(`Created ${path.relative(rootDir, outPath)}! Re-scanned local GEO score.`);
    }),

    vscode.commands.registerCommand('aiSeoGeoAuditor.openSubmitFast49', async () => {
      const pick = await vscode.window.showQuickPick(
        [
          { label: 'Fast-Track Directory Review ($49 once)', description: 'Review only. Approval is not guaranteed.', url: SUBMIT_FAST49_URL },
          { label: 'Featured Launch Spotlight ($199 / 30d)', description: '30-day homepage spotlight and three relevant buyer guides', url: SUBMIT_FEATURED199_URL },
          { label: 'Enterprise GEO Sprint Audit ($1,500)', description: 'Full technical AI search visibility overhaul', url: ADVERTISE_SPRINT_URL },
        ],
        { placeHolder: 'UseAITools.me B2B AI Directory & GEO Launch Options' },
      );
      if (pick?.url) vscode.env.openExternal(vscode.Uri.parse(pick.url));
    }),

    vscode.commands.registerCommand('aiSeoGeoAuditor.openLeaderboard', () => {
      vscode.env.openExternal(vscode.Uri.parse(LEADERBOARD_URL));
    }),

    vscode.workspace.onDidOpenTextDocument((doc) => {
      const base = path.basename(doc.fileName).toLowerCase();
      if (['llms.txt', 'llms-full.txt', 'robots.txt', 'index.html', 'layout.tsx', 'index.astro'].includes(base)) {
        runLocalScan(true);
      }
    }),
    vscode.window.onDidChangeActiveTextEditor((ed) => {
      if (!ed?.document) return;
      const base = path.basename(ed.document.fileName).toLowerCase();
      if (['llms.txt', 'llms-full.txt', 'robots.txt', 'index.html', 'layout.tsx', 'index.astro'].includes(base)) {
        runLocalScan(true);
      }
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      const base = path.basename(doc.fileName).toLowerCase();
      if (['llms.txt', 'llms-full.txt', 'robots.txt', 'index.html', 'layout.tsx', 'index.astro'].includes(base)) {
        runLocalScan(true);
      }
    }),
  );

  runLocalScan(true);
}

function deactivate() {}

module.exports = { activate, deactivate };
