/**
 * Client-side 4-Step EAA Accessibility Statement Wizard (100% browser-local, zero API calls).
 * Shared by EN (/tools/eaa-statement-generator/) and DE (/de/barrierefreiheitserklaerung-generator/).
 */
import {
  buildStatementOutputs,
  escapeHtml,
  isVerifiedHttpUrl,
  sanitizeContactUrl,
  sanitizeHttpUrl,
} from "./statement-builder.js";

const UI_COPY = {
  en: {
    loadError: "Unable to load local EAA authority data. Please reload the page over HTTP/HTTPS.",
    issueHeading: "Non-conformity",
    issueTitleLabel: "Issue description",
    issueTitlePlaceholder: "e.g., Product filter dropdown lacks keyboard focus indicator",
    issueWcagLabel: "WCAG / EN 301 549 criterion",
    issueWcagPlaceholder: "e.g., WCAG 2.4.7 Focus Visible",
    issueAreaLabel: "Affected area",
    issueAreaPlaceholder: "e.g., Category filter bar",
    issueDateLabel: "Planned fix date",
    removeIssue: "Remove",
    lawLabel: "National law",
    authorityLabel: "Market surveillance authority",
    roleLabel: "Scope",
    addressLabel: "Address",
    portalBtn: "Official authority portal",
    contactBtn: "Official authority contact",
    complaintBtn: "Official complaint portal",
    verifiedLabel: "Last verified",
    unverifiedNotice: "Please verify latest complaint link on the official authority portal.",
    copiedHtml: "Clean HTML copied to clipboard.",
    copiedMd: "Markdown copied to clipboard.",
    copiedTxt: "Plain Text copied to clipboard.",
    copyFail: "Copy failed — please select and copy the text manually.",
    selectOneCountry: "Select at least one EU target market to display the competent market surveillance authority.",
  },
  de: {
    loadError: "Lokale EAA-Behördendaten konnten nicht geladen werden. Bitte die Seite über HTTP/HTTPS neu laden.",
    issueHeading: "Bekannte Barriere",
    issueTitleLabel: "Beschreibung der Barriere",
    issueTitlePlaceholder: "z. B. Produktfilter ohne sichtbaren Tastaturfokus",
    issueWcagLabel: "WCAG- / EN-301-549-Kriterium",
    issueWcagPlaceholder: "z. B. WCAG 2.4.7 Fokus sichtbar",
    issueAreaLabel: "Betroffener Bereich",
    issueAreaPlaceholder: "z. B. Kategorieseite / Filterleiste",
    issueDateLabel: "Geplantes Behebungsdatum",
    removeIssue: "Entfernen",
    lawLabel: "Nationales Gesetz",
    authorityLabel: "Marktüberwachungsbehörde",
    roleLabel: "Zuständigkeit",
    addressLabel: "Anschrift",
    portalBtn: "Offizielles Behördenportal",
    contactBtn: "Offizieller Kontakt",
    complaintBtn: "Offizielles Beschwerdeportal",
    verifiedLabel: "Zuletzt geprüft",
    unverifiedNotice: "Bitte prüfen Sie den aktuellen Beschwerde-Link direkt auf dem offiziellen Portal der Behörde.",
    copiedHtml: "Sauberes HTML in die Zwischenablage kopiert.",
    copiedMd: "Markdown in die Zwischenablage kopiert.",
    copiedTxt: "Klartext in die Zwischenablage kopiert.",
    copyFail: "Kopieren fehlgeschlagen — bitte Text manuell markieren und kopieren.",
    selectOneCountry: "Wählen Sie mindestens einen EU-Zielmarkt aus, um die zuständige Marktüberwachungsbehörde anzuzeigen.",
  },
};

function getTodayIso() {
  return new Date().toISOString().slice(0, 10);
}

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea selection copy.
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

async function initWizard() {
  const root = document.getElementById("eaaWizardApp");
  if (!root) return;

  const lang = document.documentElement.lang.toLowerCase().startsWith("de") ? "de" : "en";
  const ui = UI_COPY[lang];
  const dataBase = root.getAttribute("data-eaa-base") || "../../data/eaa";

  let authoritiesData;
  let templatesData;
  try {
    const [authRes, tplRes] = await Promise.all([
      fetch(`${dataBase}/eu-authorities.json`),
      fetch(`${dataBase}/statement-templates.json`),
    ]);
    if (!authRes.ok || !tplRes.ok) {
      throw new Error(`HTTP error ${authRes.status}/${tplRes.status}`);
    }
    authoritiesData = await authRes.json();
    templatesData = await tplRes.json();
  } catch (err) {
    const errBox = document.getElementById("wizardLoadError");
    if (errBox) {
      errBox.textContent = ui.loadError;
      errBox.hidden = false;
    }
    console.error("Failed loading EAA datasets:", err);
    return;
  }

  const today = getTodayIso();
  const prepDateInput = document.getElementById("eaaPrepDate");
  const reviewDateInput = document.getElementById("eaaReviewDate");
  if (prepDateInput && !prepDateInput.value) prepDateInput.value = today;
  if (reviewDateInput && !reviewDateInput.value) reviewDateInput.value = today;

  let currentStep = 1;
  let activeFormat = "preview";
  let issueCounter = 0;
  let latestOutputs = null;

  const stepPanels = Array.from(document.querySelectorAll("[data-step-panel]"));
  const stepButtons = Array.from(document.querySelectorAll("[data-step-nav]"));
  const countriesGrid = document.getElementById("eaaCountriesGrid");
  const authorityCardsBox = document.getElementById("eaaAuthorityCards");
  const exemptionBanner = document.getElementById("eaaExemptionBanner");
  const issuesList = document.getElementById("eaaIssuesList");
  const btnAddIssue = document.getElementById("btnAddIssue");
  const previewRendered = document.getElementById("eaaPreviewRendered");
  const previewCode = document.getElementById("eaaPreviewCode");
  const formatTabs = Array.from(document.querySelectorAll("[data-format-tab]"));
  const copyLiveRegion = document.getElementById("eaaCopyStatus");
  const scanCtaLink = document.getElementById("eaaExternalScanCta");

  // Populate Step 2 country multi-select checkboxes from eu-authorities.json
  function renderCountryCheckboxes() {
    if (!countriesGrid) return;
    const order = authoritiesData.country_order || Object.keys(authoritiesData.countries || {});
    countriesGrid.innerHTML = "";
    order.forEach((code) => {
      const auth = authoritiesData.countries?.[code];
      if (!auth) return;
      const label = document.createElement("label");
      label.className = "country-chip";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.name = "target_countries";
      cb.value = code;
      cb.id = `eaaCountry_${code}`;
      if (code === "DE") cb.checked = true;
      cb.addEventListener("change", onStateChange);

      const text = document.createElement("span");
      const name = lang === "de" ? auth.name_de : auth.name_en;
      text.innerHTML = `<strong>${escapeHtml(code)}</strong> · ${escapeHtml(name)}<small>${escapeHtml(auth.authority_short)}</small>`;
      label.appendChild(cb);
      label.appendChild(text);
      countriesGrid.appendChild(label);
    });
  }

  function addIssueRow(initial = {}) {
    if (!issuesList) return;
    issueCounter += 1;
    const idx = issueCounter;
    const row = document.createElement("div");
    row.className = "issue-row";
    row.setAttribute("data-issue-row", String(idx));

    row.innerHTML = `
      <div class="issue-row-head">
        <strong>${escapeHtml(ui.issueHeading)} #${idx}</strong>
        <button type="button" class="btn-sm btn-danger" data-remove-issue="${idx}">${escapeHtml(ui.removeIssue)}</button>
      </div>
      <div class="field-grid">
        <div class="field field-wide">
          <label for="issueTitle_${idx}">${escapeHtml(ui.issueTitleLabel)}</label>
          <input id="issueTitle_${idx}" type="text" data-issue-field="issue_title" maxlength="240" placeholder="${escapeHtml(ui.issueTitlePlaceholder)}" value="${escapeHtml(initial.issue_title || "")}" />
        </div>
        <div class="field">
          <label for="issueWcag_${idx}">${escapeHtml(ui.issueWcagLabel)}</label>
          <input id="issueWcag_${idx}" type="text" data-issue-field="wcag_criterion" maxlength="80" placeholder="${escapeHtml(ui.issueWcagPlaceholder)}" value="${escapeHtml(initial.wcag_criterion || "")}" />
        </div>
        <div class="field">
          <label for="issueArea_${idx}">${escapeHtml(ui.issueAreaLabel)}</label>
          <input id="issueArea_${idx}" type="text" data-issue-field="affected_area" maxlength="180" placeholder="${escapeHtml(ui.issueAreaPlaceholder)}" value="${escapeHtml(initial.affected_area || "")}" />
        </div>
        <div class="field">
          <label for="issueDate_${idx}">${escapeHtml(ui.issueDateLabel)}</label>
          <input id="issueDate_${idx}" type="date" data-issue-field="planned_fix_date" value="${escapeHtml(initial.planned_fix_date || "")}" />
        </div>
      </div>
    `;

    row.querySelectorAll("input").forEach((inp) => {
      inp.addEventListener("input", onStateChange);
      inp.addEventListener("change", onStateChange);
    });
    const removeBtn = row.querySelector("[data-remove-issue]");
    if (removeBtn) {
      removeBtn.addEventListener("click", () => {
        row.remove();
        onStateChange();
      });
    }
    issuesList.appendChild(row);
    onStateChange();
  }

  function readFormState() {
    const selectedCountries = Array.from(
      document.querySelectorAll('input[name="target_countries"]:checked')
    ).map((el) => el.value);

    const selectedStandards = Array.from(
      document.querySelectorAll('input[name="standards_applied"]:checked')
    ).map((el) => el.value);

    const issues = Array.from(document.querySelectorAll("[data-issue-row]"))
      .map((row) => ({
        issue_title: row.querySelector('[data-issue-field="issue_title"]')?.value || "",
        wcag_criterion: row.querySelector('[data-issue-field="wcag_criterion"]')?.value || "",
        affected_area: row.querySelector('[data-issue-field="affected_area"]')?.value || "",
        planned_fix_date: row.querySelector('[data-issue-field="planned_fix_date"]')?.value || "",
        source: "manual",
      }))
      .filter((item) => item.issue_title.trim().length > 0);

    return {
      statement_lang: lang,
      organization_name: document.getElementById("eaaOrgName")?.value || "",
      legal_form_or_vat: document.getElementById("eaaLegalForm")?.value || "",
      website_url: document.getElementById("eaaWebsiteUrl")?.value || "",
      service_type: document.getElementById("eaaServiceType")?.value || "ecommerce",
      service_description: document.getElementById("eaaServiceDesc")?.value || "",
      target_countries: selectedCountries,
      exemption_check: {
        employees_under_10: Boolean(document.getElementById("eaaUnder10")?.checked),
        turnover_or_balance_lte_2m: Boolean(document.getElementById("eaaUnder2m")?.checked),
      },
      conformance_status:
        document.querySelector('input[name="conformance_status"]:checked')?.value ||
        "partially_conformant",
      standards_applied: selectedStandards,
      known_non_conformities: issues,
      alternatives_offered: document.getElementById("eaaAlternatives")?.value || "",
      feedback_channel: {
        contact_name_or_team: document.getElementById("eaaContactName")?.value || "",
        email: document.getElementById("eaaContactEmail")?.value || "",
        phone: document.getElementById("eaaContactPhone")?.value || "",
        contact_form_url: document.getElementById("eaaContactFormUrl")?.value || "",
        expected_response_days: document.getElementById("eaaResponseDays")?.value || "5",
      },
      preparation_date: document.getElementById("eaaPrepDate")?.value || today,
      last_review_date: document.getElementById("eaaReviewDate")?.value || today,
      evaluation_method: document.getElementById("eaaEvalMethod")?.value || "self_assessment",
    };
  }

  function renderAuthorityCards(selectedCodes) {
    if (!authorityCardsBox) return;
    if (selectedCodes.length === 0) {
      authorityCardsBox.innerHTML = `<p class="muted-note">${escapeHtml(ui.selectOneCountry)}</p>`;
      return;
    }

    const cardsHtml = selectedCodes
      .map((code) => {
        const auth = authoritiesData.countries?.[code];
        if (!auth) return "";
        const countryName = lang === "de" ? auth.name_de : auth.name_en;
        const role = lang === "de" ? auth.authority_role_de : auth.authority_role_en;
        const notes = lang === "de" ? auth.notes_de : auth.notes_en;
        const safeWeb = sanitizeHttpUrl(auth.website_url);
        const safeContact = sanitizeContactUrl(auth.contact_url);
        const safeComplaint = sanitizeHttpUrl(auth.complaint_url);

        const links = [];
        if (safeWeb) {
          links.push(
            `<a class="btn-sm" href="${escapeHtml(safeWeb)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ui.portalBtn)} ↗</a>`
          );
        }
        if (safeContact && safeContact !== safeWeb && safeContact !== safeComplaint) {
          const isMail = safeContact.toLowerCase().startsWith("mailto:");
          const attrs = isMail ? "" : ` target="_blank" rel="noopener noreferrer"`;
          const label = isMail ? safeContact.replace(/^mailto:/i, "") : ui.contactBtn;
          links.push(
            `<a class="btn-sm" href="${escapeHtml(safeContact)}"${attrs}>${escapeHtml(label)}</a>`
          );
        }
        if (isVerifiedHttpUrl(safeComplaint)) {
          links.push(
            `<a class="btn-sm btn-accent" href="${escapeHtml(safeComplaint)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ui.complaintBtn)} ↗</a>`
          );
        }

        const complaintNoticeHtml = isVerifiedHttpUrl(safeComplaint)
          ? ""
          : `<p class="unverified-notice">${escapeHtml(ui.unverifiedNotice)}</p>`;

        return `
          <article class="authority-card" data-authority-code="${escapeHtml(auth.code)}">
            <div class="authority-head">
              <h3>${escapeHtml(countryName)} (${escapeHtml(auth.code)})</h3>
              <span class="badge-verified">${escapeHtml(ui.verifiedLabel)}: ${escapeHtml(auth.last_verified)}</span>
            </div>
            <p><strong>${escapeHtml(ui.lawLabel)}:</strong> ${escapeHtml(auth.law_name)} <span class="muted-inline">(${escapeHtml(auth.law_citation)})</span></p>
            <p><strong>${escapeHtml(ui.authorityLabel)}:</strong> ${escapeHtml(auth.authority_name)}</p>
            <p><strong>${escapeHtml(ui.roleLabel)}:</strong> ${escapeHtml(role)}</p>
            ${auth.address ? `<p><strong>${escapeHtml(ui.addressLabel)}:</strong> ${escapeHtml(auth.address)}</p>` : ""}
            ${notes ? `<p class="authority-note">${escapeHtml(notes)}</p>` : ""}
            <div class="authority-links">${links.join("")}</div>
            ${complaintNoticeHtml}
          </article>
        `;
      })
      .join("");

    authorityCardsBox.innerHTML = cardsHtml;
  }

  function updateFormatView() {
    if (!latestOutputs || !previewRendered || !previewCode) return;
    formatTabs.forEach((btn) => {
      const fmt = btn.getAttribute("data-format-tab");
      const active = fmt === activeFormat;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.classList.toggle("is-active", active);
    });

    if (activeFormat === "preview") {
      previewRendered.hidden = false;
      previewCode.hidden = true;
      previewRendered.innerHTML = latestOutputs.html;
    } else {
      previewRendered.hidden = true;
      previewCode.hidden = false;
      if (activeFormat === "html") {
        previewCode.textContent = latestOutputs.html;
      } else if (activeFormat === "markdown") {
        previewCode.textContent = latestOutputs.markdown;
      } else {
        previewCode.textContent = latestOutputs.plainText;
      }
    }
  }

  function updateExternalScanLink(websiteUrl) {
    if (!scanCtaLink) return;
    const clean = sanitizeHttpUrl(websiteUrl);
    scanCtaLink.href = clean
      ? `https://a11y.localtoolsstudio.xyz/?url=${encodeURIComponent(clean)}`
      : "https://a11y.localtoolsstudio.xyz/";
  }

  function onStateChange() {
    const raw = readFormState();
    const isExempt =
      Boolean(raw.exemption_check.employees_under_10) &&
      Boolean(raw.exemption_check.turnover_or_balance_lte_2m);
    if (exemptionBanner) {
      exemptionBanner.hidden = !isExempt;
    }

    renderAuthorityCards(raw.target_countries);
    latestOutputs = buildStatementOutputs(raw, authoritiesData, templatesData, {
      headingLevel: "h2",
      showAttribution: true,
    });
    updateFormatView();
    updateExternalScanLink(raw.website_url);
  }

  function goToStep(stepNumber, moveFocus = false) {
    currentStep = Math.min(4, Math.max(1, stepNumber));
    stepPanels.forEach((panel) => {
      const pNum = Number(panel.getAttribute("data-step-panel"));
      panel.hidden = pNum !== currentStep;
    });
    stepButtons.forEach((btn) => {
      const bNum = Number(btn.getAttribute("data-step-nav"));
      const isCurrent = bNum === currentStep;
      btn.classList.toggle("is-current", isCurrent);
      if (isCurrent) {
        btn.setAttribute("aria-current", "step");
      } else {
        btn.removeAttribute("aria-current");
      }
    });
    if (moveFocus) {
      const activePanel = stepPanels.find((p) => Number(p.getAttribute("data-step-panel")) === currentStep);
      const heading = activePanel?.querySelector("h2");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus();
      }
    }
  }

  function announceCopy(message) {
    if (!copyLiveRegion) return;
    copyLiveRegion.textContent = "";
    window.setTimeout(() => {
      copyLiveRegion.textContent = message;
    }, 20);
  }

  // Bind navigation controls
  stepButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      goToStep(Number(btn.getAttribute("data-step-nav")), true);
    });
  });

  document.querySelectorAll("[data-step-next]").forEach((btn) => {
    btn.addEventListener("click", () => goToStep(currentStep + 1, true));
  });

  document.querySelectorAll("[data-step-prev]").forEach((btn) => {
    btn.addEventListener("click", () => goToStep(currentStep - 1, true));
  });

  formatTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFormat = btn.getAttribute("data-format-tab") || "preview";
      updateFormatView();
    });
  });

  if (btnAddIssue) {
    btnAddIssue.addEventListener("click", () => addIssueRow());
  }

  document.getElementById("btnCopyHtml")?.addEventListener("click", async () => {
    if (!latestOutputs) return;
    const ok = await copyText(latestOutputs.html);
    announceCopy(ok ? ui.copiedHtml : ui.copyFail);
  });

  document.getElementById("btnCopyMarkdown")?.addEventListener("click", async () => {
    if (!latestOutputs) return;
    const ok = await copyText(latestOutputs.markdown);
    announceCopy(ok ? ui.copiedMd : ui.copyFail);
  });

  document.getElementById("btnCopyText")?.addEventListener("click", async () => {
    if (!latestOutputs) return;
    const ok = await copyText(latestOutputs.plainText);
    announceCopy(ok ? ui.copiedTxt : ui.copyFail);
  });

  // Listen to static form inputs
  root.querySelectorAll("input, select, textarea").forEach((el) => {
    el.addEventListener("input", onStateChange);
    el.addEventListener("change", onStateChange);
  });

  renderCountryCheckboxes();
  goToStep(1, false);
  onStateChange();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initWizard);
} else {
  initWizard();
}
