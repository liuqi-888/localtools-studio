#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 102 bilingual (EN / DE) KoSIT & EN 16931 e-invoice error fix guide pages
and idempotently merge all 102 URLs into the root sitemap.xml.

Outputs:
  - /rules/index.html (EN index)
  - /de/regeln/index.html (DE index)
  - /rules/<slug>/index.html (50 EN detail pages)
  - /de/regeln/<slug>/index.html (50 DE detail pages)
  - /sitemap.xml (idempotently updated)
"""

from __future__ import annotations

import datetime
import html
import json
from pathlib import Path
import xml.etree.ElementTree as ET


SITE_ORIGIN = "https://localtoolsstudio.xyz"
REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = REPO_ROOT / "data" / "einvoice_rules.json"
SITEMAP_PATH = REPO_ROOT / "sitemap.xml"
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
PUBLISHED_ISO = "2026-12-19"
INDEX_MODIFIED_ISO = "2026-12-29"
TODAY_ISO = datetime.date.today().isoformat()


SHARED_CSS = """
:root {
  --bg: #ffffff;
  --surface: #f8fafc;
  --ink: #0f172a;
  --ink-2: #334155;
  --muted: #475569;
  --border: #e2e8f0;
  --primary: #0f766e;
  --primary-dark: #115e59;
  --accent: #1d4ed8;
  --accent-soft: #eff6ff;
  --ok-bg: #ecfdf5;
  --ok-ink: #065f46;
  --ok-border: #a7f3d0;
  --warn-bg: #fef2f2;
  --warn-ink: #991b1b;
  --warn-border: #fecaca;
  --amber-bg: #fffbeb;
  --amber-ink: #92400e;
  --amber-border: #fde68a;
  --code-bg: #0f172a;
  --code-ink: #e2e8f0;
  --radius: 12px;
  --max: 1040px;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
html { scroll-behavior: smooth; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, "Helvetica Neue", Arial, sans-serif;
  color: var(--ink);
  background: var(--bg);
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.container { width: 100%; max-width: var(--max); margin: 0 auto; padding: 0 24px; }

header {
  position: sticky;
  top: 0;
  z-index: 20;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
}
.nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  gap: 16px;
}
.brand {
  font-weight: 700;
  font-size: 16px;
  color: var(--ink);
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.brand:hover { text-decoration: none; }
.nav-right { display: flex; align-items: center; gap: 18px; font-size: 14px; }
.nav-links { display: flex; gap: 16px; align-items: center; }
.nav-links a { color: var(--ink-2); font-weight: 500; }
.lang-switch {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--surface);
}
.lang-switch a {
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  text-decoration: none;
}
.lang-switch a.active { background: var(--ink); color: #ffffff; }

main { padding: 36px 0 64px; }
.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 18px;
}
.breadcrumb a { color: var(--muted); }
.breadcrumb a:hover { color: var(--primary); }

.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink-2);
}
.pill-fatal { background: var(--warn-bg); color: var(--warn-ink); border-color: var(--warn-border); }
.pill-warning { background: var(--amber-bg); color: var(--amber-ink); border-color: var(--amber-border); }
.pill-std { background: var(--ok-bg); color: var(--ok-ink); border-color: var(--ok-border); }
.pill-bt { background: var(--accent-soft); color: var(--accent); border-color: #bfdbfe; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }

h1 {
  font-size: clamp(26px, 3.6vw, 38px);
  line-height: 1.2;
  letter-spacing: -0.02em;
  margin-bottom: 14px;
}
.lead {
  font-size: 17px;
  color: var(--ink-2);
  max-width: 72ch;
  margin-bottom: 24px;
}
h2 {
  font-size: 22px;
  line-height: 1.3;
  letter-spacing: -0.015em;
  margin: 32px 0 12px;
}
h3 { font-size: 16.5px; margin-bottom: 6px; }
p { color: var(--ink-2); margin-bottom: 12px; }

.spec-quote {
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--primary);
  border-radius: 10px;
  padding: 16px 18px;
  margin: 18px 0 24px;
  font-size: 14.5px;
  color: var(--ink);
}
.spec-quote strong { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--primary); margin-bottom: 4px; }

.xml-compare {
  display: grid;
  grid-template-columns: 1fr;
  gap: 18px;
  margin: 16px 0 24px;
}
.xml-card {
  border-radius: var(--radius);
  overflow: hidden;
  border: 1px solid var(--border);
}
.xml-card-head {
  padding: 10px 16px;
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.xml-card.bad .xml-card-head { background: var(--warn-bg); color: var(--warn-ink); border-bottom: 1px solid var(--warn-border); }
.xml-card.good .xml-card-head { background: var(--ok-bg); color: var(--ok-ink); border-bottom: 1px solid var(--ok-border); }
pre {
  background: var(--code-bg);
  color: var(--code-ink);
  padding: 16px 18px;
  overflow-x: auto;
  font-size: 13px;
  line-height: 1.55;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}

.steps-list {
  list-style: none;
  counter-reset: step;
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 14px 0 24px;
}
.steps-list li {
  counter-increment: step;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px 14px 50px;
  position: relative;
  font-size: 14.5px;
  color: var(--ink-2);
}
.steps-list li::before {
  content: counter(step);
  position: absolute;
  left: 14px;
  top: 13px;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: var(--primary);
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.cta-box {
  background: linear-gradient(135deg, #0f172a 0%, #134e4a 100%);
  color: #f8fafc;
  border-radius: var(--radius);
  padding: 24px;
  margin: 28px 0;
}
.cta-box h2 { color: #ffffff; margin: 0 0 8px; font-size: 20px; }
.cta-box p { color: #cbd5e1; margin-bottom: 16px; font-size: 14.5px; }
.cta-actions { display: flex; flex-wrap: wrap; gap: 12px; }
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 11px 18px;
  border-radius: 9px;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  border: 1px solid transparent;
}
.btn:hover { text-decoration: none; }
.btn-primary { background: #14b8a6; color: #042f2e; }
.btn-primary:hover { background: #2dd4bf; }
.btn-ghost { background: rgba(255, 255, 255, 0.1); color: #ffffff; border-color: rgba(255, 255, 255, 0.28); }
.btn-ghost:hover { background: rgba(255, 255, 255, 0.18); }

.faq-list { display: flex; flex-direction: column; gap: 14px; margin: 14px 0 28px; }
.faq-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px 18px;
}
.faq-card h3 { color: var(--ink); margin-bottom: 6px; font-size: 15.5px; }
.faq-card p { margin: 0; font-size: 14.5px; }

.related-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 14px;
}
.rule-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: #ffffff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
  color: var(--ink);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.rule-card:hover {
  border-color: var(--primary);
  box-shadow: 0 2px 8px rgba(15, 118, 110, 0.08);
  text-decoration: none;
}
.rule-card-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  font-weight: 800;
  color: var(--primary);
}
.rule-card-title { font-size: 15px; font-weight: 700; color: var(--ink); line-height: 1.35; }
.rule-card-desc { font-size: 13.5px; color: var(--muted); line-height: 1.45; }

/* Index page search & group nav */
.search-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin: 20px 0 24px;
}
.search-input {
  flex: 1 1 280px;
  padding: 12px 16px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  font-size: 15px;
  color: var(--ink);
  background: #ffffff;
}
.search-input:focus { outline: 2px solid var(--primary); border-color: var(--primary); }
.group-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 24px; }
.group-pill {
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 600;
}
.group-pill:hover { border-color: var(--primary); color: var(--primary); text-decoration: none; }
.index-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 28px;
}

footer {
  border-top: 1px solid var(--border);
  padding: 32px 0 48px;
  font-size: 13px;
  color: var(--muted);
}
.footer-flex {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 10px;
}
@media (max-width: 760px) {
  .related-grid, .index-grid { grid-template-columns: 1fr; }
  .nav-links { display: none; }
}
""".strip()


def safe_json_ld(payload: dict) -> str:
    """Serialize JSON-LD safely for embedding inside <script type='application/ld+json'>."""
    return json.dumps(payload, ensure_ascii=False, indent=2).replace("</", "<\\/")


def get_related_rules(rule: dict, by_group: dict[str, list[dict]]) -> list[dict]:
    """Select 3-4 sibling rules in the same group (cyclic neighbors to prevent orphan pages)."""
    siblings = by_group[rule["group"]]
    idx = next(i for i, r in enumerate(siblings) if r["id"] == rule["id"])
    others = [siblings[(idx + offset) % len(siblings)] for offset in range(1, len(siblings))]
    target_count = min(4, len(others))
    return others[:target_count]


def render_head(
    lang: str,
    title: str,
    description: str,
    canonical_url: str,
    en_url: str,
    de_url: str,
    tech_article_ld: dict,
    faq_ld: dict,
) -> str:
    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{html.escape(title)}</title>
  <meta name="description" content="{html.escape(description)}" />
  <link rel="canonical" href="{html.escape(canonical_url)}" />
  <link rel="alternate" hreflang="en" href="{html.escape(en_url)}" />
  <link rel="alternate" hreflang="de" href="{html.escape(de_url)}" />
  <link rel="alternate" hreflang="x-default" href="{html.escape(en_url)}" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="{html.escape(canonical_url)}" />
  <meta property="og:title" content="{html.escape(title)}" />
  <meta property="og:description" content="{html.escape(description)}" />
  <script type="application/ld+json">
{safe_json_ld(tech_article_ld)}
  </script>
  <script type="application/ld+json">
{safe_json_ld(faq_ld)}
  </script>
  <style>
{SHARED_CSS}
  </style>
</head>"""


def render_header(lang: str, en_rel_path: str, de_rel_path: str) -> str:
    if lang == "de":
        nav_plugin = "EU E-Invoice Plugin"
        nav_inspector = "XML-Prüfer"
        nav_guides = "Alle 50 Regeln"
        guides_href = "/de/regeln/"
        en_cls = ""
        de_cls = ' class="active"'
    else:
        nav_plugin = "EU E-Invoice Plugin"
        nav_inspector = "XML Inspector"
        nav_guides = "All 50 Rules"
        guides_href = "/rules/"
        en_cls = ' class="active"'
        de_cls = ""

    return f"""<header>
  <div class="container nav">
    <a class="brand" href="/">
      <img src="/favicon.svg" alt="LocalTools Studio" width="24" height="24" style="border-radius:6px;display:block;" />
      LocalTools Studio
    </a>
    <div class="nav-right">
      <nav class="nav-links" aria-label="Primary">
        <a href="/tools/eu-einvoice-woocommerce/">{html.escape(nav_plugin)}</a>
        <a href="/tools/eu-einvoice-woocommerce/#xml-inspector">{html.escape(nav_inspector)}</a>
        <a href="{guides_href}">{html.escape(nav_guides)}</a>
      </nav>
      <div class="lang-switch" role="group" aria-label="Language">
        <a href="{html.escape(en_rel_path)}"{en_cls}>EN</a>
        <a href="{html.escape(de_rel_path)}"{de_cls}>DE</a>
      </div>
    </div>
  </div>
</header>"""


def render_footer(lang: str) -> str:
    if lang == "de":
        disclaimer = (
            "Technischer Hinweis: Diese KoSIT-/EN-16931-Dokumentation unterstützt bei der technischen Fehlerbehebung "
            "von XRechnung-, ZUGFeRD- und Factur-X-XML-Dateien und ersetzt keine Rechts- oder Steuerberatung."
        )
        all_rules_href = "/de/regeln/"
        all_rules_label = "Alle 50 Fehler-Guides"
    else:
        disclaimer = (
            "Technical Disclaimer: This KoSIT / EN 16931 reference assists with technical XML troubleshooting for "
            "XRechnung, ZUGFeRD, and Factur-X invoices and does not constitute legal or tax advice."
        )
        all_rules_href = "/rules/"
        all_rules_label = "All 50 Error Fix Guides"

    return f"""<footer>
  <div class="container">
    <div class="footer-flex">
      <div>© 2026 <a href="/">LocalTools Studio</a> · 100% Local EU E-Invoice Tools</div>
      <div>
        <a href="/tools/eu-einvoice-woocommerce/">EU E-Invoice for WooCommerce</a> ·
        <a href="{all_rules_href}">{html.escape(all_rules_label)}</a> ·
        <a href="/privacy.html">Privacy</a>
      </div>
    </div>
    <p style="font-size:12px;color:var(--muted);margin:0;">{html.escape(disclaimer)}</p>
  </div>
</footer>"""


def render_detail_page(rule: dict, lang: str, related: list[dict]) -> str:
    is_de = lang == "de"
    slug = rule["slug"]
    rule_id = rule["id"]
    en_rel = f"/rules/{slug}/"
    de_rel = f"/de/regeln/{slug}/"
    en_url = f"{SITE_ORIGIN}{en_rel}"
    de_url = f"{SITE_ORIGIN}{de_rel}"
    canonical_url = de_url if is_de else en_url

    title_core = rule["title_de"] if is_de else rule["title_en"]
    page_title = (
        f"{title_core} — Lösung & XML-Beispiel | LocalTools Studio"
        if is_de
        else f"{title_core} — Fix Guide & XML Example | LocalTools Studio"
    )
    summary = rule["summary_de"] if is_de else rule["summary_en"]
    official_rule = rule["official_rule_de"] if is_de else rule["official_rule_en"]
    cause = rule["cause_de"] if is_de else rule["cause_en"]
    steps = rule["steps_de"] if is_de else rule["steps_en"]
    faqs = rule["faqs_de"] if is_de else rule["faqs_en"]
    group_label = rule["group_label_de"] if is_de else rule["group_label_en"]

    tech_article_ld = {
        "@context": "https://schema.org",
        "@type": "TechArticle",
        "headline": title_core,
        "description": summary,
        "inLanguage": lang,
        "datePublished": PUBLISHED_ISO,
        "dateModified": PUBLISHED_ISO,
        "mainEntityOfPage": canonical_url,
        "proficiencyLevel": "Intermediate",
        "dependencies": f"{rule['standard']} ({rule['syntax']})",
        "keywords": ", ".join([rule_id, rule["standard"], "EN 16931", "XRechnung 3.0", "ZUGFeRD"] + rule["bt_refs"]),
        "author": {
            "@type": "Organization",
            "name": "LocalTools Studio",
            "url": SITE_ORIGIN,
        },
        "publisher": {
            "@type": "Organization",
            "name": "LocalTools Studio",
            "url": SITE_ORIGIN,
        },
    }

    faq_ld = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": item["q"],
                "acceptedAnswer": {
                    "@type": "Answer",
                    "text": item["a"],
                },
            }
            for item in faqs
        ],
    }

    sev_class = "pill-fatal" if rule["severity"] == "fatal" else "pill-warning"
    sev_text = (
        "Schweregrad: Fatal (Abbruch)"
        if is_de and rule["severity"] == "fatal"
        else (
            "Schweregrad: Warnung / Hinweis"
            if is_de
            else f"Severity: {rule['severity'].upper()}"
        )
    )
    bt_pills = "".join(
        f'<span class="pill pill-bt">{html.escape(bt)}</span>' for bt in rule["bt_refs"]
    )
    inspector_url = f"/tools/eu-einvoice-woocommerce/?rule={html.escape(rule_id)}#xml-inspector"
    index_href = "/de/regeln/" if is_de else "/rules/"

    steps_html = "".join(f"<li>{html.escape(s)}</li>" for s in steps)
    faqs_html = "".join(
        f'<article class="faq-card"><h3>{html.escape(f["q"])}</h3><p>{html.escape(f["a"])}</p></article>'
        for f in faqs
    )

    related_cards = []
    for rel in related:
        rel_href = f"/de/regeln/{rel['slug']}/" if is_de else f"/rules/{rel['slug']}/"
        rel_title = rel["title_de"] if is_de else rel["title_en"]
        rel_desc = rel["summary_de"] if is_de else rel["summary_en"]
        related_cards.append(
            f'<a class="rule-card" href="{rel_href}">'
            f'<span class="rule-card-id">{html.escape(rel["id"])}</span>'
            f'<span class="rule-card-title">{html.escape(rel_title)}</span>'
            f'<span class="rule-card-desc">{html.escape(rel_desc)}</span>'
            f"</a>"
        )
    related_html = "\n".join(related_cards)

    # Labels
    lbl_index = "50 Fehler-Guides" if is_de else "50 Error Fix Guides"
    lbl_spec = "Offizielle Regeldefinition" if is_de else "Official Business Rule"
    lbl_cause = "Ursache in WooCommerce, ERP & XML-Generatoren" if is_de else "Root Cause in WooCommerce, ERP & XML Generators"
    lbl_xml = "Fehlerhaftes XML vs. Korrigiertes XML" if is_de else "Broken XML vs. Fixed Valid XML"
    lbl_bad = f"Fehlerhaftes XML (löst {rule_id} aus)" if is_de else f"Invalid XML (Triggers {rule_id})"
    lbl_good = f"Korrigiertes XML (besteht {rule_id})" if is_de else f"Fixed Valid XML (Passes {rule_id})"
    lbl_steps = "Schritt-für-Schritt-Behebung (WooCommerce & ERP)" if is_de else "Step-by-Step Fix (WooCommerce & ERP)"
    lbl_cta_h = f"XML-Datei für {rule_id} jetzt 100 % lokal prüfen" if is_de else f"Validate Your XML for {rule_id} 100% Locally"
    lbl_cta_p = (
        "Prüfen Sie Guideline-URN, Verkäufer-/Käuferfelder, Umsatzsteuer-Aufschlüsselung und Summen direkt im Browser – ohne Cloud-Upload. "
        "Oder erzeugen Sie gültige ZUGFeRD-2.5-, Factur-X-1.09- und XRechnung-3.0-Rechnungen direkt in WooCommerce."
        if is_de
        else "Inspect Guideline URN, seller/buyer fields, VAT breakdown, and totals inside your browser with zero file upload — "
        "or generate compliant ZUGFeRD 2.5, Factur-X 1.09, and XRechnung 3.0 invoices locally in WooCommerce."
    )
    lbl_cta_btn1 = f"XML lokal prüfen ({rule_id})" if is_de else f"Open Local XML Inspector ({rule_id})"
    lbl_cta_btn2 = "Alle 50 Fehler-Guides" if is_de else "Browse All 50 Error Guides"
    lbl_cta_btn3 = "WooCommerce Plugin & Pro (2027 Einführungspreis)" if is_de else "WooCommerce Plugin & Pro (2027 Launch Price)"
    lbl_faq = f"Häufige Fragen zu {rule_id}" if is_de else f"Frequently Asked Questions ({rule_id})"
    lbl_rel = f"Verwandte Regeln in „{group_label}“" if is_de else f"Related Rules in {group_label}"

    body = f"""<body>
{render_header(lang, en_rel, de_rel)}
<main>
  <div class="container">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="/">LocalTools Studio</a><span>/</span>
      <a href="/tools/eu-einvoice-woocommerce/">EU E-Invoice</a><span>/</span>
      <a href="{index_href}">{html.escape(lbl_index)}</a><span>/</span>
      <span aria-current="page">{html.escape(rule_id)}</span>
    </nav>

    <div class="meta-row">
      <span class="pill {sev_class}">{html.escape(sev_text)}</span>
      <span class="pill pill-std">{html.escape(rule['standard'])}</span>
      <span class="pill">{html.escape(rule['syntax'])}</span>
      {bt_pills}
    </div>

    <h1>{html.escape(title_core)}</h1>
    <p class="lead">{html.escape(summary)}</p>

    <div class="spec-quote">
      <strong>{html.escape(lbl_spec)} · {html.escape(rule_id)}</strong>
      {html.escape(official_rule)}
    </div>

    <h2>{html.escape(lbl_cause)}</h2>
    <p>{html.escape(cause)}</p>

    <h2>{html.escape(lbl_xml)}</h2>
    <div class="xml-compare">
      <div class="xml-card bad">
        <div class="xml-card-head"><span>✕ {html.escape(lbl_bad)}</span><span>XML</span></div>
        <pre><code>{html.escape(rule['bad_xml'])}</code></pre>
      </div>
      <div class="xml-card good">
        <div class="xml-card-head"><span>✓ {html.escape(lbl_good)}</span><span>XML</span></div>
        <pre><code>{html.escape(rule['good_xml'])}</code></pre>
      </div>
    </div>

    <h2>{html.escape(lbl_steps)}</h2>
    <ol class="steps-list">
      {steps_html}
    </ol>

    <section class="cta-box" aria-label="Local XML Inspector CTA">
      <h2>{html.escape(lbl_cta_h)}</h2>
      <p>{html.escape(lbl_cta_p)}</p>
      <div class="cta-actions">
        <a class="btn btn-primary" href="{inspector_url}">{html.escape(lbl_cta_btn1)}</a>
        <a class="btn btn-ghost" href="{index_href}">{html.escape(lbl_cta_btn2)}</a>
        <a class="btn btn-ghost" href="/tools/eu-einvoice-woocommerce/#pricing">{html.escape(lbl_cta_btn3)}</a>
      </div>
    </section>

    <h2>{html.escape(lbl_faq)}</h2>
    <div class="faq-list">
      {faqs_html}
    </div>

    <h2>{html.escape(lbl_rel)}</h2>
    <div class="related-grid">
      {related_html}
    </div>
  </div>
</main>
{render_footer(lang)}
</body>
</html>
"""
    return (
        render_head(
            lang=lang,
            title=page_title,
            description=summary,
            canonical_url=canonical_url,
            en_url=en_url,
            de_url=de_url,
            tech_article_ld=tech_article_ld,
            faq_ld=faq_ld,
        )
        + "\n"
        + body
    )


def render_index_page(rules: list[dict], lang: str) -> str:
    is_de = lang == "de"
    en_rel = "/rules/"
    de_rel = "/de/regeln/"
    en_url = f"{SITE_ORIGIN}{en_rel}"
    de_url = f"{SITE_ORIGIN}{de_rel}"
    canonical_url = de_url if is_de else en_url

    if is_de:
        title = "50 KoSIT / EN 16931 E-Rechnung Fehler-Guides (XRechnung 3.0 & ZUGFeRD) | LocalTools Studio"
        h1 = "50 KoSIT / EN 16931 Fehler-Guides für XRechnung 3.0 & ZUGFeRD"
        desc = (
            "Komplette deutschsprachige Referenz für 50 häufige KoSIT- und EN-16931-Validierungsfehler "
            "(BR-DE, BR-CO, BR-S, BR-AE, BR-E, BR-IC, BR-CL, BR-DEC) mit fehlerhaftem vs. korrigiertem XML und WooCommerce-Anleitung."
        )
        search_ph = "Regel-ID, BT-Feld oder Stichwort filtern (z. B. BR-DE-15, IBAN, BT-119, Reverse Charge)..."
        cta_h = "Eigene E-Rechnung lokal im Browser validieren"
        cta_p = "Laden Sie Ihre CII-XML-Datei im kostenlosen LocalTools XML-Prüfer – 100 % lokal ohne Server-Upload."
        cta_btn = "Zum lokalen XML-Prüfer"
        faqs = [
            {
                "q": "Welche Standards decken diese 50 Fehler-Guides ab?",
                "a": "Alle 50 Guides decken offizielle KoSIT-XRechnung-3.0.2-Regeln (BR-DE-*, gültig mindestens bis 31.07.2027) sowie europaweite CEN-EN-16931-Regeln (BR-CO, BR-S, BR-AE, BR-E, BR-IC, BR-CL, BR-DEC) für ZUGFeRD 2.3–2.5 und Factur-X 1.07–1.09 (CII & UBL 2.1) ab. Die ab 04.01.2027 geltende Version ZUGFeRD 2.6 / Factur-X 1.10 (CII D25A-1) sowie XRechnung 4.0 (EN 16931-1:2026, voraussichtlich Frühjahr 2027) sind für Pro v2.0 eingeplant.",
            },
            {
                "q": "Gefährden XML-Validierungsfehler automatisch den Vorsteuerabzug?",
                "a": "Nach aktuellem BMF-Stand (Okt. & Anfang Dez. 2026) bleibt der Vorsteuerabzug derzeit grundsätzlich erhalten, solange die Rechnung alle gesetzlichen Pflichtangaben nach § 14 Abs. 4 UStG vollständig und richtig enthält – rein technische Formatwarnungen führen nicht automatisch zum Ausschluss. Fehlen jedoch echte gesetzliche Pflichtangaben (etwa Steuernummer/USt-IdNr. in BR-DE-16 oder Leistungsdatum in BR-DE-TMP-32) oder schlagen fatale KoSIT-Regeln fehl, weisen Empfängerportale die E-Rechnung dennoch ab und verzögern die Auszahlung.",
            },
            {
                "q": "Was gilt 2027 für ZUGFeRD 2.6 (D25A-1) und die BMF-Übergangsregeln vom 03.12.2026?",
                "a": "ZUGFeRD 2.6 / Factur-X 1.10 wurde am 08.12.2026 veröffentlicht (gültig ab 04.01.2027, CII-Syntax D25A-1; neue Brutto-Einzelpreise werden in Deutschland derzeit nicht empfohlen) und ist Teil unserer Pro-v2.0-Roadmap (v1.0.0 bleibt für ZUGFeRD 2.5 / Factur-X 1.09 getestet). Zudem stellte das BMF im Schreiben vom 03.12.2026 an den DStV klar: (1) Leistungen aus 2025–2026 dürfen unter Wahrung der gesetzlichen 6-monatigen Rechnungsstellungsfrist noch bis 30.06.2027 per Papier oder (mit Zustimmung) PDF abgerechnet werden (auch bei >800.000 € Umsatz); (2) Unternehmen bis 800.000 € Vorjahresumsatz können noch bis 31.12.2027 Papier/PDF (mit Zustimmung) nutzen; und (3) Brutto-Webshops dürfen bis 31.12.2027 steuersatzweise Summen im strukturierten Datensatz angeben, sofern eine lesbare Einzelaufstellung als Anhang eingebettet ist.",
            },
        ]
        spec_notice_html = (
            '<aside class="spec-quote" aria-label="Hinweis zu Normversionen 2027">'
            "<strong>Stand der Normen &amp; BMF-Übergang (Update 29.12.2026)</strong>"
            "Ab <strong>01.01.2027</strong> gilt die deutsche B2B-Ausstellungspflicht für Vorjahresumsätze <strong>&gt;800.000 €</strong> (bei <strong>≤800.000 €</strong> noch Papier/PDF mit Zustimmung bis <strong>31.12.2027</strong> zulässig). "
            "Zwar bleibt der <strong>Vorsteuerabzug</strong> derzeit unberührt, solange sämtliche gesetzlichen Pflichtangaben (§ 14 Abs. 4 UStG) enthalten sind; fehlerhafte KoSIT- oder EN-16931-XML-Dateien führen im B2B-Alltag dennoch zu automatischen Rechnungsabweisungen und Zahlungsverzögerungen. "
            "Aktuell in v1.0.0 getestet: <strong>ZUGFeRD 2.5 / Factur-X 1.09</strong> sowie <strong>XRechnung 3.0.2</strong> (mindestens bis <strong>31.07.2027</strong> gültig). "
            "<strong>ZUGFeRD 2.6 / Factur-X 1.10</strong> (08.12.2026 veröffentlicht, gültig ab <strong>04.01.2027</strong>, CII-Syntax <code>D25A-1</code>; neue Brutto-Einzelpreise in Deutschland derzeit nicht empfohlen) "
            "und <strong>XRechnung 4.0</strong> (EN 16931-1:2026, erwartet Frühjahr 2027) befinden sich auf der <strong>Pro-v2.0-Roadmap</strong>. "
            "Laut BMF-Schreiben vom <strong>03.12.2026</strong> an den DStV dürfen Leistungen aus 2025–2026 unter Wahrung der gesetzlichen 6-monatigen Rechnungsstellungsfrist noch bis <strong>30.06.2027</strong> per Papier oder (mit Zustimmung) PDF abgerechnet werden; Brutto-Webshops dürfen bis <strong>31.12.2027</strong> steuersatzweise Summen im strukturierten Datensatz mit lesbarer Einzelaufstellung als Anhang nutzen. "
            '<br /><span style="font-size:13px;color:var(--muted);">Quellen: '
            '<a href="https://fnfe-mpe.org/factur-x/factur-x_en/" target="_blank" rel="noopener noreferrer">FNFE-MPE Factur-X ↗</a> · '
            '<a href="https://drpeppol.com/news/germany/ferd-publishes-zugferd-2-6-effective-4-january-2027" target="_blank" rel="noopener noreferrer">FeRD ZUGFeRD 2.6 ↗</a> · '
            '<a href="https://www.ihk-muenchen.de/ratgeber/aenderungen-zum-jahreswechsel/" target="_blank" rel="noopener noreferrer">IHK München (BMF 30.06.2027) ↗</a></span>'
            "</aside>"
        )
    else:
        title = "50 KoSIT / EN 16931 E-Invoice Error Fix Guides (XRechnung 3.0 & ZUGFeRD) | LocalTools Studio"
        h1 = "50 KoSIT / EN 16931 E-Invoice Error Fix Guides (XRechnung 3.0 & ZUGFeRD)"
        desc = (
            "Complete troubleshooting directory for 50 real KoSIT XRechnung 3.0 and EN 16931 validation rules "
            "(BR-DE, BR-CO, BR-S, BR-AE, BR-E, BR-IC, BR-CL, BR-DEC) with broken vs. fixed XML examples and WooCommerce steps."
        )
        search_ph = "Filter by rule ID, BT field, or keyword (e.g., BR-DE-15, IBAN, BT-119, Reverse Charge)..."
        cta_h = "Inspect Your E-Invoice XML 100% Locally in Your Browser"
        cta_p = "Drop your CII XML invoice into our free browser-local XML Inspector — zero uploads, zero cloud tracking."
        cta_btn = "Open Free Local XML Inspector"
        faqs = [
            {
                "q": "Which European e-invoicing standards do these 50 error fix guides cover?",
                "a": "They cover Germany's KoSIT XRechnung 3.0.2 CIUS rules (BR-DE-*, valid at least through 2027-07-31) and pan-European EN 16931 Schematron rules (BR-CO, BR-S, BR-AE, BR-E, BR-IC, BR-CL, BR-DEC) across ZUGFeRD 2.3–2.5 and Factur-X 1.07–1.09 (CII & UBL 2.1). ZUGFeRD 2.6 / Factur-X 1.10 (CII D25A-1, effective 2027-01-04) and XRechnung 4.0 (EN 16931-1:2026, expected Spring 2027) are tracked on the Pro v2.0 roadmap.",
            },
            {
                "q": "Do XML Schematron errors automatically block German input VAT deduction (Vorsteuerabzug)?",
                "a": "Under Germany's BMF guidance (Oct & early Dec 2026), input VAT deduction (Vorsteuerabzug) currently remains unaffected as long as the invoice contains all statutory mandatory VAT details (§14(4) UStG) — minor technical format warnings alone do not automatically void it. However, missing statutory fields (such as Seller Tax/VAT ID in BR-DE-16 or supply date in BR-DE-TMP-32) or fatal KoSIT errors still trigger automated buyer AP rejections and payment holds, so fixing XML rules before 2027-01-01 is critical.",
            },
            {
                "q": "What changes in 2027 for ZUGFeRD 2.6 (D25A-1) and Germany's BMF Dec 3, 2026 transition rules?",
                "a": "Published 2026-12-08 and effective 2027-01-04, ZUGFeRD 2.6 / Factur-X 1.10 upgrades CII syntax to D25A-1 with updated validation rules (Germany currently advises against enabling the new gross unit price field) — planned for Pro v2.0, while v1.0.0 remains tested on ZUGFeRD 2.5 / Factur-X 1.09. Separately, under Germany's BMF letter of Dec 3, 2026 to the DStV: (1) 2025–2026 supplies may still be invoiced via paper or consented PDF until 2027-06-30 within the statutory 6-month invoicing deadline (even above €800k turnover); (2) businesses at or below €800k 2026 turnover may use paper/PDF (with consent) through 2027-12-31; and (3) gross-pricing shops may use tax-rate-aggregated structured totals through 2027-12-31 if a readable itemized attachment is embedded.",
            },
        ]
        spec_notice_html = (
            '<aside class="spec-quote" aria-label="2027 Specification &amp; BMF Transition Update">'
            "<strong>2027 Specification &amp; BMF Transition Status (Updated 2026-12-29)</strong>"
            "Starting <strong>2027-01-01</strong>, German B2B issuance becomes mandatory for prior-year turnover <strong>&gt;€800k</strong> (businesses at <strong>≤€800k</strong> may keep using paper/PDF with consent through <strong>2027-12-31</strong>). "
            "While input VAT deduction (<em>Vorsteuerabzug</em>) currently remains unaffected if an invoice contains all statutory mandatory VAT elements (§14(4) UStG), failing KoSIT / EN 16931 rules still causes automated buyer ERP rejections and payment delays. "
            "Tested &amp; supported in v1.0.0: <strong>ZUGFeRD 2.5 / Factur-X 1.09</strong> and <strong>XRechnung 3.0.2</strong> (valid at least through <strong>2027-07-31</strong>). "
            "<strong>ZUGFeRD 2.6 / Factur-X 1.10</strong> (published 2026-12-08, effective <strong>2027-01-04</strong>, CII syntax <code>D25A-1</code>; new gross unit price field not recommended in Germany) "
            "and <strong>XRechnung 4.0</strong> (EN 16931-1:2026, expected Spring 2027) are <strong>Roadmap / Planned for Pro v2.0</strong>. "
            "Per the BMF letter of <strong>2026-12-03</strong> to the DStV, 2025–2026 supplies may still be billed on paper or consented PDF until <strong>2027-06-30</strong> within the statutory 6-month invoicing deadline, and gross-pricing shops may enter tax-rate-aggregated structured totals through <strong>2027-12-31</strong> when a readable itemized breakdown is embedded as an attachment. "
            '<br /><span style="font-size:13px;color:var(--muted);">References: '
            '<a href="https://fnfe-mpe.org/factur-x/factur-x_en/" target="_blank" rel="noopener noreferrer">FNFE-MPE Factur-X ↗</a> · '
            '<a href="https://drpeppol.com/news/germany/ferd-publishes-zugferd-2-6-effective-4-january-2027" target="_blank" rel="noopener noreferrer">FeRD ZUGFeRD 2.6 ↗</a> · '
            '<a href="https://www.ihk-muenchen.de/ratgeber/aenderungen-zum-jahreswechsel/" target="_blank" rel="noopener noreferrer">IHK München (BMF 2027-06-30) ↗</a></span>'
            "</aside>"
        )

    tech_article_ld = {
        "@context": "https://schema.org",
        "@type": "TechArticle",
        "headline": h1,
        "description": desc,
        "inLanguage": lang,
        "datePublished": PUBLISHED_ISO,
        "dateModified": INDEX_MODIFIED_ISO,
        "mainEntityOfPage": canonical_url,
        "keywords": "KoSIT validator errors, EN 16931 Schematron, XRechnung 3.0.2 BR-DE, ZUGFeRD 2.5 2.6 D25A-1 XML errors, Factur-X 1.10, WooCommerce e-invoice",
        "author": {"@type": "Organization", "name": "LocalTools Studio", "url": SITE_ORIGIN},
        "publisher": {"@type": "Organization", "name": "LocalTools Studio", "url": SITE_ORIGIN},
    }
    faq_ld = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": f["q"], "acceptedAnswer": {"@type": "Answer", "text": f["a"]}}
            for f in faqs
        ],
    }

    groups_order = [
        ("br-de", "XRechnung 3.0 / German CIUS (BR-DE)" if not is_de else "XRechnung 3.0 / Deutscher CIUS (BR-DE)"),
        ("br-co", "EN 16931 Calculation & Consistency (BR-CO)" if not is_de else "EN 16931 Berechnung & Konsistenz (BR-CO)"),
        ("br-s", "Standard-Rated VAT Rules (BR-S)" if not is_de else "Regelbesteuerung / Standard-USt (BR-S)"),
        ("br-vat-special", "Reverse Charge, Exempt & Intra-EU (BR-AE / BR-E / BR-IC)" if not is_de else "Reverse Charge, Befreiung & EU-Lieferung (BR-AE / BR-E / BR-IC)"),
        ("br-cl-dec", "Code Lists & Decimal Precision (BR-CL / BR-DEC)" if not is_de else "Codelisten & Nachkommastellen (BR-CL / BR-DEC)"),
    ]

    group_pills = []
    sections_html = []
    for g_key, g_title in groups_order:
        g_rules = [r for r in rules if r["group"] == g_key]
        group_pills.append(
            f'<a class="group-pill" href="#group-{g_key}">{html.escape(g_title)} ({len(g_rules)})</a>'
        )
        cards = []
        for r in g_rules:
            href = f"/de/regeln/{r['slug']}/" if is_de else f"/rules/{r['slug']}/"
            r_title = r["title_de"] if is_de else r["title_en"]
            r_sum = r["summary_de"] if is_de else r["summary_en"]
            search_haystack = " ".join([r["id"], r_title, r_sum, r["standard"]] + r["bt_refs"]).lower()
            cards.append(
                f'<a class="rule-card" href="{href}" data-search="{html.escape(search_haystack)}">'
                f'<span class="rule-card-id">{html.escape(r["id"])} · {html.escape(" / ".join(r["bt_refs"][:3]))}</span>'
                f'<span class="rule-card-title">{html.escape(r_title)}</span>'
                f'<span class="rule-card-desc">{html.escape(r_sum)}</span>'
                f"</a>"
            )
        sections_html.append(
            f'<section class="rule-group" id="group-{g_key}">'
            f'<h2>{html.escape(g_title)}</h2>'
            f'<div class="index-grid">{"".join(cards)}</div>'
            f"</section>"
        )

    faqs_html = "".join(
        f'<article class="faq-card"><h3>{html.escape(f["q"])}</h3><p>{html.escape(f["a"])}</p></article>'
        for f in faqs
    )
    lbl_faq = "Häufige Fragen" if is_de else "Frequently Asked Questions"
    lbl_count = "50 Regeln sichtbar" if is_de else "50 rules shown"

    body = f"""<body>
{render_header(lang, en_rel, de_rel)}
<main>
  <div class="container">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="/">LocalTools Studio</a><span>/</span>
      <a href="/tools/eu-einvoice-woocommerce/">EU E-Invoice</a><span>/</span>
      <span aria-current="page">{'50 Fehler-Guides' if is_de else '50 Error Fix Guides'}</span>
    </nav>

    <div class="meta-row">
      <span class="pill pill-std">50 KoSIT / EN 16931 Rules</span>
      <span class="pill">XRechnung 3.0.2 (4.0 Planned)</span>
      <span class="pill">ZUGFeRD 2.5 / Factur-X 1.09 (2.6 / 1.10 Planned)</span>
      <span class="pill">CII &amp; UBL 2.1</span>
    </div>

    <h1>{html.escape(h1)}</h1>
    <p class="lead">{html.escape(desc)}</p>

    {spec_notice_html}

    <div class="search-bar">
      <input class="search-input" id="ruleSearch" type="search" placeholder="{html.escape(search_ph)}" aria-label="Filter rules" />
      <span class="pill" id="ruleCount">{html.escape(lbl_count)}</span>
    </div>

    <div class="group-pills">
      {"".join(group_pills)}
    </div>

    {"".join(sections_html)}

    <section class="cta-box">
      <h2>{html.escape(cta_h)}</h2>
      <p>{html.escape(cta_p)}</p>
      <div class="cta-actions">
        <a class="btn btn-primary" href="/tools/eu-einvoice-woocommerce/#xml-inspector">{html.escape(cta_btn)}</a>
        <a class="btn btn-ghost" href="/tools/eu-einvoice-woocommerce/#pricing">WooCommerce Free Core &amp; Pro</a>
      </div>
    </section>

    <h2>{html.escape(lbl_faq)}</h2>
    <div class="faq-list">
      {faqs_html}
    </div>
  </div>
</main>
{render_footer(lang)}
<script>
(function () {{
  const input = document.getElementById("ruleSearch");
  const countEl = document.getElementById("ruleCount");
  const cards = Array.from(document.querySelectorAll(".rule-card[data-search]"));
  const groups = Array.from(document.querySelectorAll(".rule-group"));
  const suffix = {json.dumps(" Regeln sichtbar" if is_de else " rules shown")};
  if (!input) return;
  input.addEventListener("input", function () {{
    const q = input.value.trim().toLowerCase();
    let visible = 0;
    cards.forEach(function (card) {{
      const show = !q || card.getAttribute("data-search").indexOf(q) !== -1;
      card.style.display = show ? "" : "none";
      if (show) visible++;
    }});
    groups.forEach(function (grp) {{
      const anyVisible = Array.from(grp.querySelectorAll(".rule-card")).some(function (c) {{
        return c.style.display !== "none";
      }});
      grp.style.display = anyVisible ? "" : "none";
    }});
    if (countEl) countEl.textContent = visible + suffix;
  }});
}})();
</script>
</body>
</html>
"""
    return (
        render_head(
            lang=lang,
            title=title,
            description=desc,
            canonical_url=canonical_url,
            en_url=en_url,
            de_url=de_url,
            tech_article_ld=tech_article_ld,
            faq_ld=faq_ld,
        )
        + "\n"
        + body
    )


def update_sitemap_idempotently(new_entries: dict[str, tuple[str, str]]) -> tuple[int, int]:
    """
    Parse existing sitemap.xml, preserve all existing non-generated <url> entries intact,
    and idempotently merge new_entries ({loc: (lastmod, priority)}), sorted by loc.
    Returns (preserved_count, total_count).
    """
    existing: dict[str, tuple[str, str]] = {}
    if SITEMAP_PATH.exists():
        tree = ET.parse(SITEMAP_PATH)
        root = tree.getroot()
        for url_el in root.findall(f"{{{SITEMAP_NS}}}url"):
            loc_el = url_el.find(f"{{{SITEMAP_NS}}}loc")
            if loc_el is None or not (loc_el.text and loc_el.text.strip()):
                continue
            loc = loc_el.text.strip()
            lastmod_el = url_el.find(f"{{{SITEMAP_NS}}}lastmod")
            prio_el = url_el.find(f"{{{SITEMAP_NS}}}priority")
            lastmod = lastmod_el.text.strip() if (lastmod_el is not None and lastmod_el.text) else TODAY_ISO
            prio = prio_el.text.strip() if (prio_el is not None and prio_el.text) else "0.5"
            existing[loc] = (lastmod, prio)

    original_non_new = {k: v for k, v in existing.items() if k not in new_entries}
    if all(loc in existing for loc in new_entries):
        return len(original_non_new), len(existing)
    merged: dict[str, tuple[str, str]] = {}
    merged.update(original_non_new)
    merged.update(new_entries)

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<urlset xmlns="{SITEMAP_NS}">',
    ]
    for loc in sorted(merged.keys()):
        lastmod, prio = merged[loc]
        lines.append(
            f"  <url><loc>{html.escape(loc)}</loc><lastmod>{html.escape(lastmod)}</lastmod><priority>{html.escape(prio)}</priority></url>"
        )
    lines.append("</urlset>\n")
    SITEMAP_PATH.write_text("\n".join(lines), encoding="utf-8")
    return len(original_non_new), len(merged)


def main() -> None:
    payload = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    rules: list[dict] = payload["rules"]
    assert len(rules) == 50, f"Expected 50 rules, found {len(rules)}"

    by_group: dict[str, list[dict]] = {}
    for r in rules:
        by_group.setdefault(r["group"], []).append(r)

    new_sitemap_entries: dict[str, tuple[str, str]] = {}
    generated_count = 0

    # 1. Two index pages
    en_index_path = REPO_ROOT / "rules" / "index.html"
    de_index_path = REPO_ROOT / "de" / "regeln" / "index.html"
    en_index_path.parent.mkdir(parents=True, exist_ok=True)
    de_index_path.parent.mkdir(parents=True, exist_ok=True)
    en_index_path.write_text(render_index_page(rules, "en"), encoding="utf-8")
    de_index_path.write_text(render_index_page(rules, "de"), encoding="utf-8")
    new_sitemap_entries[f"{SITE_ORIGIN}/rules/"] = (TODAY_ISO, "0.85")
    new_sitemap_entries[f"{SITE_ORIGIN}/de/regeln/"] = (TODAY_ISO, "0.85")
    generated_count += 2

    # 2. 50 EN + 50 DE detail pages
    for rule in rules:
        slug = rule["slug"]
        related = get_related_rules(rule, by_group)

        en_file = REPO_ROOT / "rules" / slug / "index.html"
        de_file = REPO_ROOT / "de" / "regeln" / slug / "index.html"
        en_file.parent.mkdir(parents=True, exist_ok=True)
        de_file.parent.mkdir(parents=True, exist_ok=True)

        en_file.write_text(render_detail_page(rule, "en", related), encoding="utf-8")
        de_file.write_text(render_detail_page(rule, "de", related), encoding="utf-8")

        new_sitemap_entries[f"{SITE_ORIGIN}/rules/{slug}/"] = (TODAY_ISO, "0.75")
        new_sitemap_entries[f"{SITE_ORIGIN}/de/regeln/{slug}/"] = (TODAY_ISO, "0.75")
        generated_count += 2

    preserved, total = update_sitemap_idempotently(new_sitemap_entries)
    print(f"Generated {generated_count} bilingual HTML pages (2 index + 100 rule detail pages).")
    print(f"Updated sitemap.xml idempotently: {preserved} original URLs preserved + {len(new_sitemap_entries)} rule URLs = {total} total URLs.")


if __name__ == "__main__":
    main()
