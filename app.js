"use strict";

const HISTORY_KEY = "irregular-verbs-history";
const HISTORY_MAX = 20;
const CORRECT_DELAY_MS = 800;

const $ = (id) => document.getElementById(id);

const screens = {
  start: $("screen-start"),
  quiz: $("screen-quiz"),
  results: $("screen-results"),
};

// Current session state
let session = null;
let advanceTimer = null;

function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
}

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalize(text) {
  return text.trim().toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
}

// Accepts any single valid form, or several valid forms separated by
// "/", "," or "or" (e.g. "was/were").
function isCorrect(input, verb) {
  const valid = verb.past.map(normalize);
  const parts = normalize(input).split(/\s*(?:\/|,|\bor\b)\s*/).filter(Boolean);
  return parts.length > 0 && parts.every((p) => valid.includes(p));
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/* ---------- History (localStorage) ---------- */

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(entry) {
  const history = [entry, ...loadHistory()].slice(0, HISTORY_MAX);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Storage unavailable (private mode, file:// restrictions...): ignore.
  }
}

function renderHistory() {
  const history = loadHistory();
  $("history").hidden = history.length === 0;
  const fmt = new Intl.DateTimeFormat("ca", { dateStyle: "short", timeStyle: "short" });
  $("history-list").innerHTML = history
    .map((h) => {
      const pct = Math.round((h.correct / h.total) * 100);
      const tag = h.review ? '<span class="tag">repàs</span>' : "";
      return `<li>
        <span class="when">${fmt.format(new Date(h.date))}${tag}</span>
        <span><span class="ok">${h.correct}</span>/${h.total} · ${pct}%</span>
      </li>`;
    })
    .join("");
}

/* ---------- Session flow ---------- */

function startSession(verbs, { review = false } = {}) {
  session = { verbs: shuffle(verbs), index: 0, answers: [], review };
  showScreen("quiz");
  showQuestion();
}

function showQuestion() {
  const { verbs, index, answers } = session;
  const verb = verbs[index];
  const ok = answers.filter((a) => a.correct).length;

  $("progress").textContent = `${index + 1} / ${verbs.length}`;
  $("count-ok").textContent = ok;
  $("count-ko").textContent = answers.length - ok;
  $("bar-fill").style.width = `${(index / verbs.length) * 100}%`;

  $("base").textContent = verb.base;
  $("translation").textContent = verb.ca;

  $("feedback").hidden = true;
  $("btn-next").hidden = true;
  $("btn-check").disabled = false;
  const input = $("answer");
  input.disabled = false;
  input.value = "";
  input.focus();
}

function checkAnswer(event) {
  event.preventDefault();
  const input = $("answer");
  if (input.disabled || !input.value.trim()) return;

  const verb = session.verbs[session.index];
  const correct = isCorrect(input.value, verb);
  session.answers.push({ verb, given: input.value.trim(), correct });

  input.disabled = true;
  $("btn-check").disabled = true;

  const feedback = $("feedback");
  feedback.hidden = false;
  const forms = verb.past.map((p) => `<strong>${escapeHtml(p)}</strong>`).join(" / ");

  if (correct) {
    feedback.className = "feedback correct";
    feedback.innerHTML = `✔ Correcte! ${forms}`;
    $("count-ok").textContent = Number($("count-ok").textContent) + 1;
    advanceTimer = setTimeout(nextQuestion, CORRECT_DELAY_MS);
  } else {
    feedback.className = "feedback wrong";
    feedback.innerHTML = `✘ Incorrecte. La resposta és: ${forms}`;
    $("count-ko").textContent = Number($("count-ko").textContent) + 1;
    const next = $("btn-next");
    next.hidden = false;
    next.focus();
  }
}

function nextQuestion() {
  clearTimeout(advanceTimer);
  if (!session) return;
  session.index++;
  if (session.index < session.verbs.length) {
    showQuestion();
  } else {
    finishSession();
  }
}

function finishSession() {
  const { answers, review } = session;
  const ok = answers.filter((a) => a.correct).length;
  const total = answers.length;
  const pct = Math.round((ok / total) * 100);

  saveHistory({ date: Date.now(), total, correct: ok, review });

  $("score").innerHTML = `${ok} / ${total}<small>${pct}% d'encerts</small>`;
  $("results-list").innerHTML = answers
    .map(({ verb, given, correct }) => {
      const forms = verb.past.map(escapeHtml).join(" / ");
      const answer = correct
        ? forms
        : `<span class="given">${escapeHtml(given)}</span>${forms}`;
      return `<li class="${correct ? "correct" : "wrong"}">
        <span class="verb">${escapeHtml(verb.base)}</span>
        <span class="answer">${answer}</span>
      </li>`;
    })
    .join("");

  const failed = answers.filter((a) => !a.correct).map((a) => a.verb);
  const reviewBtn = $("btn-review");
  reviewBtn.hidden = failed.length === 0;
  reviewBtn.textContent = `Repassar els fallats (${failed.length})`;
  reviewBtn.onclick = () => startSession(failed, { review: true });

  session = null;
  showScreen("results");
}

function goHome() {
  clearTimeout(advanceTimer);
  session = null;
  renderHistory();
  showScreen("start");
}

/* ---------- Wiring ---------- */

$("sizes").addEventListener("click", (event) => {
  const size = event.target.dataset.size;
  if (!size) return;
  const verbs = shuffle(VERBS);
  startSession(size === "all" ? verbs : verbs.slice(0, Number(size)));
});

$("answer-form").addEventListener("submit", checkAnswer);
$("btn-next").addEventListener("click", nextQuestion);
$("btn-restart").addEventListener("click", goHome);

$("btn-quit").addEventListener("click", () => {
  if (confirm("Vols abandonar la sessió? No es guardarà el resultat.")) goHome();
});

$("btn-clear-history").addEventListener("click", () => {
  if (!confirm("Vols esborrar l'historial de sessions?")) return;
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {}
  renderHistory();
});

goHome();
