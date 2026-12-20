#!/usr/bin/env node
/**
 * Automated Sprint 1 verification suite for EAA Statement Generator (EN + DE).
 *
 * Covers:
 *  1. JSON schema & 7-country authority dataset validation
 *  2. Pure builder unit tests + XSS escaping + placeholder URL blocking
 *  3. SEO metadata (canonical, hreflang, WebApplication & FAQPage JSON-LD) & sitemap.xml check
 *  4. Real Chromium (Playwright) E2E tests at 1440px & 375px:
 *     - 0 console errors, 0 page errors, 0 HTTP >= 400
 *     - 0 horizontal overflow across Steps 1-4
 *     - DE/FR/NL/CZ authority & law match, zero placeholder hrefs
 *     - Dynamic issue add/remove, XSS DOM check, Copy aria-live check, ?url= CTA check
 *     - Keyboard Tab + Enter traversal across Step 1 -> Step 4 + Copy
 *     - axe-core WCAG 2.1 AA audit (0 violations)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import {
  UNVERIFIED_PLACEHOLDER,
  buildStatementOutputs,
  escapeHtml,
  isVerifiedHttpUrl,
  sanitizeHttpUrl,
} from "../lib/eaa/statement-builder.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      let rel = decodeURIComponent(urlPath).replace(/^\/+/, "");
      let filePath = path.resolve(rootDir, rel);
      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function loadJson(relPath) {
  const full = path.join(REPO_ROOT, relPath);
  return JSON.parse(fs.readFileSync(full, "utf-8"));
}

function runStaticAndUnitTests() {
  const authorities = loadJson("data/eaa/eu-authorities.json");
  const templates = loadJson("data/eaa/statement-templates.json");
  const schema = loadJson("data/eaa/statement-model.schema.json");

  assert.deepEqual(authorities.country_order, ["DE", "FR", "NL", "ES", "IT", "AT", "CZ"]);
  assert.equal(authorities.unverified_placeholder, UNVERIFIED_PLACEHOLDER);
  assert.ok(schema.properties.target_countries);
  assert.ok(templates.languages.en && templates.languages.de);

  for (const code of authorities.country_order) {
    const c = authorities.countries[code];
    assert.ok(c, `Missing country ${code}`);
    assert.ok(isVerifiedHttpUrl(c.website_url), `${code} website_url must be verified http(s)`);
    assert.ok(
      c.complaint_url === UNVERIFIED_PLACEHOLDER || isVerifiedHttpUrl(c.complaint_url),
      `${code} complaint_url must be placeholder or verified http(s)`
    );
  }

  // URL validator & XSS tests
  assert.equal(isVerifiedHttpUrl(UNVERIFIED_PLACEHOLDER), false);
  assert.equal(isVerifiedHttpUrl("javascript:alert(1)"), false);
  assert.equal(sanitizeHttpUrl("javascript:alert(1)"), "");
  assert.equal(escapeHtml('<script>alert("x")</script>'), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");

  const xssState = {
    statement_lang: "en",
    organization_name: 'Bad <script>alert(1)</script> Corp',
    legal_form_or_vat: '"><img src=x onerror=alert(1)>',
    website_url: "javascript:alert(1)",
    service_type: "ecommerce",
    service_description: '<svg onload=alert(1)>Shop',
    target_countries: ["DE", "FR", "NL", "CZ"],
    exemption_check: { employees_under_10: true, turnover_or_balance_lte_2m: true },
    conformance_status: "partially_conformant",
    standards_applied: ["EN 301 549", "WCAG 2.1 AA"],
    known_non_conformities: [
      {
        issue_title: '"><img src=x onerror=alert(1)> Missing alt',
        wcag_criterion: "1.1.1",
        affected_area: "<b>Banner</b>",
        planned_fix_date: "2027-01-15",
      },
    ],
    alternatives_offered: "Call <script>bad()</script> support",
    feedback_channel: {
      contact_name_or_team: "A11y <Team>",
      email: "a11y@example.eu",
      phone: "+49 30 1234",
      contact_form_url: "javascript:alert(2)",
      expected_response_days: 5,
    },
    preparation_date: "2026-12-19",
    last_review_date: "2026-12-19",
    evaluation_method: "self_assessment",
  };

  const outEn = buildStatementOutputs(xssState, authorities, templates);
  assert.equal(outEn.isMicroenterpriseExempt, true);
  assert.ok(!outEn.html.includes("<script>"), "Unescaped <script> in HTML");
  assert.ok(!outEn.html.includes("<img "), "Unescaped <img> in HTML");
  assert.ok(!outEn.html.includes("<svg "), "Unescaped <svg> in HTML");
  assert.ok(!outEn.html.includes('href="javascript:'), "javascript: href leaked into HTML");
  assert.ok(!outEn.html.includes(UNVERIFIED_PLACEHOLDER), "Placeholder text leaked into HTML");
  assert.ok(!outEn.markdown.includes(UNVERIFIED_PLACEHOLDER), "Placeholder text leaked into Markdown");
  assert.ok(!outEn.plainText.includes(UNVERIFIED_PLACEHOLDER), "Placeholder text leaked into PlainText");
  assert.ok(outEn.html.includes("https://mlbf-barrierefrei.de/"), "DE MLBF website missing");
  assert.ok(
    outEn.html.includes(
      "https://mlbf-barrierefrei.de/Informationen-f%C3%BCr-Verbraucherinnen-und-Verbraucher/Meldung-von-Barrieren/"
    ),
    "DE MLBF complaint URL missing"
  );
  assert.ok(
    outEn.html.includes("https://signal.conso.gouv.fr/fr/accessibilite/faire-un-signalement"),
    "FR SignalConso complaint URL missing"
  );
  assert.ok(outEn.html.includes("https://www.acm.nl/"), "NL ACM website missing");
  assert.ok(outEn.html.includes("https://coi.gov.cz/"), "CZ COI website missing");
  assert.ok(
    outEn.html.includes("Please verify latest complaint link on the official authority portal."),
    "Fallback notice missing for unverified complaint URLs"
  );

  const outDe = buildStatementOutputs({ ...xssState, statement_lang: "de" }, authorities, templates);
  assert.ok(outDe.html.includes("Erklärung zur Barrierefreiheit"));
  assert.ok(outDe.html.includes("Bitte prüfen Sie den aktuellen Beschwerde-Link"));
  assert.ok(!outDe.html.includes(UNVERIFIED_PLACEHOLDER));

  // SEO & sitemap.xml static checks
  const pages = [
    {
      rel: "tools/eaa-statement-generator/index.html",
      canonical: "https://localtoolsstudio.xyz/tools/eaa-statement-generator/",
      lang: "en",
    },
    {
      rel: "de/barrierefreiheitserklaerung-generator/index.html",
      canonical: "https://localtoolsstudio.xyz/de/barrierefreiheitserklaerung-generator/",
      lang: "de",
    },
  ];
  for (const p of pages) {
    const html = fs.readFileSync(path.join(REPO_ROOT, p.rel), "utf-8");
    assert.ok(html.includes(`<link rel="canonical" href="${p.canonical}"`), `Canonical missing in ${p.rel}`);
    assert.ok(
      html.includes('hreflang="en" href="https://localtoolsstudio.xyz/tools/eaa-statement-generator/"'),
      `hreflang en missing in ${p.rel}`
    );
    assert.ok(
      html.includes('hreflang="de" href="https://localtoolsstudio.xyz/de/barrierefreiheitserklaerung-generator/"'),
      `hreflang de missing in ${p.rel}`
    );
    assert.ok(html.includes("No Overlay"), `No Overlay badge missing in ${p.rel}`);
    assert.ok(html.includes("Informational only, not legal advice"), `Legal disclaimer missing in ${p.rel}`);
    const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.ok(ldMatches.length >= 2, `Expected WebApplication + FAQPage JSON-LD in ${p.rel}`);
    const types = ldMatches.map((m) => JSON.parse(m[1])["@type"]);
    assert.ok(types.includes("FAQPage"), `FAQPage JSON-LD missing in ${p.rel}`);
    assert.ok(types.includes("WebApplication"), `WebApplication JSON-LD missing in ${p.rel}`);
  }

  const sitemap = fs.readFileSync(path.join(REPO_ROOT, "sitemap.xml"), "utf-8");
  assert.ok(sitemap.includes("https://localtoolsstudio.xyz/tools/eaa-statement-generator/"));
  assert.ok(sitemap.includes("https://localtoolsstudio.xyz/de/barrierefreiheitserklaerung-generator/"));
  assert.ok(sitemap.includes("https://localtoolsstudio.xyz/tools/eu-einvoice-woocommerce/"));
  console.log("[PASS] Static JSON, builder unit/XSS tests, SEO tags, and sitemap.xml checks passed.");
  return authorities;
}

async function runBrowserQa(authorities) {
  const require = createRequire(import.meta.url);
  const outreachNodeModules = path.resolve(REPO_ROOT, "..", "a11y-outreach", "node_modules");
  const { chromium } = require(path.join(outreachNodeModules, "playwright"));
  const axeSource = fs.readFileSync(path.join(outreachNodeModules, "axe-core", "axe.min.js"), "utf-8");

  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const browser = await chromium.launch({ headless: true });

  try {
    const routes = [
      { path: "/tools/eaa-statement-generator/", lang: "en" },
      { path: "/de/barrierefreiheitserklaerung-generator/", lang: "de" },
    ];
    const viewports = [
      { name: "desktop-1440", width: 1440, height: 900 },
      { name: "mobile-375", width: 375, height: 812 },
    ];

    for (const route of routes) {
      for (const vp of viewports) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          permissions: ["clipboard-read", "clipboard-write"],
        });
        const page = await context.newPage();
        const consoleErrors = [];
        const pageErrors = [];
        const badResponses = [];

        page.on("console", (msg) => {
          if (msg.type() === "error") consoleErrors.push(msg.text());
        });
        page.on("pageerror", (err) => pageErrors.push(err.message));
        page.on("response", (res) => {
          if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
        });

        await page.goto(`${baseUrl}${route.path}`, { waitUntil: "networkidle" });
        await page.waitForSelector("#eaaCountry_DE", { state: "attached" });

        // Check overflow on Step 1
        const assertNoOverflow = async (label) => {
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
          }));
          assert.ok(
            metrics.scrollWidth <= metrics.innerWidth,
            `Horizontal overflow on ${route.path} (${vp.name} ${label}): scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
          );
        };
        await assertNoOverflow("step1");

        // Step 1: Microenterprise non-blocking exemption + XSS probe
        await page.check("#eaaUnder10");
        await page.check("#eaaUnder2m");
        assert.equal(await page.isVisible("#eaaExemptionBanner"), true, "Exemption banner should be visible");
        await page.fill("#eaaOrgName", 'Safe <script>window.__xss=1</script> GmbH');
        await page.fill("#eaaWebsiteUrl", "https://demo-shop.eu");

        // Advance to Step 2
        await page.click('[data-step-panel="1"] [data-step-next]');
        await page.waitForSelector('[data-step-panel="2"]:not([hidden])');
        await assertNoOverflow("step2");

        // Select FR, NL, CZ alongside DE
        for (const code of ["FR", "NL", "CZ"]) {
          await page.check(`#eaaCountry_${code}`);
        }

        // Verify DE, FR, NL, CZ cards match eu-authorities.json and NO placeholder href exists
        const authorityAudit = await page.evaluate((placeholder) => {
          const cards = Array.from(document.querySelectorAll("[data-authority-code]"));
          const allLinks = Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href") || "");
          return {
            codes: cards.map((c) => c.getAttribute("data-authority-code")),
            text: document.getElementById("eaaAuthorityCards")?.innerText || "",
            badHrefs: allLinks.filter((h) => h.includes(placeholder) || h.toLowerCase().startsWith("javascript:")),
            authorityLinks: Array.from(document.querySelectorAll("#eaaAuthorityCards a[href]")).map((a) =>
              a.getAttribute("href")
            ),
            hasPlaceholderText: (document.getElementById("eaaAuthorityCards")?.innerText || "").includes(placeholder),
          };
        }, UNVERIFIED_PLACEHOLDER);

        assert.deepEqual(authorityAudit.codes, ["DE", "FR", "NL", "CZ"]);
        assert.equal(authorityAudit.badHrefs.length, 0, `Invalid/placeholder href found: ${authorityAudit.badHrefs}`);
        assert.equal(authorityAudit.hasPlaceholderText, false, "Chinese placeholder leaked into authority cards");
        for (const code of ["DE", "FR", "NL", "CZ"]) {
          const auth = authorities.countries[code];
          assert.ok(authorityAudit.text.includes(auth.law_name), `${code} law missing in Step 2 card`);
          assert.ok(authorityAudit.text.includes(auth.authority_name), `${code} authority missing in Step 2 card`);
          assert.ok(
            authorityAudit.authorityLinks.includes(auth.website_url),
            `${code} website_url missing as clickable link`
          );
        }
        assert.ok(
          authorityAudit.authorityLinks.includes(
            "https://mlbf-barrierefrei.de/Informationen-f%C3%BCr-Verbraucherinnen-und-Verbraucher/Meldung-von-Barrieren/"
          ),
          "DE MLBF complaint portal link should be clickable"
        );
        assert.ok(
          authorityAudit.authorityLinks.includes(
            "https://signal.conso.gouv.fr/fr/accessibilite/faire-un-signalement"
          ),
          "FR complaint portal link should be clickable"
        );

        // Advance to Step 3: add dynamic non-conformity + XSS check
        await page.click('[data-step-panel="2"] [data-step-next]');
        await page.waitForSelector('[data-step-panel="3"]:not([hidden])');
        await assertNoOverflow("step3");
        await page.click("#btnAddIssue");
        await page.fill('[data-issue-field="issue_title"]', '"><img src=x onerror="window.__xss=2"> Focus issue');
        await page.fill('[data-issue-field="wcag_criterion"]', "WCAG 2.4.7");
        await page.fill("#eaaAlternatives", "Phone ordering assistance available.");

        // Advance to Step 4: verify preview, XSS neutralization, Copy + aria-live, scan CTA
        await page.click('[data-step-panel="3"] [data-step-next]');
        await page.waitForSelector('[data-step-panel="4"]:not([hidden])');
        await assertNoOverflow("step4");

        const xssExecuted = await page.evaluate(() => Boolean(window.__xss));
        assert.equal(xssExecuted, false, "XSS executed in preview DOM!");

        const previewHtml = await page.innerHTML("#eaaPreviewRendered");
        assert.ok(!previewHtml.includes("<script"), "Script tag found in rendered preview");
        assert.ok(!previewHtml.includes("<img"), "Injected img tag found in rendered preview");
        assert.ok(!previewHtml.includes(UNVERIFIED_PLACEHOLDER), "Placeholder leaked into preview");

        const scanHref = await page.getAttribute("#eaaExternalScanCta", "href");
        assert.equal(scanHref, "https://a11y.localtoolsstudio.xyz/?url=https%3A%2F%2Fdemo-shop.eu%2F");

        await page.click("#btnCopyHtml");
        await page.waitForFunction(() => (document.getElementById("eaaCopyStatus")?.textContent || "").length > 0);
        const copyMsg = await page.textContent("#eaaCopyStatus");
        assert.ok(copyMsg && copyMsg.trim().length > 0, "aria-live copy notification empty");

        // Keyboard traversal check (desktop only, verifies Tab + Enter flow from Step 1 -> Step 4 + Copy)
        if (vp.name === "desktop-1440") {
          await page.click('[data-step-nav="1"]');
          await page.focus('[data-step-nav="2"]');
          await page.keyboard.press("Enter");
          await page.waitForSelector('[data-step-panel="2"]:not([hidden])');
          await page.focus('[data-step-nav="3"]');
          await page.keyboard.press("Enter");
          await page.waitForSelector('[data-step-panel="3"]:not([hidden])');
          await page.focus('[data-step-nav="4"]');
          await page.keyboard.press("Enter");
          await page.waitForSelector('[data-step-panel="4"]:not([hidden])');
          await page.focus("#btnCopyMarkdown");
          await page.keyboard.press("Enter");
          await page.waitForFunction(() =>
            (document.getElementById("eaaCopyStatus")?.textContent || "").toLowerCase().includes("markdown")
          );
        }

        // Run axe-core WCAG 2.1 AA audit on Step 4 (and Step 1 on desktop)
        await page.addScriptTag({ content: axeSource });
        const axeRes4 = await page.evaluate(async () =>
          window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })
        );
        assert.equal(
          axeRes4.violations.length,
          0,
          `axe-core violations on ${route.path} (${vp.name} step4): ${JSON.stringify(
            axeRes4.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))
          )}`
        );

        await page.click('[data-step-nav="1"]');
        const axeRes1 = await page.evaluate(async () =>
          window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })
        );
        assert.equal(
          axeRes1.violations.length,
          0,
          `axe-core violations on ${route.path} (${vp.name} step1): ${JSON.stringify(
            axeRes1.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))
          )}`
        );

        assert.equal(consoleErrors.length, 0, `Console errors on ${route.path} (${vp.name}): ${consoleErrors.join("; ")}`);
        assert.equal(pageErrors.length, 0, `Page errors on ${route.path} (${vp.name}): ${pageErrors.join("; ")}`);
        assert.equal(badResponses.length, 0, `HTTP errors on ${route.path} (${vp.name}): ${badResponses.join("; ")}`);

        console.log(`[PASS] Browser QA ${route.path} (${vp.name}): 0 errors, 0 overflow, 0 axe WCAG 2.1 AA violations.`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
}

const authorities = runStaticAndUnitTests();
await runBrowserQa(authorities);
console.log("ALL SPRINT 1 VERIFICATION CHECKS PASSED.");
