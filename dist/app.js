"use strict";

const $ = (selector) => document.querySelector(selector);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

const STORAGE_KEY = "studybonao.study.v1";
const PAGE_SIZE = 9;
const lessonById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
const preferred = [
  "pythagorean-theorem", "photosynthesis-explained", "essay-structure-guide",
  "numbers-1-to-10", "the-water-cycle", "philippine-revolution-notes",
  "intro-to-python-cheat-sheet", "writing-a-thesis-statement", "cell-cycle-summary",
];
const subjectStyles = {
  Mathematics: ["math", "lavender"],
  Science: ["science", "green"],
  English: ["type", "peach"],
  History: ["history", "gold"],
  "Computer Science": ["code", "blue"],
  "Study skills": ["spark", "lavender"],
  Geography: ["world", "green"],
  Economics: ["chart", "gold"],
  "Araling Panlipunan": ["world", "blue"],
  Filipino: ["type", "rose"],
};
const subjects = Object.keys(subjectStyles);
const primaryLessons = new Set(preferred);
const orderedLessons = [
  ...preferred.map((id) => lessonById.get(id)),
  ...lessons.filter((lesson) => !primaryLessons.has(lesson.id)).sort((a, b) =>
    gradeLevels.indexOf(a.grade) - gradeLevels.indexOf(b.grade) || a.title.localeCompare(b.title)),
];
const normalize = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const searchIndex = new Map(lessons.map((lesson) => [
  lesson.id, normalize([lesson.title, lesson.summary, lesson.grade, lesson.subject].join(" ")),
]));

function readProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (stored && typeof stored === "object") return stored;
  } catch {
    // The study tools also work when browser storage is unavailable.
  }
  return {};
}

const stored = readProgress();
const bookmarks = new Set(Array.isArray(stored.bookmarks) ? stored.bookmarks.filter((id) => lessonById.has(id)) : []);
const decks = Object.assign(Object.create(null), stored.decks);
let recent = lessonById.has(stored.recent) ? stored.recent : null;
let language = stored.language === "fil" ? "fil" : "en";
let savedOnly = false;
let limit = PAGE_SIZE;
let activeLesson = null;
let flashcards = [];
let revealed = false;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ bookmarks: [...bookmarks], decks, recent, language }));
  } catch {
    // Keep the current session usable in private or storage-restricted browsers.
  }
}

const english = Object.fromEntries([...document.querySelectorAll("[data-text], [data-placeholder], [data-label], [data-title]")]
  .flatMap((element) => [
    [element.dataset.text, element.textContent],
    [element.dataset.placeholder, element.getAttribute("placeholder")],
    [element.dataset.label, element.getAttribute("aria-label")],
    [element.dataset.title, element.getAttribute("title")],
  ]).filter(([key, value]) => key && value));
Object.assign(english, {
  resume: "Continue",
  allGradeOptions: "All grades",
  allSubjectOptions: "All subjects",
  results: "Showing {shown} of {total} {noun}",
  onlySaved: "Saved lessons",
  noResults: "No matching lessons",
  noResultsDescription: "Try another topic, grade, or subject.",
  noSaved: "No saved lessons yet",
  noSavedDescription: "Use the bookmark on any lesson so you can find it again.",
  exitSaved: "Browse all lessons",
  openLesson: "Open lesson",
  saveLesson: "Bookmark {title}",
  removeLesson: "Remove bookmark for {title}",
  gradeName: "Grade {number}",
  college: "College",
  inDetail: "In detail",
  keyPoints: "Key points",
  workedExample: "Worked example",
  checkYourself: "Check yourself",
  video: "Find a video on this topic",
  cardNumber: "Card {number} of {total}",
  knownCount: "{known} of {total} remembered",
  cardProgress: "Flashcards reviewed",
  question: "Question",
  answer: "Answer",
  showAnswer: "Reveal answer",
  again: "Review again",
  remembered: "I remembered",
  reviewHint: "You can leave this lesson and pick up your review later in this browser.",
  deckComplete: "Review complete",
  deckResult: "You remembered {known} of {total} cards.",
  reviewMissed: "Review {count} again",
  startOver: "Start over",
  rushLabel: "24-hour rush",
  briefDownloaded: "Your brief is ready to share with your designer.",
  yes: "Yes",
  no: "No",
});

const tr = (key, values = {}) => {
  const localized = language === "fil" ? filipino[key] : undefined;
  return (localized ?? english[key] ?? key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
};
const gradeText = (grade) => grade === "College" ? tr("college") : tr("gradeName", { number: grade.split(" ")[1] });
const numberText = (value) => new Intl.NumberFormat(language === "fil" ? "fil-PH" : "en-PH").format(value);

function setInterfaceLanguage() {
  document.documentElement.lang = language;
  $("#language").value = language;
  for (const element of document.querySelectorAll("[data-text]")) element.textContent = tr(element.dataset.text);
  for (const element of document.querySelectorAll("[data-placeholder]")) element.placeholder = tr(element.dataset.placeholder);
  for (const element of document.querySelectorAll("[data-label]")) element.setAttribute("aria-label", tr(element.dataset.label));
  for (const element of document.querySelectorAll("[data-title]")) element.title = tr(element.dataset.title);

  const grade = $("#grade");
  const subject = $("#subject");
  const gradeValue = grade.value;
  const subjectValue = subject.value;
  grade.replaceChildren(new Option(tr("allGradeOptions"), ""), ...gradeLevels.map((level) => new Option(gradeText(level), level)));
  subject.replaceChildren(new Option(tr("allSubjectOptions"), ""), ...subjects.map((name) => new Option(tr(name), name)));
  grade.value = gradeValue;
  subject.value = subjectValue;
  renderLibrary();
  updateShortcuts();
  document.dispatchEvent(new Event("study-language-change"));
}

function subjectMark(subject) {
  const [symbol, tone] = subjectStyles[subject];
  return `<span class="subject-mark tone-${tone}"><span class="subject-symbol">${icon(symbol)}</span><span class="subject-label">${escapeHtml(tr(subject))}</span></span>`;
}

function bookmarkLabel(lesson) {
  return tr(bookmarks.has(lesson.id) ? "removeLesson" : "saveLesson", { title: lesson.title });
}

function lessonCard(lesson) {
  const { id, title, summary, grade, subject } = lesson;
  const label = escapeHtml(bookmarkLabel(lesson));
  return `<article class="lesson-card">
    <div class="card-top">
      ${subjectMark(subject)}
      <button class="icon-button" type="button" data-bookmark="${id}" aria-label="${label}" title="${label}" aria-pressed="${bookmarks.has(id)}">${icon("bookmark")}</button>
    </div>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(summary)}</p>
    <div class="card-footer">
      <span class="grade-label">${gradeText(grade)}</span>
      <button class="button button-subtle" type="button" data-open="${id}" aria-label="${escapeHtml(`${tr("openLesson")} · ${title}`)}">${tr("openLesson")}</button>
    </div>
  </article>`;
}

function renderLibrary() {
  const query = normalize($("#query").value);
  const words = query ? query.split(" ") : [];
  const grade = $("#grade").value;
  const subject = $("#subject").value;
  const list = orderedLessons.filter((lesson) => {
    if ((savedOnly && !bookmarks.has(lesson.id)) || (grade && grade !== lesson.grade) || (subject && subject !== lesson.subject)) return false;
    if (!words.length) return true;
    const searchText = searchIndex.get(lesson.id) + (language === "fil" ? " " + normalize(`${tr(lesson.subject)} ${gradeText(lesson.grade)}`) : "");
    return words.every((word) => searchText.includes(word));
  });
  if (query) {
    const titleMatches = (lesson) => normalize(lesson.title).includes(query);
    list.sort((a, b) => Number(titleMatches(b)) - Number(titleMatches(a)));
  }

  const shown = list.slice(0, limit);
  const unfilteredSaved = savedOnly && !query && !grade && !subject;
  const noBookmarks = unfilteredSaved && !bookmarks.size;
  $("#lesson-grid").innerHTML = shown.length ? shown.map(lessonCard).join("") : `<div class="empty">
    <span class="fact-icon">${icon(noBookmarks ? "bookmark" : "search")}</span>
    <h3>${tr(noBookmarks ? "noSaved" : "noResults")}</h3>
    <p>${tr(noBookmarks ? "noSavedDescription" : "noResultsDescription")}</p>
    ${noBookmarks ? `<button type="button" class="text-button" data-exit-saved>${tr("exitSaved")}</button>` : ""}
  </div>`;
  const results = tr("results", {
    shown: numberText(shown.length), total: numberText(list.length), noun: list.length === 1 ? "lesson" : "lessons",
  });
  $("#result-count").textContent = (savedOnly ? tr("onlySaved") + " · " : "") + results;
  $("#reset").hidden = !($("#query").value || grade || subject);
  $("#more").hidden = list.length <= limit;
}

function updateShortcuts() {
  $("#saved-shortcut").setAttribute("aria-pressed", savedOnly);
  $("#saved-count").textContent = bookmarks.size ? numberText(bookmarks.size) : "";
  $("#saved-count").hidden = !bookmarks.size;

  const resume = $("#resume");
  const lesson = lessonById.get(recent);
  resume.hidden = !lesson;
  if (lesson) resume.innerHTML = `${icon("clock")}<span>${tr("resume")} · ${escapeHtml(lesson.title)}</span>`;
}

function updateBookmarkButton(button, lesson) {
  button.setAttribute("aria-pressed", bookmarks.has(lesson.id));
  button.setAttribute("aria-label", bookmarkLabel(lesson));
  button.title = bookmarkLabel(lesson);
}

function toggleBookmark(id) {
  if (bookmarks.has(id)) bookmarks.delete(id);
  else bookmarks.add(id);
  persist();
  updateShortcuts();

  const gridButton = $(`[data-bookmark="${id}"]`);
  if (savedOnly) {
    const focused = document.activeElement === gridButton;
    const oldIndex = [...document.querySelectorAll("[data-bookmark]")].indexOf(gridButton);
    renderLibrary();
    if (focused) {
      const remaining = [...document.querySelectorAll("[data-bookmark]")];
      (remaining[Math.min(oldIndex, remaining.length - 1)] || $("[data-exit-saved]") || $("#query")).focus();
    }
  } else if (gridButton) {
    updateBookmarkButton(gridButton, lessonById.get(id));
  }
  if (activeLesson?.id === id) updateBookmarkButton($("#lesson-save"), activeLesson);
}

function resetFilters() {
  $("#query").value = "";
  $("#grade").value = "";
  $("#subject").value = "";
  limit = PAGE_SIZE;
}

function toggleSaved(shouldShow) {
  savedOnly = shouldShow;
  resetFilters();
  renderLibrary();
  updateShortcuts();
  $("#materials").scrollIntoView({ block: "start" });
}

const featuredFlashcards = {
  "photosynthesis-explained": [
    ["What three inputs do plants use for photosynthesis?", "Light, water, and carbon dioxide."],
    ["Where in a plant cell does photosynthesis take place?", "In the chloroplasts."],
    ["What pigment captures light energy for photosynthesis?", "Chlorophyll."],
    ["What two products does photosynthesis make?", "Glucose and oxygen."],
  ],
  "pythagorean-theorem": [
    ["What does the Pythagorean theorem say about a right triangle?", "The squares of the two legs add up to the square of the hypotenuse, so a² + b² = c²."],
    ["Which side is the hypotenuse?", "The side opposite the 90° angle. It is the longest side."],
    ["The legs of a right triangle are 6 cm and 8 cm. How long is the hypotenuse?", "10 cm, since 6² + 8² = 100 and √100 = 10."],
    ["Can you apply the Pythagorean theorem to a triangle with no right angle?", "No. The theorem applies only to right triangles."],
  ],
  "essay-structure-guide": [
    ["What is the role of a thesis in an essay?", "It states the main argument the essay will support."],
    ["What should a topic sentence tell the reader?", "The single idea the paragraph will explain or support."],
    ["What three elements belong in a strong body paragraph?", "A claim, evidence, and an explanation of how the evidence supports the claim."],
    ["What should the conclusion do with the thesis?", "Restate it in new words and explain why the argument matters."],
  ],
};

function makeFlashcards(lesson) {
  if (featuredFlashcards[lesson.id]) return featuredFlashcards[lesson.id];
  const cards = [[lesson.question, lesson.answer]];
  const used = new Set();
  for (const point of lesson.points.slice(0, 3)) {
    // Use source notes as fill-in-the-blank prompts without inventing new facts.
    const words = [...point.matchAll(/\p{L}{4,}/gu)]
      .filter(([word]) => !used.has(word.toLowerCase()) && !/^(about|another|because|before|between|every|first|often|their|these|those|using|which)$/i.test(word))
      .sort((a, b) => b[0].length - a[0].length);
    const word = words[0];
    if (!word) continue;
    used.add(word[0].toLowerCase());
    const prompt = point.slice(0, word.index) + "____" + point.slice(word.index + word[0].length);
    cards.push([prompt, point]);
  }
  return cards;
}

function deckState() {
  const deck = decks[activeLesson.id];
  if (deck && Array.isArray(deck.ratings) && deck.ratings.length === flashcards.length &&
    deck.ratings.every((rating) => rating === null || rating === "known" || rating === "again")) return deck;
  const fresh = { ratings: Array(flashcards.length).fill(null) };
  decks[activeLesson.id] = fresh;
  return fresh;
}

function renderFlashcards(focusTarget) {
  const panel = $("#cards-panel");
  const { ratings } = deckState();
  const index = ratings.indexOf(null);
  const total = flashcards.length;
  const known = ratings.filter((rating) => rating === "known").length;
  const missed = total - known;

  if (index < 0) {
    panel.innerHTML = `<div class="deck-complete">
      <span class="fact-icon">${icon("check")}</span>
      <h3 id="deck-summary" tabindex="-1">${tr("deckComplete")}</h3>
      <p>${tr("deckResult", { known, total })}</p>
      <div class="deck-actions">
        ${missed ? `<button type="button" class="button button-primary" data-deck-action="missed">${tr("reviewMissed", { count: missed })}</button>` : ""}
        <button type="button" class="button button-subtle" data-deck-action="reset">${icon("repeat")}${tr("startOver")}</button>
      </div>
    </div>`;
    if (focusTarget) $("#deck-summary").focus({ preventScroll: true });
    return;
  }

  const [question, answer] = flashcards[index];
  panel.innerHTML = `<div class="deck-meta"><span>${tr("cardNumber", { number: index + 1, total })}</span><span>${tr("knownCount", { known, total })}</span></div>
    <progress class="deck-progress" max="${total}" value="${ratings.filter((rating) => rating !== null).length}" aria-label="${tr("cardProgress")}"></progress>
    <div class="flashcard${revealed ? " answer" : ""}">
      <span class="side-label">${icon(revealed ? "check" : "cards")}${tr(revealed ? "answer" : "question")}</span>
      <p id="flash-text" class="flash-text" tabindex="-1">${escapeHtml(revealed ? answer : question)}</p>
      ${revealed ? `<p class="flash-question">${escapeHtml(question)}</p>` : ""}
    </div>
    <div class="deck-actions">${revealed ? `
      <button type="button" class="button button-subtle" data-deck-action="again">${icon("repeat")}${tr("again")}</button>
      <button type="button" class="button button-primary" data-deck-action="known">${icon("check")}${tr("remembered")}</button>` : `
      <button type="button" class="button button-primary" data-deck-action="reveal">${tr("showAnswer")}</button>`}
    </div>
    <p class="deck-review">${tr("reviewHint")}</p>`;
  if (focusTarget) $("#flash-text").focus({ preventScroll: true });
}

function handleDeckAction(action) {
  const { ratings } = deckState();
  if (action === "reveal") {
    revealed = true;
  } else {
    const index = ratings.indexOf(null);
    if (action === "reset") ratings.fill(null);
    else if (action === "missed") {
      ratings.forEach((rating, position) => {
        if (rating === "again") ratings[position] = null;
      });
    } else if (revealed && index >= 0) {
      ratings[index] = action;
    }
    revealed = false;
    persist();
  }
  renderFlashcards(true);
}

function renderNotes(lesson) {
  const caption = lesson.id === "cell-cycle-summary" ? "Interphase and the four stages of mitosis" : lesson.caption;
  const figure = Object.hasOwn(lessonDiagrams, lesson.id) ?
    `<figure class="lesson-figure">${lessonDiagrams[lesson.id]}<figcaption>${escapeHtml(caption)}</figcaption></figure>` : "";
  $("#notes-panel").innerHTML = `<p class="lesson-summary">${escapeHtml(lesson.summary)}</p>
    ${lesson.detail ? `<h3>${tr("inDetail")}</h3><p>${escapeHtml(lesson.detail)}</p>` : ""}
    ${figure}
    <h3>${tr("keyPoints")}</h3>
    <ul>${lesson.points.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul>
    ${lesson.example ? `<h3>${tr("workedExample")}</h3><ol>${lesson.example.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` : ""}
    <h3>${tr("checkYourself")}</h3>
    <details><summary>${escapeHtml(lesson.question)}</summary><p>${escapeHtml(lesson.answer)}</p></details>
    <a class="video-link" href="https://www.youtube.com/results?search_query=${encodeURIComponent(lesson.title + " lesson explained")}" target="_blank" rel="noopener">${tr("video")}</a>`;
}

function setLessonView(cards) {
  $("#show-notes").setAttribute("aria-pressed", !cards);
  $("#show-cards").setAttribute("aria-pressed", cards);
  $("#notes-panel").hidden = cards;
  $("#cards-panel").hidden = !cards;
  if (cards) renderFlashcards(false);
}

function openLesson(id, fromFlashcards = false) {
  const lesson = lessonById.get(id);
  if (!lesson) return;
  activeLesson = lesson;
  recent = lesson.id;
  flashcards = makeFlashcards(lesson);
  revealed = false;
  $("#lesson-title").textContent = lesson.title;
  $("#lesson-meta").innerHTML = `${subjectMark(lesson.subject)}<span class="grade-label">${gradeText(lesson.grade)}</span>`;
  updateBookmarkButton($("#lesson-save"), lesson);
  renderNotes(lesson);
  setLessonView(fromFlashcards);
  const dialog = $("#lesson-dialog");
  dialog.showModal();
  dialog.scrollTop = 0;
  $("#lesson-title").focus({ preventScroll: true });
  persist();
  updateShortcuts();
}

function updateFilters() {
  limit = PAGE_SIZE;
  renderLibrary();
}

$("#language").addEventListener("change", (event) => {
  language = event.target.value;
  persist();
  setInterfaceLanguage();
});
$("#query").addEventListener("input", updateFilters);
$("#grade").addEventListener("change", updateFilters);
$("#subject").addEventListener("change", updateFilters);
$("#library-search").addEventListener("submit", (event) => event.preventDefault());
$("#reset").addEventListener("click", () => {
  resetFilters();
  renderLibrary();
  $("#query").focus();
});
$("#saved-shortcut").addEventListener("click", () => toggleSaved(!savedOnly));
$("#resume").addEventListener("click", () => {
  const rating = decks[recent]?.ratings;
  openLesson(recent, Array.isArray(rating) && rating.some((result) => result !== null));
});
$("#more").addEventListener("click", () => {
  const previousLimit = limit;
  limit += PAGE_SIZE;
  renderLibrary();
  document.querySelectorAll("[data-open]")[previousLimit]?.focus();
});
$("#lesson-grid").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.open) openLesson(button.dataset.open);
  else if (button.dataset.bookmark) toggleBookmark(button.dataset.bookmark);
  else if (Object.hasOwn(button.dataset, "exitSaved")) {
    toggleSaved(false);
    $("#query").focus({ preventScroll: true });
  }
});

const dialog = $("#lesson-dialog");
$("#lesson-save").innerHTML = icon("bookmark");
$("#lesson-save").addEventListener("click", () => toggleBookmark(activeLesson.id));
$("#close-lesson").addEventListener("click", () => dialog.close());
$("#try-flashcards").addEventListener("click", () => openLesson("photosynthesis-explained", true));
$("#show-notes").addEventListener("click", () => setLessonView(false));
$("#show-cards").addEventListener("click", () => setLessonView(true));
$("#cards-panel").addEventListener("click", (event) => {
  const button = event.target.closest("[data-deck-action]");
  if (button) handleDeckAction(button.dataset.deckAction);
});
$("#print-notes").addEventListener("click", () => window.print());
dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const frame = dialog.getBoundingClientRect();
  if (event.clientX < frame.left || event.clientX > frame.right || event.clientY < frame.top || event.clientY > frame.bottom) dialog.close();
});
dialog.addEventListener("close", () => {
  activeLesson = null;
  flashcards = [];
  revealed = false;
});
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey &&
    !dialog.open && !event.target.closest("input, textarea, select, [contenteditable]")) {
    event.preventDefault();
    $("#query").focus();
  }
});
$("#lesson-count").textContent = numberText(lessons.length);
setInterfaceLanguage();
