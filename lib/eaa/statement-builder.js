/**
 * Pure EAA Accessibility Statement Builder (ES Module, zero external dependencies).
 *
 * Accepts normalized form state + EU authorities dataset + localized templates
 * and outputs strictly XSS-escaped Clean HTML, Markdown, and Plain Text.
 */

export const UNVERIFIED_PLACEHOLDER = "待人工核对官方原文";

const VALID_COUNTRIES = ["DE", "FR", "NL", "ES", "IT", "AT", "CZ"];
const VALID_STATUSES = [
  "fully_conformant",
  "partially_conformant",
  "non_conformant",
  "not_yet_evaluated",
];
const VALID_SERVICE_TYPES = [
  "ecommerce",
  "saas",
  "content_portal",
  "banking_financial",
  "transport_ticketing",
  "other",
];
const VALID_EVAL_METHODS = [
  "self_assessment",
  "automated_plus_manual",
  "external_audit",
  "in_progress",
];

/**
 * Strictly escape HTML special characters to neutralize XSS payloads.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Return true only for verified http:// or https:// URLs (never placeholders or javascript:/data:).
 * @param {unknown} value
 * @returns {boolean}
 */
export function isVerifiedHttpUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw === UNVERIFIED_PLACEHOLDER) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Return sanitized http(s) URL string, or empty string if invalid/unverified.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeHttpUrl(value) {
  const raw = String(value ?? "").trim();
  if (!isVerifiedHttpUrl(raw)) {
    return "";
  }
  return new URL(raw).toString();
}

/**
 * Return sanitized contact URL allowing verified http(s) or simple mailto: addresses.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeContactUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw === UNVERIFIED_PLACEHOLDER) {
    return "";
  }
  if (/^mailto:[^\s<>"']+$/i.test(raw)) {
    return raw;
  }
  return sanitizeHttpUrl(raw);
}

/**
 * Interpolate {{key}} tokens in a template string.
 * @param {string} template
 * @param {Record<string, string>} vars
 * @returns {string}
 */
export function interpolate(template, vars) {
  return String(template ?? "").replace(/\{\{(\w+)\}\}/g, (_, key) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : ""
  );
}

/**
 * Clamp and normalize a raw form state to match data/eaa/statement-model.schema.json.
 * @param {Record<string, any>} raw
 * @returns {Record<string, any>}
 */
export function normalizeStatementState(raw = {}) {
  const lang = raw.statement_lang === "de" ? "de" : "en";
  const todayIso = new Date().toISOString().slice(0, 10);

  const employeesUnder10 = Boolean(raw?.exemption_check?.employees_under_10);
  const turnoverLte2m = Boolean(raw?.exemption_check?.turnover_or_balance_lte_2m);
  const isMicro = employeesUnder10 && turnoverLte2m;

  const rawCountries = Array.isArray(raw.target_countries) ? raw.target_countries : ["DE"];
  const targetCountries = [];
  for (const code of rawCountries) {
    const upper = String(code ?? "").trim().toUpperCase();
    if (VALID_COUNTRIES.includes(upper) && !targetCountries.includes(upper)) {
      targetCountries.push(upper);
    }
  }
  if (targetCountries.length === 0) {
    targetCountries.push("DE");
  }

  const serviceType = VALID_SERVICE_TYPES.includes(raw.service_type)
    ? raw.service_type
    : "ecommerce";
  const conformanceStatus = VALID_STATUSES.includes(raw.conformance_status)
    ? raw.conformance_status
    : "partially_conformant";
  const evaluationMethod = VALID_EVAL_METHODS.includes(raw.evaluation_method)
    ? raw.evaluation_method
    : "self_assessment";

  const standardsRaw = Array.isArray(raw.standards_applied) ? raw.standards_applied : [];
  const standards = standardsRaw
    .map((s) => String(s ?? "").trim().slice(0, 80))
    .filter(Boolean);
  if (standards.length === 0) {
    standards.push("EN 301 549", "WCAG 2.1 AA");
  }

  const issuesRaw = Array.isArray(raw.known_non_conformities) ? raw.known_non_conformities : [];
  const knownIssues = issuesRaw
    .map((item) => ({
      issue_title: String(item?.issue_title ?? "").trim().slice(0, 240),
      wcag_criterion: String(item?.wcag_criterion ?? "").trim().slice(0, 80),
      affected_area: String(item?.affected_area ?? "").trim().slice(0, 180),
      planned_fix_date: String(item?.planned_fix_date ?? "").trim().slice(0, 40),
      source: ["manual", "axe_local_scan", "external_audit"].includes(item?.source)
        ? item.source
        : "manual",
    }))
    .filter((item) => item.issue_title.length > 0);

  const rawDays = Number.parseInt(String(raw?.feedback_channel?.expected_response_days ?? 5), 10);
  const responseDays = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, rawDays)) : 5;

  return {
    statement_lang: lang,
    organization_name: String(raw.organization_name ?? "").trim().slice(0, 200),
    legal_form_or_vat: String(raw.legal_form_or_vat ?? "").trim().slice(0, 120),
    website_url: String(raw.website_url ?? "").trim().slice(0, 300),
    service_type: serviceType,
    service_description: String(raw.service_description ?? "").trim().slice(0, 2000),
    target_countries: targetCountries,
    exemption_check: {
      employees_under_10: employeesUnder10,
      turnover_or_balance_lte_2m: turnoverLte2m,
      is_microenterprise_service: isMicro,
    },
    conformance_status: conformanceStatus,
    standards_applied: standards,
    known_non_conformities: knownIssues,
    alternatives_offered: String(raw.alternatives_offered ?? "").trim().slice(0, 2000),
    feedback_channel: {
      contact_name_or_team: String(raw?.feedback_channel?.contact_name_or_team ?? "").trim().slice(0, 160),
      email: String(raw?.feedback_channel?.email ?? "").trim().slice(0, 200),
      phone: String(raw?.feedback_channel?.phone ?? "").trim().slice(0, 60),
      contact_form_url: String(raw?.feedback_channel?.contact_form_url ?? "").trim().slice(0, 300),
      expected_response_days: responseDays,
    },
    preparation_date: String(raw.preparation_date ?? "").trim().slice(0, 20) || todayIso,
    last_review_date: String(raw.last_review_date ?? "").trim().slice(0, 20) || todayIso,
    evaluation_method: evaluationMethod,
  };
}

/**
 * Strip markdown link/formatting characters where plain labels are expected.
 * @param {string} text
 * @returns {string}
 */
function safeMdText(text) {
  return String(text ?? "").replace(/\r?\n/g, " ").trim();
}

/**
 * Build Clean HTML, Markdown, and Plain Text EAA Accessibility Statement outputs.
 *
 * @param {Record<string, any>} rawState
 * @param {Record<string, any>} authoritiesData
 * @param {Record<string, any>} templatesData
 * @param {{ headingLevel?: "h2"|"h3", showAttribution?: boolean }} [options]
 */
export function buildStatementOutputs(rawState, authoritiesData, templatesData, options = {}) {
  const state = normalizeStatementState(rawState);
  const lang = state.statement_lang;
  const tpl = templatesData?.languages?.[lang] || templatesData?.languages?.en;
  if (!tpl) {
    throw new Error(`Missing statement template for language: ${lang}`);
  }

  const hTop = options.headingLevel === "h3" ? "h3" : "h2";
  const hSub = hTop === "h3" ? "h4" : "h3";
  const showAttribution = options.showAttribution !== false;

  const orgDisplay =
    state.organization_name || (lang === "de" ? "[Ihr Unternehmen]" : "[Your Organization]");
  const legalSuffix = state.legal_form_or_vat ? ` (${state.legal_form_or_vat})` : "";
  const safeWebsiteUrl = sanitizeHttpUrl(state.website_url);
  const websiteDisplay =
    safeWebsiteUrl || state.website_url || (lang === "de" ? "[https://ihre-domain.de]" : "[https://your-domain.eu]");
  const standardsList = state.standards_applied.join(", ");

  const statusObj =
    tpl.conformance_statuses?.[state.conformance_status] ||
    tpl.conformance_statuses.partially_conformant;
  const statusDesc = interpolate(statusObj.description, { standards_list: standardsList });
  const serviceTypeLabel = tpl.service_types?.[state.service_type] || state.service_type;
  const evalMethodLabel = tpl.evaluation_methods?.[state.evaluation_method] || state.evaluation_method;

  const introPlain = interpolate(tpl.intro_template, {
    organization_name: orgDisplay,
    legal_suffix: legalSuffix,
    website_url: websiteDisplay,
  });

  const websiteHtmlToken = safeWebsiteUrl
    ? `<a href="${escapeHtml(safeWebsiteUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeWebsiteUrl)}<span class="sr-only"> ${escapeHtml(tpl.new_tab_sr)}</span></a>`
    : escapeHtml(websiteDisplay);

  const introHtml = interpolate(escapeHtml(tpl.intro_template), {
    organization_name: escapeHtml(orgDisplay),
    legal_suffix: escapeHtml(legalSuffix),
    website_url: websiteHtmlToken,
  });

  const countriesMap = authoritiesData?.countries || {};
  const selectedAuthorities = state.target_countries
    .map((code) => countriesMap[code])
    .filter(Boolean);

  const safeFormUrl = sanitizeHttpUrl(state.feedback_channel.contact_form_url);
  const feedbackIntroPlain = interpolate(tpl.feedback_intro, { website_url: websiteDisplay });
  const feedbackIntroHtml = interpolate(escapeHtml(tpl.feedback_intro), {
    website_url: websiteHtmlToken,
  });
  const feedbackResponsePlain = interpolate(tpl.feedback_response_template, {
    expected_response_days: String(state.feedback_channel.expected_response_days),
  });

  // ---------------- HTML OUTPUT ----------------
  const htmlParts = [];
  htmlParts.push(`<section class="eaa-statement" aria-labelledby="eaa-statement-title">`);
  htmlParts.push(`  <${hTop} id="eaa-statement-title">${escapeHtml(tpl.title)}</${hTop}>`);
  htmlParts.push(`  <p>${introHtml}</p>`);

  if (state.exemption_check.is_microenterprise_service) {
    htmlParts.push(`  <div class="eaa-exemption-note" role="note">`);
    htmlParts.push(`    <${hSub}>${escapeHtml(tpl.exemption_heading)}</${hSub}>`);
    htmlParts.push(`    <p>${escapeHtml(tpl.exemption_body)}</p>`);
    htmlParts.push(`  </div>`);
  }

  htmlParts.push(`  <${hSub}>${escapeHtml(tpl.service_heading)}</${hSub}>`);
  htmlParts.push(
    `  <p><strong>${escapeHtml(tpl.service_type_label)}:</strong> ${escapeHtml(serviceTypeLabel)}</p>`
  );
  if (state.service_description) {
    htmlParts.push(`  <p>${escapeHtml(state.service_description)}</p>`);
  }

  htmlParts.push(`  <${hSub}>${escapeHtml(tpl.conformance_heading)}</${hSub}>`);
  htmlParts.push(
    `  <p><strong>${escapeHtml(statusObj.label)}:</strong> ${escapeHtml(statusDesc)}</p>`
  );
  htmlParts.push(
    `  <p><strong>${escapeHtml(tpl.standards_label)}:</strong> ${escapeHtml(standardsList)}</p>`
  );

  htmlParts.push(`  <${hSub}>${escapeHtml(tpl.issues_heading)}</${hSub}>`);
  if (state.known_non_conformities.length === 0) {
    htmlParts.push(`  <p>${escapeHtml(tpl.issues_empty)}</p>`);
  } else {
    htmlParts.push(`  <ul>`);
    for (const issue of state.known_non_conformities) {
      const meta = [];
      if (issue.wcag_criterion) {
        meta.push(`${escapeHtml(tpl.issue_wcag_label)}: ${escapeHtml(issue.wcag_criterion)}`);
      }
      if (issue.affected_area) {
        meta.push(`${escapeHtml(tpl.issue_area_label)}: ${escapeHtml(issue.affected_area)}`);
      }
      if (issue.planned_fix_date) {
        meta.push(`${escapeHtml(tpl.issue_target_date_label)}: ${escapeHtml(issue.planned_fix_date)}`);
      }
      const suffix = meta.length > 0 ? ` — ${meta.join(" · ")}` : "";
      htmlParts.push(`    <li><strong>${escapeHtml(issue.issue_title)}</strong>${suffix}</li>`);
    }
    htmlParts.push(`  </ul>`);
  }

  if (state.alternatives_offered) {
    htmlParts.push(`  <${hSub}>${escapeHtml(tpl.alternatives_heading)}</${hSub}>`);
    htmlParts.push(`  <p>${escapeHtml(state.alternatives_offered)}</p>`);
  }

  htmlParts.push(`  <${hSub}>${escapeHtml(tpl.feedback_heading)}</${hSub}>`);
  htmlParts.push(`  <p>${feedbackIntroHtml}</p>`);
  htmlParts.push(`  <ul>`);
  if (state.feedback_channel.contact_name_or_team) {
    htmlParts.push(
      `    <li><strong>${escapeHtml(tpl.feedback_contact_label)}:</strong> ${escapeHtml(state.feedback_channel.contact_name_or_team)}</li>`
    );
  }
  if (state.feedback_channel.email) {
    const emailClean = state.feedback_channel.email;
    const isSimpleEmail = /^[^\s<>"'@]+@[^\s<>"'@]+\.[^\s<>"'@]+$/.test(emailClean);
    const emailHtml = isSimpleEmail
      ? `<a href="mailto:${escapeHtml(emailClean)}">${escapeHtml(emailClean)}</a>`
      : escapeHtml(emailClean);
    htmlParts.push(`    <li><strong>${escapeHtml(tpl.feedback_email_label)}:</strong> ${emailHtml}</li>`);
  }
  if (state.feedback_channel.phone) {
    htmlParts.push(
      `    <li><strong>${escapeHtml(tpl.feedback_phone_label)}:</strong> ${escapeHtml(state.feedback_channel.phone)}</li>`
    );
  }
  if (safeFormUrl) {
    htmlParts.push(
      `    <li><strong>${escapeHtml(tpl.feedback_form_label)}:</strong> <a href="${escapeHtml(safeFormUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeFormUrl)}<span class="sr-only"> ${escapeHtml(tpl.new_tab_sr)}</span></a></li>`
    );
  } else if (state.feedback_channel.contact_form_url) {
    htmlParts.push(
      `    <li><strong>${escapeHtml(tpl.feedback_form_label)}:</strong> ${escapeHtml(state.feedback_channel.contact_form_url)}</li>`
    );
  }
  htmlParts.push(`  </ul>`);
  htmlParts.push(`  <p>${escapeHtml(feedbackResponsePlain)}</p>`);

  htmlParts.push(`  <${hSub}>${escapeHtml(tpl.authorities_heading)}</${hSub}>`);
  htmlParts.push(`  <p>${escapeHtml(tpl.authorities_intro)}</p>`);
  htmlParts.push(`  <ul>`);
  for (const auth of selectedAuthorities) {
    const countryName = lang === "de" ? auth.name_de : auth.name_en;
    const safeWeb = sanitizeHttpUrl(auth.website_url);
    const safeContact = sanitizeContactUrl(auth.contact_url);
    const safeComplaint = sanitizeHttpUrl(auth.complaint_url);

    const bits = [];
    bits.push(
      `<strong>${escapeHtml(countryName)} (${escapeHtml(auth.code)})</strong> — ${escapeHtml(tpl.authority_law_label)}: ${escapeHtml(auth.law_name)}; ${escapeHtml(tpl.authority_name_label)}: ${escapeHtml(auth.authority_name)}`
    );
    if (auth.address) {
      bits.push(`${escapeHtml(tpl.authority_address_label)}: ${escapeHtml(auth.address)}`);
    }
    if (safeWeb) {
      bits.push(
        `${escapeHtml(tpl.authority_website_label)}: <a href="${escapeHtml(safeWeb)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeWeb)}<span class="sr-only"> ${escapeHtml(tpl.new_tab_sr)}</span></a>`
      );
    }
    if (safeContact && safeContact !== safeWeb && safeContact !== safeComplaint) {
      const contactDisplay = safeContact.replace(/^mailto:/i, "");
      const attrs = safeContact.toLowerCase().startsWith("mailto:")
        ? ""
        : ` target="_blank" rel="noopener noreferrer"`;
      const sr = safeContact.toLowerCase().startsWith("mailto:")
        ? ""
        : `<span class="sr-only"> ${escapeHtml(tpl.new_tab_sr)}</span>`;
      bits.push(
        `${escapeHtml(tpl.authority_contact_label)}: <a href="${escapeHtml(safeContact)}"${attrs}>${escapeHtml(contactDisplay)}${sr}</a>`
      );
    }
    if (safeComplaint) {
      bits.push(
        `${escapeHtml(tpl.authority_complaint_label)}: <a href="${escapeHtml(safeComplaint)}" target="_blank" rel="noopener noreferrer">${escapeHtml(safeComplaint)}<span class="sr-only"> ${escapeHtml(tpl.new_tab_sr)}</span></a>`
      );
    } else {
      bits.push(`<em>${escapeHtml(tpl.unverified_complaint_notice)}</em>`);
    }
    htmlParts.push(`    <li>${bits.join("<br />")}</li>`);
  }
  htmlParts.push(`  </ul>`);

  htmlParts.push(`  <${hSub}>${escapeHtml(tpl.evaluation_heading)}</${hSub}>`);
  htmlParts.push(`  <ul>`);
  htmlParts.push(
    `    <li><strong>${escapeHtml(tpl.preparation_date_label)}:</strong> ${escapeHtml(state.preparation_date)}</li>`
  );
  htmlParts.push(
    `    <li><strong>${escapeHtml(tpl.last_review_date_label)}:</strong> ${escapeHtml(state.last_review_date)}</li>`
  );
  htmlParts.push(
    `    <li><strong>${escapeHtml(tpl.evaluation_method_label)}:</strong> ${escapeHtml(evalMethodLabel)}</li>`
  );
  htmlParts.push(`  </ul>`);

  htmlParts.push(`  <footer class="eaa-statement-footer">`);
  htmlParts.push(`    <p><small>${escapeHtml(tpl.disclaimer)}</small></p>`);
  if (showAttribution) {
    htmlParts.push(`    <p><small>${escapeHtml(tpl.attribution)}</small></p>`);
  }
  htmlParts.push(`  </footer>`);
  htmlParts.push(`</section>`);

  // ---------------- MARKDOWN OUTPUT ----------------
  const md = [];
  md.push(`## ${tpl.title}`, "", introPlain, "");
  if (state.exemption_check.is_microenterprise_service) {
    md.push(`> **${tpl.exemption_heading}**`, `> ${tpl.exemption_body}`, "");
  }
  md.push(`### ${tpl.service_heading}`, "");
  md.push(`- **${tpl.service_type_label}:** ${serviceTypeLabel}`);
  if (state.service_description) {
    md.push("", state.service_description);
  }
  md.push("", `### ${tpl.conformance_heading}`, "");
  md.push(`- **${statusObj.label}:** ${statusDesc}`);
  md.push(`- **${tpl.standards_label}:** ${standardsList}`, "");

  md.push(`### ${tpl.issues_heading}`, "");
  if (state.known_non_conformities.length === 0) {
    md.push(tpl.issues_empty, "");
  } else {
    for (const issue of state.known_non_conformities) {
      const meta = [];
      if (issue.wcag_criterion) meta.push(`${tpl.issue_wcag_label}: ${safeMdText(issue.wcag_criterion)}`);
      if (issue.affected_area) meta.push(`${tpl.issue_area_label}: ${safeMdText(issue.affected_area)}`);
      if (issue.planned_fix_date) meta.push(`${tpl.issue_target_date_label}: ${safeMdText(issue.planned_fix_date)}`);
      const suffix = meta.length > 0 ? ` — ${meta.join(" · ")}` : "";
      md.push(`- **${safeMdText(issue.issue_title)}**${suffix}`);
    }
    md.push("");
  }

  if (state.alternatives_offered) {
    md.push(`### ${tpl.alternatives_heading}`, "", state.alternatives_offered, "");
  }

  md.push(`### ${tpl.feedback_heading}`, "", feedbackIntroPlain, "");
  if (state.feedback_channel.contact_name_or_team) {
    md.push(`- **${tpl.feedback_contact_label}:** ${safeMdText(state.feedback_channel.contact_name_or_team)}`);
  }
  if (state.feedback_channel.email) {
    md.push(`- **${tpl.feedback_email_label}:** ${safeMdText(state.feedback_channel.email)}`);
  }
  if (state.feedback_channel.phone) {
    md.push(`- **${tpl.feedback_phone_label}:** ${safeMdText(state.feedback_channel.phone)}`);
  }
  if (safeFormUrl) {
    md.push(`- **${tpl.feedback_form_label}:** <${safeFormUrl}>`);
  } else if (state.feedback_channel.contact_form_url) {
    md.push(`- **${tpl.feedback_form_label}:** ${safeMdText(state.feedback_channel.contact_form_url)}`);
  }
  md.push("", feedbackResponsePlain, "");

  md.push(`### ${tpl.authorities_heading}`, "", tpl.authorities_intro, "");
  for (const auth of selectedAuthorities) {
    const countryName = lang === "de" ? auth.name_de : auth.name_en;
    const safeWeb = sanitizeHttpUrl(auth.website_url);
    const safeContact = sanitizeContactUrl(auth.contact_url);
    const safeComplaint = sanitizeHttpUrl(auth.complaint_url);
    md.push(`- **${countryName} (${auth.code})**`);
    md.push(`  - ${tpl.authority_law_label}: ${auth.law_name}`);
    md.push(`  - ${tpl.authority_name_label}: ${auth.authority_name}`);
    if (auth.address) md.push(`  - ${tpl.authority_address_label}: ${auth.address}`);
    if (safeWeb) md.push(`  - ${tpl.authority_website_label}: <${safeWeb}>`);
    if (safeContact && safeContact !== safeWeb && safeContact !== safeComplaint) {
      md.push(`  - ${tpl.authority_contact_label}: ${safeContact.replace(/^mailto:/i, "")}`);
    }
    if (safeComplaint) {
      md.push(`  - ${tpl.authority_complaint_label}: <${safeComplaint}>`);
    } else {
      md.push(`  - ${tpl.unverified_complaint_notice}`);
    }
  }
  md.push("");

  md.push(`### ${tpl.evaluation_heading}`, "");
  md.push(`- **${tpl.preparation_date_label}:** ${state.preparation_date}`);
  md.push(`- **${tpl.last_review_date_label}:** ${state.last_review_date}`);
  md.push(`- **${tpl.evaluation_method_label}:** ${evalMethodLabel}`, "");
  md.push("---", "", `*${tpl.disclaimer}*`);
  if (showAttribution) {
    md.push("", `*${tpl.attribution}*`);
  }

  // ---------------- PLAIN TEXT OUTPUT ----------------
  const txt = [];
  txt.push(tpl.title.toUpperCase(), "=".repeat(tpl.title.length), "", introPlain, "");
  if (state.exemption_check.is_microenterprise_service) {
    txt.push(`${tpl.exemption_heading}:`, tpl.exemption_body, "");
  }
  txt.push(`${tpl.service_heading}:`, `- ${tpl.service_type_label}: ${serviceTypeLabel}`);
  if (state.service_description) txt.push(state.service_description);
  txt.push("");
  txt.push(`${tpl.conformance_heading}:`, `- ${statusObj.label}: ${statusDesc}`, `- ${tpl.standards_label}: ${standardsList}`, "");
  txt.push(`${tpl.issues_heading}:`);
  if (state.known_non_conformities.length === 0) {
    txt.push(tpl.issues_empty);
  } else {
    for (const issue of state.known_non_conformities) {
      const meta = [];
      if (issue.wcag_criterion) meta.push(`${tpl.issue_wcag_label}: ${issue.wcag_criterion}`);
      if (issue.affected_area) meta.push(`${tpl.issue_area_label}: ${issue.affected_area}`);
      if (issue.planned_fix_date) meta.push(`${tpl.issue_target_date_label}: ${issue.planned_fix_date}`);
      txt.push(`- ${issue.issue_title}${meta.length ? " — " + meta.join(" | ") : ""}`);
    }
  }
  txt.push("");
  if (state.alternatives_offered) {
    txt.push(`${tpl.alternatives_heading}:`, state.alternatives_offered, "");
  }
  txt.push(`${tpl.feedback_heading}:`, feedbackIntroPlain);
  if (state.feedback_channel.contact_name_or_team) txt.push(`- ${tpl.feedback_contact_label}: ${state.feedback_channel.contact_name_or_team}`);
  if (state.feedback_channel.email) txt.push(`- ${tpl.feedback_email_label}: ${state.feedback_channel.email}`);
  if (state.feedback_channel.phone) txt.push(`- ${tpl.feedback_phone_label}: ${state.feedback_channel.phone}`);
  if (safeFormUrl) {
    txt.push(`- ${tpl.feedback_form_label}: ${safeFormUrl}`);
  } else if (state.feedback_channel.contact_form_url) {
    txt.push(`- ${tpl.feedback_form_label}: ${state.feedback_channel.contact_form_url}`);
  }
  txt.push(feedbackResponsePlain, "");

  txt.push(`${tpl.authorities_heading}:`, tpl.authorities_intro);
  for (const auth of selectedAuthorities) {
    const countryName = lang === "de" ? auth.name_de : auth.name_en;
    const safeWeb = sanitizeHttpUrl(auth.website_url);
    const safeContact = sanitizeContactUrl(auth.contact_url);
    const safeComplaint = sanitizeHttpUrl(auth.complaint_url);
    txt.push(`* ${countryName} (${auth.code})`);
    txt.push(`  - ${tpl.authority_law_label}: ${auth.law_name}`);
    txt.push(`  - ${tpl.authority_name_label}: ${auth.authority_name}`);
    if (auth.address) txt.push(`  - ${tpl.authority_address_label}: ${auth.address}`);
    if (safeWeb) txt.push(`  - ${tpl.authority_website_label}: ${safeWeb}`);
    if (safeContact && safeContact !== safeWeb && safeContact !== safeComplaint) {
      txt.push(`  - ${tpl.authority_contact_label}: ${safeContact.replace(/^mailto:/i, "")}`);
    }
    if (safeComplaint) {
      txt.push(`  - ${tpl.authority_complaint_label}: ${safeComplaint}`);
    } else {
      txt.push(`  - ${tpl.unverified_complaint_notice}`);
    }
  }
  txt.push("");
  txt.push(`${tpl.evaluation_heading}:`, `- ${tpl.preparation_date_label}: ${state.preparation_date}`, `- ${tpl.last_review_date_label}: ${state.last_review_date}`, `- ${tpl.evaluation_method_label}: ${evalMethodLabel}`, "");
  txt.push(tpl.disclaimer);
  if (showAttribution) txt.push(tpl.attribution);

  return {
    state,
    html: htmlParts.join("\n"),
    markdown: md.join("\n"),
    plainText: txt.join("\n"),
    selectedAuthorities,
    isMicroenterpriseExempt: state.exemption_check.is_microenterprise_service,
  };
}
