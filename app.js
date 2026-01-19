// app.js (ES module)
// Business rules + UI logic.
// NOTE: You previously kept storage in data.js. For the new features (timer, freeze, graph, achievements),
// this file stores a few additional keys in localStorage to keep everything working end-to-end.

import {
  setStreakState,
  getGoalMinutes,
  setGoalMinutes,
  getCheckins,
  setCheckins,
  clearAll,

  getDailyTotals,
  setDailyTotals,
  getTimerState,
  setTimerState,
  getFreezeState,
  setFreezeState,
  getEarnedAchievements,
  setEarnedAchievements,
  getPrefs,
  setPrefs
} from "./data.js";


/* ===============================
   SETTINGS STORAGE (ONBOARDING)
   =============================== */

function loadSettings() {
  const data = localStorage.getItem("rankday_settings");
  return data ? JSON.parse(data) : null;
}

function saveSettings(settings) {
  localStorage.setItem("rankday_settings", JSON.stringify(settings));
}

/* ======================================================
   PLAN SETTINGS (study days + future edits)
   ====================================================== */

function getPlan() {
  const s = loadSettings() || {};
  const studyDays = Array.isArray(s.studyDays) ? s.studyDays : null;
  return {
    studyDays: (studyDays && studyDays.length) ? studyDays : [1, 2, 3, 4, 5]
  };
}

function savePlan(studyDays) {
  const prev = loadSettings() || {};
  saveSettings({
    ...prev,
    onboardingDone: true,
    studyDays: [...studyDays]
  });
}

/* ======================================================
   VISIBILITY CONTROL
   ====================================================== */
function showApp() {
  const appRoot = document.getElementById("appRoot");
  const onboardingRoot = document.getElementById("onboardingRoot");

  if (onboardingRoot) onboardingRoot.classList.add("hidden");
  if (appRoot) appRoot.classList.remove("hidden");
}

/* ======================================================
   ONBOARDING UI (first-time setup)
   ====================================================== */
function renderOnboarding() {
  const onboardingRoot = document.getElementById("onboardingRoot");
  const appRoot = document.getElementById("appRoot");

  if (!onboardingRoot) {
    alert("Missing #onboardingRoot in index.html");
    return;
  }
  if (!appRoot) {
    alert("Missing #appRoot in index.html");
    return;
  }

  appRoot.classList.add("hidden");
  onboardingRoot.classList.remove("hidden");

  onboardingRoot.innerHTML = `
    <div class="onboarding-card">
      <h2>Setup (1 minute)</h2>
      <p><b>Which days do you study?</b><br/>Break days won’t break your streak.</p>
      <p class="muted" style="margin-top:8px;">
      You can change your days and minutes later from the dashboard.
      </p>

      <div id="daysRow" class="days-row"></div>

      <p style="margin-top:14px;"><b>Daily goal (minutes)</b></p>
      <div class="minutes-row">
        <button id="minusBtn" class="btn-small" type="button">−</button>
        <div><span id="minsVal">20</span> minutes</div>
        <button id="plusBtn" class="btn-small" type="button">+</button>
      </div>

      <button id="startBtn" class="btn-primary" type="button">Start</button>
    </div>
  `;

  let studyDays = [1, 2, 3, 4, 5];

  let minutes = getGoalMinutes();
  document.getElementById("minsVal").textContent = String(minutes);

  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];
  const daysRow = document.getElementById("daysRow");

  function drawDays() {
    daysRow.innerHTML = "";
    dayLabels.forEach((label, dayIndex) => {
      const selected = studyDays.includes(dayIndex);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = selected ? "day-btn selected" : "day-btn";
      btn.textContent = label;

      btn.addEventListener("click", () => {
        if (selected) {
          studyDays = studyDays.filter((d) => d !== dayIndex);
        } else {
          studyDays.push(dayIndex);
          studyDays.sort();
        }
        drawDays();
      });

      daysRow.appendChild(btn);
    });
  }
  drawDays();

  function setMinutes(v) {
    minutes = Math.max(5, Math.min(300, v));
    document.getElementById("minsVal").textContent = String(minutes);
  }

  document.getElementById("minusBtn").addEventListener("click", () => setMinutes(minutes - 5));
  document.getElementById("plusBtn").addEventListener("click", () => setMinutes(minutes + 5));

  document.getElementById("startBtn").addEventListener("click", () => {
    if (studyDays.length === 0) {
      alert("Select at least 1 study day.");
      return;
    }

    savePlan(studyDays);
    setGoalMinutes(minutes);
    renderGoalMinutes();

    onboardingRoot.innerHTML = "";
    onboardingRoot.classList.add("hidden");
    appRoot.classList.remove("hidden");

    // NEW: fully initialize app (timer, wiring, render)
    bootApp();
  });
}

/* ======================================================
   Date helpers
   ====================================================== */

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toDateKey(date) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

function fromDateKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDateKey(key) {
  if (!key) return "—";
  const d = fromDateKey(key);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function addDaysKey(dateKey, deltaDays) {
  const d = fromDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d);
}

/* ======================================================
   Freeze (vacation pause) logic
   ====================================================== */

function isDateWithinPeriod(dateKey, startKey, endKey) {
  // inclusive
  return dateKey >= startKey && dateKey <= endKey;
}

function isFrozenGap(dateKey, freezeState) {
  // dateKey is a day that is missing from checkins; decide whether to ignore it
  if (!freezeState) return false;

  // Completed freeze periods
  if (Array.isArray(freezeState.periods)) {
    for (const p of freezeState.periods) {
      if (!p?.start || !p?.end) continue;
      if (isDateWithinPeriod(dateKey, p.start, p.end)) return true;
    }
  }

  // Active freeze (from currentStartKey through today)
  if (freezeState.isFrozen && freezeState.currentStartKey) {
    const todayKey = toDateKey(new Date());
    if (isDateWithinPeriod(dateKey, freezeState.currentStartKey, todayKey)) return true;
  }

  return false;
}

/* ======================================================
   Streak computation (source of truth = checkins, plus freeze)
   ====================================================== */

function computeStreak(checkins, freezeState) {
  const set = new Set(checkins);
  let streak = 0;

  const todayKey = toDateKey(new Date());

  // Start from today if checked; otherwise from yesterday.
  let cursorKey = todayKey;
  if (!set.has(cursorKey)) cursorKey = addDaysKey(cursorKey, -1);

  while (true) {
    // If checked, count it and go back 1 day
    if (set.has(cursorKey)) {
      streak += 1;
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }

    // If not checked, allow gaps that are frozen
    if (isFrozenGap(cursorKey, freezeState)) {
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }

    // Otherwise streak ends
    break;
  }

  return streak;
}

function stateFromCheckins(checkins) {
  const freeze = getFreezeState();
  const streak = computeStreak(checkins, freeze);
  const lastCheckIn = checkins.length ? checkins[checkins.length - 1] : null;
  return { streak, lastCheckIn };
}

function getDerivedState() {
  // Always use history -> derived state, not stored state
  return stateFromCheckins(getCheckins());
}

/* ======================================================
   Achievements (replaces badges) + celebration
   ====================================================== */

const ACHIEVEMENTS = [
  { id: "a3", days: 3, title: "3-Day Start", subtitle: "Consistency is beginning." },
  { id: "a7", days: 7, title: "7-Day Week", subtitle: "A full week. Keep going." },
  { id: "a14", days: 14, title: "14-Day Rhythm", subtitle: "This is becoming automatic." },
  { id: "a30", days: 30, title: "30-Day Habit", subtitle: "You built a real habit." }
];

function playSound(type) {
  try {
    const prefs = getPrefs();
    const soundEnabled = prefs?.soundEnabled ?? true;
    if (!soundEnabled) return;

    let src = "";

    if (type === "daily") {
      src = "/sounds/daily-complete.mp3";
    } else if (type === "achievement") {
      src = "/sounds/achievement.mp3";
    } else {
      return;
    }

    const audio = new Audio(src);
    audio.volume = 0.6;
    audio.play().catch(() => { });
  } catch { }
}



function showToast(message, opts = {}) {

  const durationMs = typeof opts.durationMs === "number" ? opts.durationMs : 5000;

  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);

  const t = setTimeout(() => el.remove(), durationMs);
  el.addEventListener("click", () => {
    clearTimeout(t);
    el.remove();
  });

}

function celebrateAchievement(ach) {
  playSound("achievement");

  const overlay = document.createElement("div");
  overlay.className = "celebrate-overlay";

  const backdrop = document.createElement("div");
  backdrop.className = "celebrate-backdrop";

  const card = document.createElement("div");
  card.className = "celebrate-card";

  const canvas = document.createElement("canvas");
  canvas.className = "confetti-canvas";

  const title = document.createElement("div");
  title.className = "celebrate-title";
  title.textContent = `Achievement unlocked: ${ach.title}`;

  const sub = document.createElement("div");
  sub.className = "celebrate-sub";
  sub.textContent = ach.subtitle;

  const actions = document.createElement("div");
  actions.className = "celebrate-actions";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "celebrate-btn";
  btn.textContent = "Nice";

  actions.appendChild(btn);
  card.appendChild(canvas);
  card.appendChild(title);
  card.appendChild(sub);
  card.appendChild(actions);

  overlay.appendChild(backdrop);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  function close() {
    overlay.remove();
  }
  backdrop.addEventListener("click", close);
  btn.addEventListener("click", close);

  runConfetti(canvas, 1400);
}

function showDailyCompletionModal(state) {
  const overlay = document.createElement("div");
  overlay.className = "celebrate-overlay";

  const backdrop = document.createElement("div");
  backdrop.className = "celebrate-backdrop";

  const card = document.createElement("div");
  card.className = "celebrate-card";

  const title = document.createElement("div");
  title.className = "celebrate-title";
  title.textContent = "Completed today";

  const sub = document.createElement("div");
  sub.className = "celebrate-sub";
  sub.textContent = `Streak: ${state.streak} day${state.streak === 1 ? "" : "s"}.`;

  // 7-dot week progress
  const dots = document.createElement("div");
  dots.className = "week-dots";

  const filled = Math.min(state.streak, 7);
  for (let i = 0; i < 7; i++) {
    const d = document.createElement("div");
    d.className = i < filled ? "week-dot filled" : "week-dot";
    dots.appendChild(d);
  }

  const actions = document.createElement("div");
  actions.className = "celebrate-actions";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "celebrate-btn";
  btn.textContent = "Continue";

  actions.appendChild(btn);

  card.appendChild(title);
  card.appendChild(sub);
  card.appendChild(dots);
  card.appendChild(actions);

  overlay.appendChild(backdrop);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  backdrop.addEventListener("click", close);
  btn.addEventListener("click", close);

  setTimeout(close, 5000);
}

function runConfetti(canvas, durationMs) {
  const ctx = canvas.getContext("2d");
  const start = performance.now();

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  const rect = canvas.getBoundingClientRect();
  const W = rect.width;
  const H = rect.height;

  const pieces = Array.from({ length: 90 }, () => ({
    x: Math.random() * W,
    y: -20 - Math.random() * 180,
    vx: (Math.random() - 0.5) * 2.6,
    vy: 2 + Math.random() * 3.4,
    r: 3 + Math.random() * 3,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.18
  }));

  function draw(now) {
    const t = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // simple sparkle/confetti (no custom colors requested)
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      ctx.restore();
    }

    if (t < durationMs) requestAnimationFrame(draw);
  }

  requestAnimationFrame(draw);
  window.addEventListener("resize", resize, { once: true });
}

function renderAchievements(streak) {
  // Replaces badgesListEl usage
  if (!badgesListEl) return;
  badgesListEl.innerHTML = "";

  const grid = document.createElement("div");
  grid.className = "ach-grid";

  for (const a of ACHIEVEMENTS) {
    const earned = streak >= a.days;

    const card = document.createElement("div");
    card.className = earned ? "ach-card" : "ach-card locked";

    const top = document.createElement("div");
    top.className = "ach-top";

    const title = document.createElement("div");
    title.className = "ach-title";
    title.textContent = a.title;

    const pill = document.createElement("div");
    pill.className = "ach-pill";
    pill.textContent = earned ? `✓ ${a.days} days` : `${a.days} days`;

    const sub = document.createElement("div");
    sub.className = "ach-sub";
    sub.textContent = earned ? a.subtitle : "Not yet earned.";

    top.appendChild(title);
    top.appendChild(pill);
    card.appendChild(top);
    card.appendChild(sub);
    grid.appendChild(card);
  }

  badgesListEl.appendChild(grid);
}

function checkAndCelebrateNewAchievements(streak) {
  const earned = new Set(getEarnedAchievements());
  for (const a of ACHIEVEMENTS) {
    if (streak >= a.days && !earned.has(a.id)) {
      earned.add(a.id);
      setEarnedAchievements([...earned]);
      celebrateAchievement(a);
      break; // celebrate one at a time
    }
  }
}

/* ======================================================
   Timer + daily totals + auto check-in
   ====================================================== */

function ensureTimerForToday() {
  const todayKey = toDateKey(new Date());
  const ts = getTimerState();

  if (ts.dateKey !== todayKey) {
    // day rolled over; stop timer and reset for new day
    setTimerState({
      dateKey: todayKey,
      isRunning: false,
      isPaused: false,
      startedAt: null,
      accumulatedMs: 0
    });
  }
}

function getTodayTotalMs() {
  ensureTimerForToday();
  const ts = getTimerState();

  // Live running time
  if (ts.isRunning && !ts.isPaused && ts.startedAt) {
    return Math.max(0, ts.accumulatedMs + (Date.now() - ts.startedAt));
  }

  // Not running: just what we accumulated
  return Math.max(0, ts.accumulatedMs || 0);
}

function persistTodayTotalMs(ms) {
  const todayKey = toDateKey(new Date());
  const totals = getDailyTotals();
  totals[todayKey] = ms;
  setDailyTotals(totals);
}

function formatHMS(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${m}:${pad2(s)}`;
}

function completeTodayIfGoalReached() {
  const goalMs = getGoalMinutes() * 60 * 1000;
  const todayKey = toDateKey(new Date());
  const ms = getTodayTotalMs();

  if (ms < goalMs) return;

  const checkins = getCheckins();
  if (checkins.includes(todayKey)) return;

  // Auto check-in
  checkins.push(todayKey);
  setCheckins(checkins);

  const state = stateFromCheckins(checkins);
  setStreakState(state);

  showToast(`Completed today’s streak (${getGoalMinutes()} min).`, {
    durationMs: 5000
  });
  playSound("daily");

  showDailyCompletionModal(state);

  checkAndCelebrateNewAchievements(state.streak);

  render(state, checkins, calendarViewDate);
}

/* ======================================================
   Graph (daily study time)
   ====================================================== */


function drawGraph(canvas, totals, days = 14) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const todayKey = toDateKey(new Date());
  const keys = [];
  for (let i = days - 1; i >= 0; i--) {
    keys.push(addDaysKey(todayKey, -i));
  }

  const vals = keys.map(k => (typeof totals[k] === "number" ? totals[k] : 0) / 3600000); // hours
  const max = Math.max(0.5, ...vals);

  const W = rect.width;
  const H = rect.height;

  ctx.clearRect(0, 0, W, H);

  const padX = 8;
  const padY = 10;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const barGap = 6;
  const barW = Math.max(6, (innerW - barGap * (days - 1)) / days);

  // baseline
  ctx.globalAlpha = 0.4;
  ctx.fillRect(padX, padY + innerH, innerW, 1);
  ctx.globalAlpha = 1;

  vals.forEach((v, i) => {
    const h = (v / max) * innerH;
    const x = padX + i * (barW + barGap);
    const y = padY + (innerH - h);
    ctx.fillRect(x, y, barW, h);
  });
}

/* ======================================================
   UI references (existing)
   ====================================================== */

const streakEl = document.getElementById("streak");
const statusEl = document.getElementById("status");
const tipEl = document.getElementById("tip");

const checkInBtn = document.getElementById("checkInBtn");
const undoBtn = document.getElementById("undoBtn");
const resetLink = document.getElementById("resetLink");

const goalMinusBtn = document.getElementById("goalMinusBtn");
const goalPlusBtn = document.getElementById("goalPlusBtn");
const goalMinsVal = document.getElementById("goalMinsVal");

const planDaysRow = document.getElementById("planDaysRow");
const editPlanBtn = document.getElementById("editPlanBtn");

const startDateEl = document.getElementById("startDate");
const lastDateEl = document.getElementById("lastDate");

const badgesListEl = document.getElementById("badgesList");

const calendarEl = document.getElementById("calendar");
const monthLabelEl = document.getElementById("monthLabel");
const prevMonthBtn = document.getElementById("prevMonthBtn");
const nextMonthBtn = document.getElementById("nextMonthBtn");

/* ======================================================
   Calendar rendering (unchanged)
   ====================================================== */

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function renderCalendar(viewDate, checkins) {
  if (!calendarEl || !monthLabelEl) return;

  calendarEl.innerHTML = "";

  for (const w of WEEKDAYS) {
    const head = document.createElement("div");
    head.className = "cal-head";
    head.textContent = w;
    calendarEl.appendChild(head);
  }

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstOfMonth = new Date(year, month, 1);

  const jsDay = firstOfMonth.getDay();
  const mondayIndex = (jsDay + 6) % 7;

  const gridStart = new Date(year, month, 1 - mondayIndex);

  const checkSet = new Set(checkins);
  const todayKey = toDateKey(new Date());

  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);

    const key = toDateKey(d);

    const cell = document.createElement("div");
    cell.className = "cal-day";

    if (d.getMonth() !== month) cell.classList.add("muted");
    if (checkSet.has(key)) cell.classList.add("done");
    if (key === todayKey) cell.classList.add("today");

    const num = document.createElement("div");
    num.className = "day-num";
    num.textContent = String(d.getDate());

    cell.appendChild(num);
    calendarEl.appendChild(cell);
  }

  monthLabelEl.textContent = viewDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}


/* ======================================================
   Main render (updated)
   ====================================================== */

function render(state, checkins, viewDate) {

  const today = toDateKey(new Date());
  const checkedInToday = checkins.includes(today);

  if (streakEl) streakEl.textContent = String(state.streak);

  if (statusEl) {
    statusEl.textContent = checkedInToday ? "Completed today" : "Not completed today";
  }

  // Manual button becomes optional (timer is primary)
  if (checkInBtn) checkInBtn.disabled = checkedInToday;
  if (undoBtn) undoBtn.disabled = !checkedInToday;

  const startKey = checkins.length ? checkins[0] : null;
  if (startDateEl) startDateEl.textContent = formatDateKey(startKey);
  if (lastDateEl) lastDateEl.textContent = formatDateKey(state.lastCheckIn);

  // Tip based on timer progress + goal
  const goalMin = getGoalMinutes();
  const goalMs = goalMin * 60 * 1000;
  const todayMs = getTodayTotalMs();
  const remainingMs = Math.max(0, goalMs - todayMs);

  // Keep goal number in sync everywhere (dashboard + timer badge)
  renderGoalMinutes();

  if (tipEl) {
    if (checkedInToday) {
      tipEl.textContent = "Today completed. Keep studying if you want.";
    } else if (todayMs > 0) {
      tipEl.textContent = `Keep going: ${formatHMS(remainingMs)} left to reach ${goalMin} minutes.`;
    } else if (state.streak === 0) {
      tipEl.textContent = `Start small: ${goalMin} minutes today.`;
    } else {
      tipEl.textContent = "Protect the streak. Hit your goal today.";
    }
  }

  // Achievements (replaces badges)
  renderAchievements(state.streak);

  // Calendar
  renderCalendar(viewDate, checkins);

  // Plan pills
  renderPlanDays(getPlan().studyDays);

  // Timer UI state
  const timerDisplay = document.getElementById("timerDisplay");
  const startBtn = document.getElementById("startTimerBtn");
  const pauseBtn = document.getElementById("pauseTimerBtn");
  const stopBtn = document.getElementById("stopTimerBtn");

  if (timerDisplay) timerDisplay.textContent = formatHMS(todayMs);

  const ts = getTimerState();
  if (startBtn) startBtn.disabled = ts.isRunning && !ts.isPaused;
  if (pauseBtn) pauseBtn.disabled = !ts.isRunning;
  if (pauseBtn) pauseBtn.textContent = ts.isRunning && ts.isPaused ? "Resume" : "Pause";
  if (stopBtn) stopBtn.disabled = !ts.isRunning && todayMs === 0;

  // Freeze UI
  const freezeToggle = document.getElementById("freezeToggle");
  const freezeHint = document.getElementById("freezeHint");
  const freeze = getFreezeState();

  if (freezeToggle) freezeToggle.checked = !!freeze.isFrozen;
  if (freezeHint) {
    if (freeze.isFrozen && freeze.currentStartKey) {
      freezeHint.textContent = `Paused since ${formatDateKey(freeze.currentStartKey)}.`;
    } else {
      freezeHint.textContent = "Use this only when you cannot study (vacation/illness).";
    }
  }

  // Graph
  const graph = document.getElementById("studyGraph");
  drawGraph(graph, getDailyTotals(), 14);

  // Celebration check (only when crossing milestone)
  // (Called elsewhere on completion too, but safe here.)
  checkAndCelebrateNewAchievements(state.streak);
}

/* ======================================================
   Actions (manual check-in kept as fallback)
   ====================================================== */

function checkIn() {
  const today = toDateKey(new Date());
  const checkins = getCheckins();
  if (checkins.includes(today)) return;

  checkins.push(today);
  setCheckins(checkins);

  const newState = stateFromCheckins(checkins);
  setStreakState(newState);

  showToast("Checked in for today.");
  checkAndCelebrateNewAchievements(newState.streak);

  render(newState, checkins, calendarViewDate);
}

function undoToday() {
  const today = toDateKey(new Date());
  const checkins = getCheckins();
  if (!checkins.includes(today)) return;

  const updatedCheckins = checkins.filter((d) => d !== today);
  setCheckins(updatedCheckins);

  const newState = stateFromCheckins(updatedCheckins);
  setStreakState(newState);

  showToast("Removed today’s completion.");
  render(newState, updatedCheckins, calendarViewDate);
}

function resetAll() {
  // data.js clearAll already clears streak/goal/checkins + new keys
  clearAll();

  const emptyState = { streak: 0, lastCheckIn: null };
  const goal = 20;

  setGoalMinutes(goal);
  renderGoalMinutes();

  render(emptyState, [], calendarViewDate);
}


/* ======================================================
   Month navigation (already fixed)
   ====================================================== */

let calendarViewDate = new Date();

function prevMonth() {
  calendarViewDate = new Date(
    calendarViewDate.getFullYear(),
    calendarViewDate.getMonth() - 1,
    1
  );

  const checkins = getCheckins();
  const state = stateFromCheckins(checkins);

  setStreakState(state);
  render(state, checkins, calendarViewDate);
}

function nextMonth() {
  calendarViewDate = new Date(
    calendarViewDate.getFullYear(),
    calendarViewDate.getMonth() + 1,
    1
  );

  const checkins = getCheckins();
  const state = stateFromCheckins(checkins);

  setStreakState(state);
  render(state, checkins, calendarViewDate);
}

/* ======================================================
   Dashboard: minutes helpers
   ====================================================== */

function renderGoalMinutes() {
  const value = String(getGoalMinutes());

  // Dashboard goal number
  const el = document.getElementById("goalMinsVal");
  if (el) el.textContent = value;

  // Timer header goal (inline span)
  const inline = document.getElementById("goalMinsValInline");
  if (inline) inline.textContent = value;
}

function setGoalMinutesStep(newMinutes) {
  const v = Math.max(5, Math.min(300, newMinutes));
  setGoalMinutes(v);
  renderGoalMinutes();
  render(getDerivedState(), getCheckins(), calendarViewDate);
}

/* ======================================================
   Plan day pills + edit
   ====================================================== */

function renderPlanDays(studyDays) {
  const planDaysRowEl = document.getElementById("planDaysRow");
  if (!planDaysRowEl) return;

  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];
  planDaysRowEl.innerHTML = "";

  dayLabels.forEach((label, dayIndex) => {
    const selected = studyDays.includes(dayIndex);

    const el = document.createElement("div");
    el.className = selected ? "day-btn selected" : "day-btn";
    el.textContent = label;

    planDaysRowEl.appendChild(el);
  });
}

function editPlanDays() {
  const planDaysRowEl = document.getElementById("planDaysRow");
  const editPlanBtnEl = document.getElementById("editPlanBtn");
  if (!planDaysRowEl || !editPlanBtnEl) return;

  const { studyDays: current } = getPlan();
  let tempDays = [...current];

  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];

  planDaysRowEl.innerHTML = "";
  dayLabels.forEach((label, dayIndex) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.className = tempDays.includes(dayIndex) ? "day-btn selected" : "day-btn";

    btn.addEventListener("click", () => {
      if (tempDays.includes(dayIndex)) {
        tempDays = tempDays.filter(d => d !== dayIndex);
      } else {
        tempDays.push(dayIndex);
        tempDays.sort();
      }
      btn.className = tempDays.includes(dayIndex) ? "day-btn selected" : "day-btn";
    });

    planDaysRowEl.appendChild(btn);
  });

  editPlanBtnEl.textContent = "Save days";

  const saveHandler = () => {
    if (tempDays.length === 0) {
      alert("Select at least 1 study day.");
      return;
    }

    savePlan(tempDays);

    editPlanBtnEl.textContent = "Edit days";
    editPlanBtnEl.removeEventListener("click", saveHandler);
    editPlanBtnEl.addEventListener("click", editPlanDays);

    renderPlanDays(getPlan().studyDays);
    render(getDerivedState(), getCheckins(), calendarViewDate);
  };

  editPlanBtnEl.removeEventListener("click", editPlanDays);
  editPlanBtnEl.addEventListener("click", saveHandler);
}

/* ======================================================
   Timer controls
   ====================================================== */

function startTimer() {
  ensureTimerForToday();
  const ts = getTimerState();
  if (ts.isRunning && !ts.isPaused) return;

  const now = Date.now();

  // start or resume
  const next = {
    ...ts,
    isRunning: true,
    isPaused: false,
    startedAt: now
  };

  setTimerState(next);
  showToast("Timer started.");
  render(getDerivedState(), getCheckins(), calendarViewDate);
}

function pauseOrResumeTimer() {
  ensureTimerForToday();
  const ts = getTimerState();
  if (!ts.isRunning) return;

  const now = Date.now();

  if (!ts.isPaused) {
    // pause
    const accumulated = ts.accumulatedMs + (ts.startedAt ? (now - ts.startedAt) : 0);
    const next = {
      ...ts,
      isPaused: true,
      startedAt: null,
      accumulatedMs: accumulated
    };
    setTimerState(next);
    persistTodayTotalMs(accumulated);
    showToast("Paused.");
  } else {
    // resume
    const next = {
      ...ts,
      isRunning: true,
      isPaused: false,
      startedAt: now
    };
    setTimerState(next);
    showToast("Resumed.");
  }


  render(getDerivedState(), getCheckins(), calendarViewDate);
}

function stopTimer() {
  ensureTimerForToday();
  const ts = getTimerState();
  const now = Date.now();

  let accumulated = ts.accumulatedMs;
  if (ts.isRunning && !ts.isPaused && ts.startedAt) {
    accumulated += (now - ts.startedAt);
  }

  const next = {
    ...ts,
    isRunning: false,
    isPaused: false,
    startedAt: null,
    accumulatedMs: accumulated
  };

  setTimerState(next);
  persistTodayTotalMs(accumulated);

  showToast("Timer stopped.");
  completeTodayIfGoalReached();
  render(getDerivedState(), getCheckins(), calendarViewDate);
}

let timerIntervalId = null;
function startTimerLoop() {
  if (timerIntervalId) return;

  timerIntervalId = setInterval(() => {
    ensureTimerForToday();
    const ts = getTimerState();

    // Always compute "current ms" (even when paused/stopped)
    let ms = ts.accumulatedMs || 0;
    if (ts.isRunning && !ts.isPaused && ts.startedAt) {
      ms = ms + (Date.now() - ts.startedAt);

      // Only persist while actively running
      persistTodayTotalMs(ms);

      // Auto-complete only while actively running
      completeTodayIfGoalReached();
    }

    // Update UI lightly (every tick)
    const display = document.getElementById("timerDisplay");
    if (display) display.textContent = formatHMS(ms);

    // Graph: update less often (optional performance improvement)
    // Keep every tick if you want, but 1s is enough.
    const graph = document.getElementById("studyGraph");
    if (graph) drawGraph(graph, getDailyTotals(), 14);
  }, 500);
}


/* ======================================================
   Freeze toggle control
   ====================================================== */

function toggleFreeze(isOn) {
  const todayKey = toDateKey(new Date());
  const freeze = getFreezeState();

  if (isOn) {
    if (freeze.isFrozen) return;

    setFreezeState({
      ...freeze,
      isFrozen: true,
      currentStartKey: todayKey
    });

    showToast("Streak paused.");
  } else {
    if (!freeze.isFrozen || !freeze.currentStartKey) {
      setFreezeState({ ...freeze, isFrozen: false, currentStartKey: null });
      return;
    }

    const periods = Array.isArray(freeze.periods) ? [...freeze.periods] : [];
    periods.push({ start: freeze.currentStartKey, end: todayKey });

    setFreezeState({
      isFrozen: false,
      currentStartKey: null,
      periods
    });

    showToast("Streak resumed.");
  }

  // Recompute state immediately (freeze affects computeStreak)
  const checkins = getCheckins();
  const state = stateFromCheckins(checkins);
  setStreakState(state);
  render(state, checkins, calendarViewDate);
}

/* ======================================================
   Wiring + init
   ====================================================== */

// Show saved daily minutes when the page loads (safe even before UI exists)
renderGoalMinutes();

goalMinusBtn?.addEventListener("click", () => setGoalMinutesStep(getGoalMinutes() - 5));
goalPlusBtn?.addEventListener("click", () => setGoalMinutesStep(getGoalMinutes() + 5));

editPlanBtn?.addEventListener("click", editPlanDays);

checkInBtn?.addEventListener("click", checkIn);
undoBtn?.addEventListener("click", undoToday);

resetLink?.addEventListener("click", (e) => {
  e.preventDefault();
  resetAll();
});

prevMonthBtn?.addEventListener("click", prevMonth);
nextMonthBtn?.addEventListener("click", () => {
  if (nextMonthBtn.disabled) return;
  nextMonth();
});

function wireTimerButtons() {
  const startBtn = document.getElementById("startTimerBtn");
  const pauseBtn = document.getElementById("pauseTimerBtn");
  const stopBtn = document.getElementById("stopTimerBtn");
  const freezeToggle = document.getElementById("freezeToggle");

  startBtn?.addEventListener("click", startTimer);
  pauseBtn?.addEventListener("click", pauseOrResumeTimer);
  stopBtn?.addEventListener("click", stopTimer);

  freezeToggle?.addEventListener("change", (e) => {
    toggleFreeze(!!e.target.checked);
  });
}

function wireSoundToggle() {
  const soundToggle = document.getElementById("soundToggle");
  if (!soundToggle) return;

  const prefs = getPrefs();
  const soundEnabled = prefs?.soundEnabled ?? true;

  soundToggle.checked = !!soundEnabled;

  soundToggle.addEventListener("change", (e) => {
    setPrefs({ ...prefs, soundEnabled: !!e.target.checked });
  });
}

/* ======================================================
   BOOT APP (shared startup logic)
   ====================================================== */
function bootApp() {
  showApp();

  // Align timer state with today's date BEFORE any loop/UI reads it
  ensureTimerForToday();

  // Wire UI events (timer + sound)
  wireTimerButtons();
  wireSoundToggle();

  // Start live updates
  startTimerLoop();

  // Restore existing app state
  const checkins = getCheckins();
  const state = stateFromCheckins(checkins);
  setStreakState(state);

  // Ensure freeze checkbox reflects storage
  const freeze = getFreezeState();
  const freezeToggle = document.getElementById("freezeToggle");
  if (freezeToggle) freezeToggle.checked = !!freeze.isFrozen;

  render(state, checkins, calendarViewDate);
}


/* ======================================================
   APP ENTRY POINT
   ====================================================== */
(function init() {
  const settings = loadSettings();

  if (!settings) {
    renderOnboarding();
    return;
  }

  bootApp();
})();

