#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Local automated verification suite for LocalTools Studio EU E-Invoice P0 Upgrade.
Checks all 7 required acceptance gates and prints a structured PASS/FAIL report.
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET


SITE_ORIGIN = "https://localtoolsstudio.xyz"
REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = REPO_ROOT / "data" / "einvoice_rules.json"
SITEMAP_PATH = REPO_ROOT / "sitemap.xml"
LANDING_PATH = REPO_ROOT / "tools" / "eu-einvoice-woocommerce" / "index.html"
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"

EXPECTED_RULE_IDS = [
    # BR-DE-* (20)
    "BR-DE-1", "BR-DE-2", "BR-DE-3", "BR-DE-4", "BR-DE-5",
    "BR-DE-6", "BR-DE-7", "BR-DE-8", "BR-DE-9", "BR-DE-14",
    "BR-DE-15", "BR-DE-16", "BR-DE-18", "BR-DE-19", "BR-DE-21",
    "BR-DE-22", "BR-DE-23-a", "BR-DE-25-a", "BR-DE-26", "BR-DE-TMP-32",
    # BR-CO-* (12)
    "BR-CO-03", "BR-CO-04", "BR-CO-09", "BR-CO-10", "BR-CO-13", "BR-CO-14",
    "BR-CO-15", "BR-CO-16", "BR-CO-17", "BR-CO-18", "BR-CO-25", "BR-CO-26",
    # BR-S-* (6)
    "BR-S-01", "BR-S-02", "BR-S-05", "BR-S-08", "BR-S-09", "BR-S-10",
    # BR-AE-* / BR-E-* / BR-IC-* (8)
    "BR-AE-01", "BR-AE-02", "BR-AE-05", "BR-AE-10",
    "BR-E-05", "BR-E-10", "BR-IC-02", "BR-IC-10",
    # BR-CL-* / BR-DEC-* (4)
    "BR-CL-01", "BR-CL-16", "BR-CL-23", "BR-DEC-14",
]


def url_to_local_file(url: str) -> Path:
    assert url.startswith(SITE_ORIGIN), f"URL does not match site origin: {url}"
    rel = url[len(SITE_ORIGIN):].lstrip("/")
    if rel == "" or rel.endswith("/"):
        return REPO_ROOT / rel / "index.html"
    return REPO_ROOT / rel


def collect_expected_pages(slugs: list[str]) -> list[tuple[Path, str, str, str]]:
    """Return list of (file_path, expected_canonical, expected_en_url, expected_de_url)."""
    pages: list[tuple[Path, str, str, str]] = [
        (
            REPO_ROOT / "rules" / "index.html",
            f"{SITE_ORIGIN}/rules/",
            f"{SITE_ORIGIN}/rules/",
            f"{SITE_ORIGIN}/de/regeln/",
        ),
        (
            REPO_ROOT / "de" / "regeln" / "index.html",
            f"{SITE_ORIGIN}/de/regeln/",
            f"{SITE_ORIGIN}/rules/",
            f"{SITE_ORIGIN}/de/regeln/",
        ),
    ]
    for slug in slugs:
        en_url = f"{SITE_ORIGIN}/rules/{slug}/"
        de_url = f"{SITE_ORIGIN}/de/regeln/{slug}/"
        pages.append((REPO_ROOT / "rules" / slug / "index.html", en_url, en_url, de_url))
        pages.append((REPO_ROOT / "de" / "regeln" / slug / "index.html", de_url, en_url, de_url))
    return pages


def run_git(args: list[str]) -> str:
    res = subprocess.run(
        ["git", "-C", str(REPO_ROOT)] + args,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return res.stdout


def main() -> int:
    results: list[tuple[int, str, bool, str]] = []

    # Load rule dataset
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    rules = data["rules"]
    rule_ids = [r["id"] for r in rules]
    slugs = [r["slug"] for r in rules]
    assert rule_ids == EXPECTED_RULE_IDS, "Dataset rule IDs do not match the 50 expected rules!"

    pages = collect_expected_pages(slugs)
    assert len(pages) == 102

    # --- CHECK 1: All 102 static HTML files exist and are non-empty (+ no internal docs/ leaked) ---
    missing_or_empty = []
    for path, *_ in pages:
        if not path.exists() or path.stat().st_size == 0:
            missing_or_empty.append(str(path))
    docs_leaked = (REPO_ROOT / "docs").exists()
    c1_ok = len(missing_or_empty) == 0 and not docs_leaked
    results.append((
        1,
        "102 static HTML files exist & non-empty (no internal docs/ in public repo)",
        c1_ok,
        f"Verified {len(pages)}/102 HTML pages and confirmed no internal docs/ directory in public repo"
        if c1_ok
        else f"Missing/empty: {missing_or_empty[:5]} | docs_leaked={docs_leaked}",
    ))

    # --- CHECK 2: TechArticle & FAQPage JSON-LD parseable on every page ---
    jsonld_re = re.compile(r'<script\s+type="application/ld\+json">\s*(.*?)\s*</script>', re.S)
    jsonld_errors = []
    for path, *_ in pages:
        text = path.read_text(encoding="utf-8")
        blocks = jsonld_re.findall(text)
        types_found = set()
        for idx, raw in enumerate(blocks):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict) and "@type" in parsed:
                    types_found.add(parsed["@type"])
                    if parsed["@type"] == "FAQPage" and len(parsed.get("mainEntity", [])) < 2:
                        jsonld_errors.append(f"{path}: FAQPage has <2 entries")
            except Exception as exc:
                jsonld_errors.append(f"{path} block#{idx}: {exc}")
        if not {"TechArticle", "FAQPage"}.issubset(types_found):
            jsonld_errors.append(f"{path}: missing types (found {sorted(types_found)})")
    c2_ok = len(jsonld_errors) == 0
    results.append((
        2,
        "TechArticle & FAQPage JSON-LD valid across all 102 pages",
        c2_ok,
        "All 102 pages contain valid json.loads()-parsed TechArticle + FAQPage (>=2 Q&As each)"
        if c2_ok
        else "; ".join(jsonld_errors[:5]),
    ))

    # --- CHECK 3: Self canonical + bidirectional hreflang (en/de/x-default) + target files exist ---
    canon_re = re.compile(r'<link\s+rel="canonical"\s+href="([^"]+)"\s*/?>')
    alt_re = re.compile(r'<link\s+rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"\s*/?>')
    link_errors = []
    for path, exp_canon, exp_en, exp_de in pages:
        text = path.read_text(encoding="utf-8")
        cm = canon_re.search(text)
        if not cm or cm.group(1) != exp_canon:
            link_errors.append(f"{path}: canonical mismatch ({cm.group(1) if cm else None} != {exp_canon})")
        alts = dict(alt_re.findall(text))
        if alts.get("en") != exp_en or alts.get("de") != exp_de or alts.get("x-default") != exp_en:
            link_errors.append(f"{path}: hreflang mismatch {alts}")
        for target_url in (exp_canon, exp_en, exp_de):
            if not url_to_local_file(target_url).exists():
                link_errors.append(f"{path}: target file missing for {target_url}")
    c3_ok = len(link_errors) == 0
    results.append((
        3,
        "Self canonical & bidirectional hreflang (en/de/x-default) exact & existing",
        c3_ok,
        "All 102 pages verified for canonical, en/de/x-default hreflang, and local file existence"
        if c3_ok
        else "; ".join(link_errors[:5]),
    ))

    # --- CHECK 4: No unescaped raw XML tags inside <pre><code> blocks (+ inspector CTA & sibling links) ---
    code_re = re.compile(r"<pre><code>(.*?)</code></pre>", re.S)
    escape_errors = []
    detail_pages = pages[2:]
    total_code_blocks = 0
    for path, *_ in detail_pages:
        text = path.read_text(encoding="utf-8")
        blocks = code_re.findall(text)
        if len(blocks) < 2:
            escape_errors.append(f"{path}: expected >=2 XML code blocks, got {len(blocks)}")
        for bi, blk in enumerate(blocks):
            total_code_blocks += 1
            if "<" in blk or ">" in blk:
                escape_errors.append(f"{path} block#{bi}: raw unescaped '<' or '>' leaked inside <pre><code>")
            if "&lt;" not in blk or "&gt;" not in blk:
                escape_errors.append(f"{path} block#{bi}: missing escaped XML tags (&lt;/&gt;)")
        # Also verify inspector CTA & 3-4 sibling links on detail pages
        if "?rule=" not in text or "#xml-inspector" not in text:
            escape_errors.append(f"{path}: missing XML Inspector CTA (?rule=<ID>#xml-inspector)")
        rel_cards = re.findall(r'<a class="rule-card" href="[^"]+">', text)
        if not (3 <= len(rel_cards) <= 4):
            escape_errors.append(f"{path}: expected 3-4 related rule links, got {len(rel_cards)}")
    c4_ok = len(escape_errors) == 0
    results.append((
        4,
        "All <pre><code> XML snippets properly html.escape()'d (zero raw tag leaks)",
        c4_ok,
        f"Checked {total_code_blocks} XML code blocks across 100 detail pages (+ Inspector CTAs & 3-4 sibling links each)"
        if c4_ok
        else "; ".join(escape_errors[:5]),
    ))

    # --- CHECK 5: sitemap.xml valid XML, contains all 102 new URLs, original URLs preserved ---
    sitemap_errors = []
    try:
        sm_tree = ET.parse(SITEMAP_PATH)
        sm_root = sm_tree.getroot()
        locs = [
            el.text.strip()
            for el in sm_root.findall(f"{{{SITEMAP_NS}}}url/{{{SITEMAP_NS}}}loc")
            if el.text
        ]
        if len(locs) != len(set(locs)):
            sitemap_errors.append(f"Duplicate <loc> entries found ({len(locs)} vs {len(set(locs))} unique)")
        loc_set = set(locs)
        expected_new_locs = {p[1] for p in pages}
        missing_locs = expected_new_locs - loc_set
        if missing_locs:
            sitemap_errors.append(f"Missing {len(missing_locs)} new rule URLs in sitemap.xml")

        # Compare against main branch sitemap.xml
        main_sm_xml = run_git(["show", "main:sitemap.xml"])
        main_root = ET.fromstring(main_sm_xml)
        orig_locs = {
            el.text.strip()
            for el in main_root.findall(f"{{{SITEMAP_NS}}}url/{{{SITEMAP_NS}}}loc")
            if el.text
        }
        lost_orig = orig_locs - loc_set
        if lost_orig:
            sitemap_errors.append(f"Lost {len(lost_orig)} original sitemap URLs: {sorted(lost_orig)[:3]}")
        detail_c5 = f"Valid XML: {len(orig_locs)} original URLs preserved + {len(expected_new_locs)} new rule URLs = {len(locs)} unique URLs"
    except Exception as exc:
        sitemap_errors.append(str(exc))
        detail_c5 = str(exc)
    c5_ok = len(sitemap_errors) == 0
    results.append((
        5,
        "sitemap.xml valid XML with all 102 new URLs & zero lost original URLs",
        c5_ok,
        detail_c5 if c5_ok else "; ".join(sitemap_errors[:5]),
    ))

    # --- CHECK 6: Landing page contains required P0 signals & preserves existing assets ---
    landing = LANDING_PATH.read_text(encoding="utf-8")
    required_tokens = [
        "2027-01-01",
        "2027-01-01T00:00:00+01:00",
        "Germany €800k+ B2B Issuance Mandate Active",
        "Vorsteuerabzug",
        "2027 Compliance Launch Price",
        "49",
        "99",
        "/rules/",
        "/de/regeln/",
        "DOMParser",
        "ZUGFeRD 2.3 / 2.4 / 2.5",
        "ZUGFeRD 2.6",
        "Factur-X 1.10",
        "D25A-1",
        "2027-01-04",
        "2027-06-30",
        "2027-07-31",
        "XRechnung 4.0",
        "Roadmap / Planned for Pro v2.0",
        'data-checkout="single"',
        'data-checkout="agency"',
        "https://localtoolsstudio.xyz/checkout.html?product=",
    ]
    missing_tokens = [t for t in required_tokens if t not in landing]
    # Confirm original 3 FAQPage JSON-LD entries are preserved (additional FAQs allowed)
    landing_faqs = 0
    for blk in jsonld_re.findall(landing):
        parsed = json.loads(blk)
        if parsed.get("@type") == "FAQPage":
            landing_faqs = len(parsed.get("mainEntity", []))
    if landing_faqs < 3:
        missing_tokens.append(f"FAQPage JSON-LD count={landing_faqs} (expected >= 3)")
    c6_ok = len(missing_tokens) == 0
    results.append((
        6,
        "Landing page includes P0 modules & preserves Inspector/Matrix/FAQ/Checkout",
        c6_ok,
        "All required tokens (2027-01-01, Vorsteuerabzug, 2027 Compliance Launch Price, 49/99, /rules/, /de/regeln/) & original assets verified"
        if c6_ok
        else f"Missing/broken: {missing_tokens}",
    ))

    # --- CHECK 7: Git branch & diff safety (no Paddle Checkout JS / unrelated tool edits) ---
    git_errors = []
    try:
        branch = run_git(["rev-parse", "--abbrev-ref", "HEAD"]).strip()
        if branch not in ("main", "feat/einvoice-p0-2027"):
            git_errors.append(f"Wrong branch: {branch} (expected main or feat/einvoice-p0-2027)")

        modified = [
            line.strip()
            for line in run_git(["diff", "--name-only", "HEAD"]).splitlines()
            if line.strip()
        ]
        allowed_modified = {
            "tools/eu-einvoice-woocommerce/index.html",
            "sitemap.xml",
            "rules/index.html",
            "de/regeln/index.html",
            "scripts/build_einvoice_rules.py",
            "scripts/verify_einvoice_p0.py",
        }
        unexpected_modified = [f for f in modified if f not in allowed_modified]
        if unexpected_modified:
            git_errors.append(f"Unexpected modified tracked files: {unexpected_modified}")

        # Verify checkout buttons & checkout redirect JS lines in landing page were untouched in git diff
        landing_diff = run_git(["diff", "HEAD", "--", "tools/eu-einvoice-woocommerce/index.html"])
        forbidden_diff_patterns = [
            "paddle.js",
            "data-checkout",
            "checkout.html?product=",
            "einvoice5",
        ]
        for line in landing_diff.splitlines():
            if line.startswith(("+", "-")) and not line.startswith(("+++", "---")):
                for pat in forbidden_diff_patterns:
                    if pat in line:
                        git_errors.append(f"Forbidden checkout line touched in diff: {line[:100]}")

        untracked = [
            line[3:].strip()
            for line in run_git(["status", "--porcelain"]).splitlines()
            if line.startswith("?? ")
        ]
        allowed_prefixes = ("rules/", "de/", "data/", "scripts/")
        bad_untracked = [u for u in untracked if not u.startswith(allowed_prefixes)]
        if bad_untracked:
            git_errors.append(f"Unexpected untracked paths: {bad_untracked}")
        detail_c7 = f"Branch={branch}; tracked edits={modified}; zero Paddle/Checkout JS or unrelated tool changes"
    except Exception as exc:
        git_errors.append(str(exc))
        detail_c7 = str(exc)
    c7_ok = len(git_errors) == 0
    results.append((
        7,
        "Git branch & diff isolation (zero Paddle Checkout / unrelated tool edits)",
        c7_ok,
        detail_c7 if c7_ok else "; ".join(git_errors[:5]),
    ))

    # Print summary report
    print("=" * 78)
    print("LOCALTOOLS EU E-INVOICE P0 VERIFICATION REPORT")
    print("=" * 78)
    all_pass = True
    for num, label, ok, detail in results:
        status = "PASS" if ok else "FAIL"
        if not ok:
            all_pass = False
        print(f"[{status}] {num}. {label}")
        print(f"       -> {detail}")
    print("=" * 78)
    print(f"OVERALL: {'ALL 7 CHECKS PASSED' if all_pass else 'FAILED'}")
    return 0 if all_pass else 1


if __name__ == "__main__":
    sys.exit(main())
