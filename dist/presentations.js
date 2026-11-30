"use strict";

const brief = $("#brief");
const planField = brief.elements.namedItem("plan");
const rushField = brief.elements.namedItem("rush");
const deadlineField = brief.elements.namedItem("deadline");
const backgroundField = brief.elements.namedItem("background");
const swatches = $("#swatches");
const palette = {
  White: "#ffffff", Cream: "#fff6e0", Sky: "#dbeafe", Mint: "#d9f5e8",
  Blush: "#ffe0e6", Navy: "#14213d", Charcoal: "#2b2b2b",
};

const dateInManila = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
});
function updateDateMinimum() {
  const bits = Object.fromEntries(dateInManila.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  deadlineField.min = [bits.year, bits.month, bits.day].join("-");
}

function refreshEstimate() {
  const pro = planField.value === "pro";
  rushField.disabled = !pro;
  if (!pro) rushField.checked = false;
  const amount = (pro ? 450 : 250) + (rushField.checked ? 150 : 0);
  $("#estimate").textContent = new Intl.NumberFormat("en-PH", {
    style: "currency", currency: "PHP", maximumFractionDigits: 0,
  }).format(amount);
}

function refreshPreview() {
  const hex = backgroundField.value;
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = (value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  $("#slide-preview").style.backgroundColor = hex;
  $("#slide-preview").style.color = luminance > 0.179 ? "#000" : "#fff";
  for (const button of swatches.querySelectorAll("button")) button.setAttribute("aria-pressed", button.dataset.color === hex);
}

function renderSwatches() {
  swatches.replaceChildren(...Object.entries(palette).map(([name, color]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.color = color;
    button.style.setProperty("--swatch-color", color);
    button.title = tr(name);
    button.setAttribute("aria-label", tr(name));
    return button;
  }));
  refreshPreview();
}

for (const link of document.querySelectorAll("[data-plan]")) {
  link.addEventListener("click", () => {
    planField.value = link.dataset.plan;
    refreshEstimate();
    $("#brief-status").textContent = "";
  });
}
planField.addEventListener("change", refreshEstimate);
rushField.addEventListener("change", refreshEstimate);
deadlineField.addEventListener("focus", updateDateMinimum);
backgroundField.addEventListener("input", refreshPreview);
swatches.addEventListener("click", (event) => {
  const button = event.target.closest("[data-color]");
  if (button) {
    backgroundField.value = button.dataset.color;
    refreshPreview();
  }
});
brief.addEventListener("input", () => {
  $("#brief-status").textContent = "";
});

brief.addEventListener("submit", (event) => {
  event.preventDefault();
  updateDateMinimum();
  if (!brief.reportValidity()) return;

  const data = new FormData(brief);
  const value = (name) => data.get(name)?.trim() || "";
  const pair = (label, text) => tr(label) + ": " + text;
  const body = [
    "StudyBonao — " + tr("briefHeading"),
    "",
    pair("yourName", value("name")),
    pair("email", value("email")),
    pair("plan", tr(planField.value)),
    pair("estimate", $("#estimate").textContent),
    pair("deadline", value("deadline")),
    pair("rushLabel", tr(rushField.checked ? "yes" : "no")),
    pair("background", value("background")),
    pair("topic", value("topic")),
    "",
    tr("briefDetails"),
    value("details"),
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", body], { type: "text/plain;charset=utf-8" }));
  const download = document.createElement("a");
  download.href = url;
  download.download = "studybonao-presentation-brief.txt";
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  $("#brief-status").textContent = tr("briefDownloaded");
});

document.addEventListener("study-language-change", () => {
  renderSwatches();
  if ($("#brief-status").textContent) $("#brief-status").textContent = tr("briefDownloaded");
});
updateDateMinimum();
renderSwatches();
refreshEstimate();
