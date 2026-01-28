// app.js (ES module)
// Rankday — UI + business rules.
//
// Architecture notes:
// - data.js remains the ONLY file that directly touches localStorage.
// - app.js focuses on rendering + interactions + derived state.
// - UI layout expectations (from your updated index.html):
//   - Topbar has #streak and #status (moved next to Reset).
//   - Graph canvas #studyGraph is now under the Calendar (right panel).
//   - Achievements render into #badgesList as a card grid.
//   - Manual check-in exists in DOM but is hidden by CSS (fallback only).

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
  getSettings,
  setSettings,
  getPrefs,
  setPrefs,
  getDisciplineScore,
  setDisciplineScore,
  ensureDisciplineScore
} from "./data.js";

// ======================================================
// UI-only: Screen navigation (Home/Progress/Achievements/Settings)
// ======================================================
const SCREENS = ["home", "progress", "achievements", "settings"];

function showScreen(name) {
  SCREENS.forEach((s) => {
    const el = document.getElementById(`screen-${s}`);
    if (!el) return;
    el.classList.toggle("screen--active", s === name);
  });

  document.querySelectorAll(".navBtn").forEach((btn) => {
    btn.classList.toggle("navBtn--active", btn.dataset.screen === name);
  });
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest(".navBtn");
  if (!btn) return;
  showScreen(btn.dataset.screen);
});


/* ======================================================
   PLAN SETTINGS (study days)
   ====================================================== */

function getPlan() {
  const s = getSettings();
  const studyDays = Array.isArray(s.studyDays) ? s.studyDays : null;
  return {
    studyDays: (studyDays && studyDays.length) ? studyDays : [1, 2, 3, 4, 5]
  };
}

function savePlan(studyDays) {
  setSettings({ onboardingDone: true, studyDays: [...studyDays] });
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
   ONBOARDING UI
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

      <p style="margin-top:14px;"><b>Session settings</b></p>
      <div class="settings-grid">
        <label class="settings-field">
          Max session minutes
          <input id="onbMaxSessionMinutes" type="number" min="5" max="720" step="5" />
        </label>
        <label class="settings-field">
          Midnight rule
          <select id="onbMidnightRule">
            <option value="stop">Stop at midnight</option>
            <option value="split">Split across days</option>
          </select>
        </label>
        <label class="settings-field">
          Resume behavior
          <select id="onbResumeBehavior">
            <option value="cap">Cap long session</option>
            <option value="ask">Ask to resume</option>
            <option value="continue">Continue running</option>
          </select>
        </label>
      </div>

      <button id="startBtn" class="btn-primary" type="button">Start</button>
    </div>
  `;

  let studyDays = [1, 2, 3, 4, 5];

  let minutes = getGoalMinutes();
  const minsVal = document.getElementById("minsVal");
  if (minsVal) minsVal.textContent = String(minutes);

  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];
  const daysRow = document.getElementById("daysRow");

  const baseSettings = getSettings();
  fillSettingsInputs("onb", baseSettings);

  function drawDays() {
    if (!daysRow) return;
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

  function setMinutesLocal(v) {
    minutes = Math.max(5, Math.min(300, v));
    const el = document.getElementById("minsVal");
    if (el) el.textContent = String(minutes);
  }

  document.getElementById("minusBtn")?.addEventListener("click", () => setMinutesLocal(minutes - 5));
  document.getElementById("plusBtn")?.addEventListener("click", () => setMinutesLocal(minutes + 5));

  document.getElementById("startBtn")?.addEventListener("click", () => {
    if (studyDays.length === 0) {
      alert("Select at least 1 study day.");
      return;
    }

    const nextSettings = {
      onboardingDone: true,
      studyDays: [...studyDays],
      ...readSettingsInputs("onb", baseSettings)
    };
    setSettings(nextSettings);

    setGoalMinutes(minutes);
    renderGoalMinutes();

    onboardingRoot.innerHTML = "";
    onboardingRoot.classList.add("hidden");
    appRoot.classList.remove("hidden");

    bootApp();
  });
}

/**
 * Populate settings inputs (onboarding or settings page)
 * with persisted user-facing values.
 *
 * NOTE:
 * - Manual adjust policy is intentionally excluded.
 * - It is an internal-only setting and not shown to users.
 */
function fillSettingsInputs(prefix, settings) {
  const maxEl = document.getElementById(`${prefix}MaxSessionMinutes`);
  const midnightEl = document.getElementById(`${prefix}MidnightRule`);
  const resumeEl = document.getElementById(`${prefix}ResumeBehavior`);

  if (maxEl) maxEl.value = String(settings.maxSessionMinutes);
  if (midnightEl) midnightEl.value = settings.midnightRule;
  if (resumeEl) resumeEl.value = settings.resumeBehavior;
}


/**
 * Read user-facing settings inputs and return
 * a partial settings object.
 *
 * NOTE:
 * - Manual adjust policy is not read here.
 * - Internal defaults are preserved in data.js.
 */
function readSettingsInputs(prefix, fallback) {
  const maxEl = document.getElementById(`${prefix}MaxSessionMinutes`);
  const midnightEl = document.getElementById(`${prefix}MidnightRule`);
  const resumeEl = document.getElementById(`${prefix}ResumeBehavior`);

  return {
    maxSessionMinutes: maxEl ? Number(maxEl.value) : fallback.maxSessionMinutes,
    midnightRule: midnightEl ? midnightEl.value : fallback.midnightRule,
    resumeBehavior: resumeEl ? resumeEl.value : fallback.resumeBehavior
  };
}


/* ======================================================
   DATE HELPERS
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
   FREEZE (VACATION PAUSE)
   ====================================================== */

function isDateWithinPeriod(dateKey, startKey, endKey) {
  return dateKey >= startKey && dateKey <= endKey; // inclusive
}

function isFrozenGap(dateKey, freezeState) {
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
   STREAK COMPUTATION (SOURCE OF TRUTH: CHECKINS)
   ====================================================== */

/**
 * Computes streak using REQUIRED study days only.
 *
 * Rules:
 * - Streak counts completed REQUIRED days (studyDays).
 * - Non-study days never break streak (they are skipped).
 * - Freeze days never break streak (they are skipped).
 * - If today is a required day and not completed, we look back to the previous required day.
 */

function computeStreak(checkins, freezeState) {
  const set = new Set(checkins);

  // Stored as day indexes: 0=Sun ... 6=Sat
  const { studyDays } = getPlan();
  const requiredDays = new Set(Array.isArray(studyDays) ? studyDays : [1, 2, 3, 4, 5]);

  // Safety: if somehow empty, treat as Mon–Fri
  if (requiredDays.size === 0) {
    [1, 2, 3, 4, 5].forEach(d => requiredDays.add(d));
  }

  const isRequiredDay = (dateKey) => requiredDays.has(fromDateKey(dateKey).getDay());

  // 1) Choose the day we start evaluating from:
  //    - If today is not a required day → start from yesterday
  //    - If today is required but not completed yet → start from yesterday
  //    - If today is required and completed → start from today
  const todayKey = toDateKey(new Date());
  let cursorKey = todayKey;

  if (!isRequiredDay(todayKey) || !set.has(todayKey)) {
    cursorKey = addDaysKey(todayKey, -1);
  }

  // 2) Move cursor to the nearest required day (skipping freezes + non-required days)
  //    Guard against infinite loops.
  for (let guard = 0; guard < 4000; guard++) {
    if (isFrozenGap(cursorKey, freezeState)) {
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }
    if (!isRequiredDay(cursorKey)) {
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }
    break;
  }

  // 3) Count backwards across required days only
  let streak = 0;

  for (let guard = 0; guard < 4000; guard++) {
    if (isFrozenGap(cursorKey, freezeState)) {
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }

    if (!isRequiredDay(cursorKey)) {
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }

    // Required day: must be completed to continue streak
    if (set.has(cursorKey)) {
      streak += 1;
      cursorKey = addDaysKey(cursorKey, -1);
      continue;
    }

    // Missed required day (in the past) ends streak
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
  return stateFromCheckins(getCheckins());
}

/* ======================================================
   ACHIEVEMENTS
   ====================================================== */

const ACHIEVEMENTS = [
  { id: "a3", days: 3, title: "3-Day Start", subtitle: "Consistency is beginning." },
  { id: "a7", days: 7, title: "7-Day Week", subtitle: "A full week. Keep going." },
  { id: "a14", days: 14, title: "14-Day Rhythm", subtitle: "This is becoming automatic." },
  { id: "a30", days: 30, title: "30-Day Habit", subtitle: "You built a real habit." }
];

/**
 * Returns SVG markup for an achievement badge.
 *
 * Visual rules:
 * - Color varies by milestone
 * - Earned badges are saturated
 * - Locked badges are muted
 */

function badgeSvg(days, earned) {
  // Color by milestone
  let accent;
  switch (days) {
    case 3:
      accent = "#C9A24D"; // gold
      break;
    case 7:
      accent = "#3B82F6"; // blue
      break;
    case 14:
      accent = "#8B5CF6"; // purple
      break;
    case 30:
      accent = "#16A34A"; // green
      break;
    default:
      accent = "#9CA3AF"; // fallback gray
  }

  const stroke = earned ? accent : "rgba(43,43,43,0.25)";
  const fill = earned ? `${accent}22` : "rgba(43,43,43,0.04)";
  const text = earned ? "#0B1F3B" : "rgba(43,43,43,0.55)";

  return `
  <svg viewBox="0 0 96 96" width="72" height="72" aria-hidden="true">
    <!-- Shield -->
    <path d="M48 6 78 20v29c0 21-14 33-30 41C32 82 18 70 18 49V20L48 6Z"
      fill="${fill}"
      stroke="${stroke}"
      stroke-width="4" />

    <!-- Check mark (raised) -->
    <path d="M34 42l8 8 20-22"
      fill="none"
      stroke="${stroke}"
      stroke-width="5"
      stroke-linecap="round"
      stroke-linejoin="round"/>

    <!-- Days label -->
    <text x="48" y="64"
      text-anchor="middle"
      font-size="13"
      font-weight="800"
      fill="${text}">
      ${days} days
    </text>
  </svg>`;
}



/**
 * Plays branded audio, respecting user preference.
 * Uses ./sounds/... which matches your folder structure.
 */
function playSound(type) {
  try {
    const prefs = getPrefs();
    const soundEnabled = prefs?.soundEnabled ?? true;
    if (!soundEnabled) return;

    let src = "";
    if (type === "daily") src = "./sounds/daily-complete.mp3";
    if (type === "achievement") src = "./sounds/achievement.mp3";
    if (!src) return;

    const audio = new Audio(src);
    audio.volume = 0.6;
    audio.play().catch(() => { /* ignore autoplay blocks */ });
  } catch {
    // Never block the app due to audio issues.
  }
}

/**
 * Lightweight toast. Click to dismiss.
 */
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

/* ======================================================
   TIMER + TOTALS + AUTO CHECK-IN
   ====================================================== */

function getNextMidnightMs(epochMs) {
  const d = new Date(epochMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

function allocateMsAcrossDays(startMs, durationMs) {
  const allocations = new Map(); // dateKey -> ms
  let cursor = startMs;
  let remaining = Math.max(0, durationMs);

  for (let guard = 0; guard < 4000 && remaining > 0; guard++) {
    const key = toDateKey(new Date(cursor));
    const nextMidnight = getNextMidnightMs(cursor);
    const chunk = Math.min(remaining, Math.max(0, nextMidnight - cursor));

    allocations.set(key, (allocations.get(key) || 0) + chunk);

    cursor += chunk;
    remaining -= chunk;
  }

  return allocations;
}

function applyResumeOnOpen() {
  const ts = getTimerState();
  if (!ts.isRunning || ts.isPaused || !ts.startedAt) return;

  const settings = getSettings();
  const now = Date.now();

  const lastSeenAt = Number.isFinite(ts.lastSeenAt) ? ts.lastSeenAt : ts.startedAt;
  const creditStartMs = Math.max(ts.startedAt, lastSeenAt);
  if (now <= creditStartMs) {
    setTimerState({ ...ts, lastSeenAt: now });
    return;
  }

  // Cap enforcement on resume/open to prevent overcounting when a session was left running.

  const capMs = Math.max(0, Number(settings.maxSessionMinutes || 0) * 60 * 1000);

  const sessionMsBefore = Math.max(0, ts.accumulatedMs || 0);
  let creditableMs = now - creditStartMs; // only since lastSeenAt

  let capReached = false;
  if (capMs > 0) {
    const remainingCapMs = Math.max(0, capMs - sessionMsBefore);
    if (creditableMs > remainingCapMs) {
      creditableMs = remainingCapMs;
      capReached = true;
    }
  }

  const midnightAfterStart = getNextMidnightMs(creditStartMs);
  let midnightStopped = false;
  if (settings.midnightRule === "stop") {
    const creditEndMs = Math.min(now, midnightAfterStart);
    const untilMidnightMs = Math.max(0, creditEndMs - creditStartMs);
    if (untilMidnightMs < creditableMs) {
      creditableMs = untilMidnightMs;
    }
    midnightStopped = (creditStartMs + creditableMs) >= midnightAfterStart;
  }

  const allocations = allocateMsAcrossDays(creditStartMs, creditableMs);
  const totals = getDailyTotals();
  allocations.forEach((ms, key) => {
    totals[key] = Math.max(0, (totals[key] || 0) + ms);
  });
  setDailyTotals(totals);

  const todayKey = toDateKey(new Date());
  const todayTotalMs = Math.max(0, totals[todayKey] || 0);

  let shouldStop = false;
  if (midnightStopped && settings.midnightRule === "stop") shouldStop = true;
  if (capReached && settings.resumeBehavior !== "continue") shouldStop = true;

  const nextTimerState = {
    dateKey: todayKey,
    isRunning: !shouldStop,
    isPaused: false,
    startedAt: shouldStop ? null : now,
    accumulatedMs: todayTotalMs,
    lastSeenAt: now
  };

  if (capReached && settings.resumeBehavior === "ask") {
    nextTimerState.resumePrompt = {
      type: "cap-reached",
      capMs,
      at: now
    };
  }

  setTimerState(nextTimerState);

  const parts = [];
  if (allocations.size > 1 && settings.midnightRule === "split") {
    parts.push("Session split across days.");
  }
  if (midnightStopped && settings.midnightRule === "stop") {
    parts.push("Stopped at midnight.");
  }
  if (capReached) {
    if (settings.resumeBehavior === "cap") {
      parts.push(`Capped at ${settings.maxSessionMinutes} minutes and stopped.`);
    } else if (settings.resumeBehavior === "ask") {
      parts.push(`Capped at ${settings.maxSessionMinutes} minutes. Timer stopped; decision UI later.`);
    } else {
      parts.push(`Capped at ${settings.maxSessionMinutes} minutes.`);
    }
  }
  if (parts.length === 0) parts.push("Recovered running timer.");
  showToast(parts.join(" "));
}

/**
 * Ensures timer state is aligned with the current day.
 * If day rolled over, resets to a clean state for today.
 */
function ensureTimerForToday() {
  const todayKey = toDateKey(new Date());
  const ts = getTimerState();

  if (ts.dateKey !== todayKey) {
    setTimerState({
      dateKey: todayKey,
      isRunning: false,
      isPaused: false,
      startedAt: null,
      accumulatedMs: 0,
      lastSeenAt: Date.now() // safe extra field
    });
  }
}

function getTodayTotalMs() {
  ensureTimerForToday();
  const ts = getTimerState();

  if (ts.isRunning && !ts.isPaused && ts.startedAt) {
    return Math.max(0, (ts.accumulatedMs || 0) + (Date.now() - ts.startedAt));
  }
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

  checkins.push(todayKey);
  setCheckins(checkins);

  const state = stateFromCheckins(checkins);
  setStreakState(state);

  showToast(`Completed today’s streak (${getGoalMinutes()} min).`, { durationMs: 5000 });
  playSound("daily");

  // Celebrate achievements when crossing a milestone
  checkAndCelebrateNewAchievements(state.streak);

  render(state, checkins, calendarViewDate);
}

/**
 * If the timer was running and the user closed the app, we show a recovery prompt.
 * This avoids accidental multi-hour sessions.
 */
function maybeShowTimerRecovery() {
  ensureTimerForToday();
  const ts = getTimerState();

  // Only recover if running and we have a real start time
  if (!ts.isRunning || ts.isPaused || !ts.startedAt) return;

  const now = Date.now();
  const elapsed = now - ts.startedAt;

  // Heuristic threshold (can be tuned). 2+ hours usually means "forgot to stop".
  const THRESHOLD_MS = 2 * 60 * 60 * 1000;
  if (elapsed < THRESHOLD_MS) return;

  showTimerRecoveryModal(elapsed);
}

function showTimerRecoveryModal(elapsedMs) {
  const overlay = document.createElement("div");
  overlay.className = "celebrate-overlay";

  const backdrop = document.createElement("div");
  backdrop.className = "celebrate-backdrop";

  const card = document.createElement("div");
  card.className = "celebrate-card";

  const title = document.createElement("div");
  title.className = "celebrate-title";
  title.textContent = "Timer still running?";

  const sub = document.createElement("div");
  sub.className = "celebrate-sub";
  sub.textContent =
    `We detected the timer has been running for about ${formatHMS(elapsedMs)}. ` +
    `If you forgot to stop it, you can discard that time or stop and keep it.`;

  const actions = document.createElement("div");
  actions.className = "celebrate-actions";
  actions.style.gap = "10px";

  const keepBtn = document.createElement("button");
  keepBtn.type = "button";
  keepBtn.className = "celebrate-btn";
  keepBtn.textContent = "Keep counting";

  const stopKeepBtn = document.createElement("button");
  stopKeepBtn.type = "button";
  stopKeepBtn.className = "celebrate-btn";
  stopKeepBtn.textContent = "Stop & keep time";

  const discardBtn = document.createElement("button");
  discardBtn.type = "button";
  discardBtn.className = "celebrate-btn";
  discardBtn.textContent = "Discard session";

  actions.appendChild(keepBtn);
  actions.appendChild(stopKeepBtn);
  actions.appendChild(discardBtn);

  card.appendChild(title);
  card.appendChild(sub);
  card.appendChild(actions);

  overlay.appendChild(backdrop);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const close = () => overlay.remove();

  backdrop.addEventListener("click", close);

  keepBtn.addEventListener("click", () => {
    // Keep running: do nothing besides close.
    close();
  });

  stopKeepBtn.addEventListener("click", () => {
    // Stop timer and keep accumulated time
    stopTimer();
    close();
  });

  discardBtn.addEventListener("click", () => {
    // Reset today's timer and totals
    resetToday();
    close();
  });
}

/* ======================================================
   GRAPH (LAST 14 DAYS)
   - 14 bars always
   - day number under every bar (no month/year)
   - minutes above bars
   - bar color comes from CSS var --graphBar
   ====================================================== */

function drawGraph(canvas, totals, days = 14) {
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Resolve brand colors from CSS variables
  const rootStyle = getComputedStyle(document.documentElement);
  const barColor = (rootStyle.getPropertyValue("--graphBar") || "#7DB8FF").trim();
  const textColor = (rootStyle.getPropertyValue("--graphText") || "rgba(11,31,59,0.88)").trim();
  const axisColor = (rootStyle.getPropertyValue("--graphAxis") || "rgba(11,31,59,0.18)").trim();

  // Proper DPR sizing (prevents blurry canvas)
  const rect = canvas.getBoundingClientRect();
  // If the canvas is not visible yet (width/height 0), skip this draw.
  // It will render on the next tick / resize.
  if (!rect.width || !rect.height) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const W = rect.width;
  const H = rect.height;

  ctx.clearRect(0, 0, W, H);

  // Build keys: oldest -> newest (bars start from left)
  const todayKey = toDateKey(new Date());
  const keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(addDaysKey(todayKey, -i));

  // Convert totals -> minutes (labels) and hours (scaling)
  const minsArr = keys.map((k) => {
    const ms = (typeof totals[k] === "number" ? totals[k] : 0);
    return Math.max(0, Math.round(ms / 60000));
  });
  const hoursArr = minsArr.map((m) => m / 60);

  const max = Math.max(0.5, ...hoursArr);

  // Layout paddings
  const padL = 8;
  const padR = 8;
  const padTop = 18; // room for minutes labels
  const padBot = 18; // room for day numbers

  const innerW = W - padL - padR;
  const innerH = H - padTop - padBot;

  // Baseline
  ctx.fillStyle = axisColor;
  ctx.fillRect(padL, padTop + innerH, innerW, 1);

  // Bar sizing: slimmer bars to fit 14 day labels
  const gap = 5;
  const barW = Math.max(6, Math.floor((innerW - gap * (days - 1)) / days));

  // Text defaults
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  for (let i = 0; i < days; i++) {
    const hourVal = hoursArr[i];
    const minsVal = minsArr[i];

    const h = (hourVal / max) * innerH;
    const x = padL + i * (barW + gap);
    const y = padTop + (innerH - h);

    // Bar
    ctx.fillStyle = barColor;
    ctx.fillRect(x, y, barW, h);

    // Minutes label above bar (only if > 0)
    if (minsVal > 0) {
      ctx.fillStyle = textColor;
      ctx.font = "700 12px system-ui, -apple-system, Segoe UI, Roboto, Arial";
      ctx.fillText(`${minsVal}m`, x + barW / 2, Math.max(12, y - 6));
    }

    // Day number label at bottom
    const d = fromDateKey(keys[i]);
    ctx.fillStyle = textColor;
    ctx.font = "600 11px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText(String(d.getDate()), x + barW / 2, padTop + innerH + 14);
  }
}

/* ======================================================
   UI REFERENCES
   ====================================================== */

const streakEl = document.getElementById("streak");
const statusEl = document.getElementById("status");
const tipEl = document.getElementById("tip");

const disciplineEl = document.getElementById("disciplineScore");

/**
 * Renders the Discipline Score in the topbar.
 * - Reads the value from storage via data.js
 * - Pure UI function: no state mutation
 * - Safe to call on every render
 */
function renderDisciplineScore() {
  if (!disciplineEl) return;
  disciplineEl.textContent = String(getDisciplineScore());
}


// Manual check-in elements remain in DOM (hidden by CSS)
const checkInBtn = document.getElementById("checkInBtn");
const undoBtn = document.getElementById("undoBtn");

const resetLink = document.getElementById("resetLink");

const goalMinusBtn = document.getElementById("goalMinusBtn");
const goalPlusBtn = document.getElementById("goalPlusBtn");

const editPlanBtn = document.getElementById("editPlanBtn");

const startDateEl = document.getElementById("startDate");
const lastDateEl = document.getElementById("lastDate");

const calendarEl = document.getElementById("calendar");
const monthLabelEl = document.getElementById("monthLabel");
const prevMonthBtn = document.getElementById("prevMonthBtn");
const nextMonthBtn = document.getElementById("nextMonthBtn");


/* ======================================================
   CALENDAR RENDERING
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
   MAIN RENDER
   ====================================================== */

function render(state, checkins, viewDate) {
  const today = toDateKey(new Date());
  const checkedInToday = checkins.includes(today);

  // Topbar
  if (streakEl) streakEl.textContent = String(state.streak);
  if (statusEl) statusEl.textContent = checkedInToday ? "Completed today" : "Not completed today";

  renderDisciplineScore();


  // Fallback buttons (even though hidden)
  if (checkInBtn) checkInBtn.disabled = checkedInToday;
  if (undoBtn) undoBtn.disabled = !checkedInToday;

  const startKey = checkins.length ? checkins[0] : null;
  if (startDateEl) startDateEl.textContent = formatDateKey(startKey);
  if (lastDateEl) lastDateEl.textContent = formatDateKey(state.lastCheckIn);

  // Tip
  const goalMin = getGoalMinutes();
  const goalMs = goalMin * 60 * 1000;
  const todayMs = getTodayTotalMs();
  const remainingMs = Math.max(0, goalMs - todayMs);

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

  // Achievements (card grid)
  renderAchievements(state.streak);

  // Calendar
  renderCalendar(viewDate, checkins);

  // Plan pills
  renderPlanDays(getPlan().studyDays);

  // Timer UI
  const timerDisplay = document.getElementById("timerDisplay");
  const startBtn = document.getElementById("startTimerBtn");
  const pauseBtn = document.getElementById("pauseTimerBtn");
  const stopBtn = document.getElementById("stopTimerBtn");
  const resetTodayBtn = document.getElementById("resetTodayBtn");

  if (timerDisplay) timerDisplay.textContent = formatHMS(todayMs);

  const ts = getTimerState();
  if (startBtn) startBtn.disabled = ts.isRunning && !ts.isPaused;
  if (pauseBtn) pauseBtn.disabled = !ts.isRunning;
  if (pauseBtn) pauseBtn.textContent = ts.isRunning && ts.isPaused ? "Resume" : "Pause";
  if (stopBtn) stopBtn.disabled = !ts.isRunning && todayMs === 0;
  if (resetTodayBtn) resetTodayBtn.disabled = (!ts.isRunning && todayMs === 0);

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

  // Graph (under Calendar)
  const graph = document.getElementById("studyGraph");
  drawGraph(graph, getDailyTotals(), 14);

  // Only triggers a modal when a new milestone is reached
  checkAndCelebrateNewAchievements(state.streak);
}

/* ======================================================
   ACHIEVEMENTS RENDER + CELEBRATION
   ====================================================== */

/**
 * Renders achievement badges into #badgesList.
 *
 * Visual intent:
 * - Badge icon is the primary element
 * - Title and status are secondary
 * - Locked badges are visually muted
 *
 * Input:
 * - streak: current computed streak length
 */
function renderAchievements(streak) {
  const badgesListEl = document.getElementById("badgesList");
  if (!badgesListEl) return;

  badgesListEl.innerHTML = "";

  const grid = document.createElement("div");
  grid.className = "ach-grid";

  for (const a of ACHIEVEMENTS) {
    const earned = streak >= a.days;

    const card = document.createElement("div");
    card.className = earned ? "ach-card" : "ach-card locked";

    // Badge icon (inline SVG)
    const icon = document.createElement("div");
    icon.className = "ach-icon";
    icon.innerHTML = badgeSvg(a.days, earned);

    // Title
    const title = document.createElement("div");
    title.className = "ach-title";
    title.textContent = a.title;

    // Status chip
    const status = document.createElement("div");
    status.className = earned ? "ach-status earned" : "ach-status";
    status.textContent = earned ? "Unlocked" : "Locked";

    // Subtitle
    const sub = document.createElement("div");
    sub.className = "ach-sub";
    sub.textContent = earned ? a.subtitle : "Complete more days to unlock.";

    card.appendChild(icon);
    card.appendChild(title);
    card.appendChild(status);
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
      playSound("achievement");
      showToast(`Achievement unlocked: ${a.title}`, { durationMs: 5000 });
      break; // one at a time
    }
  }
}

/* ======================================================
   PLAN DAY PILLS + EDIT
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
   GOAL MINUTES HELPERS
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
   TIMER CONTROLS
   ====================================================== */

function startTimer() {
  ensureTimerForToday();
  const ts = getTimerState();
  if (ts.isRunning && !ts.isPaused) return;

  const now = Date.now();
  const next = {
    ...ts,
    isRunning: true,
    isPaused: false,
    startedAt: now,
    lastSeenAt: now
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
    // Pause: add elapsed to accumulated
    const accumulated = (ts.accumulatedMs || 0) + (ts.startedAt ? (now - ts.startedAt) : 0);
    const next = {
      ...ts,
      isPaused: true,
      startedAt: null,
      accumulatedMs: accumulated,
      lastSeenAt: now
    };
    setTimerState(next);
    persistTodayTotalMs(accumulated);
    showToast("Paused.");
  } else {
    // Resume
    const next = {
      ...ts,
      isRunning: true,
      isPaused: false,
      startedAt: now,
      lastSeenAt: now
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

  let accumulated = ts.accumulatedMs || 0;
  if (ts.isRunning && !ts.isPaused && ts.startedAt) {
    accumulated += (now - ts.startedAt);
  }

  const next = {
    ...ts,
    isRunning: false,
    isPaused: false,
    startedAt: null,
    accumulatedMs: accumulated,
    lastSeenAt: now
  };

  setTimerState(next);
  persistTodayTotalMs(accumulated);

  showToast("Timer stopped.");
  completeTodayIfGoalReached();
  render(getDerivedState(), getCheckins(), calendarViewDate);
}

/**
 * Reset today's progress completely:
 * - Resets today's timer state
 * - Zeros today's daily total (graph)
 * - Removes today's check-in so the calendar cell is NOT marked green
 * - Forces UI to re-render based on updated storage
 *
 * NOTE: This WILL affect streak because streak is derived from check-ins.
 */
function resetToday() {
  ensureTimerForToday();
  const todayKey = toDateKey(new Date());

  // 1) Reset today's timer state
  setTimerState({
    dateKey: todayKey,
    isRunning: false,
    isPaused: false,
    startedAt: null,
    accumulatedMs: 0,
    lastSeenAt: Date.now()
  });

  // 2) Zero today's daily total (graph)
  const totals = getDailyTotals();
  totals[todayKey] = 0;
  setDailyTotals(totals);

  // 3) Remove today's check-in so "today" is no longer marked as done
  const checkins = getCheckins();
  const updatedCheckins = checkins.filter((d) => d !== todayKey);
  setCheckins(updatedCheckins);

  showToast("Reset today.");

  // 4) Re-render from storage (now includes updated checkins/totals/timer)
  render(getDerivedState(), updatedCheckins, calendarViewDate);
}


let timerIntervalId = null;

/**
 * Live loop:
 * - Updates display every tick
 * - Persists totals while running
 * - Auto-completes when goal is reached
 */
function startTimerLoop() {
  if (timerIntervalId) return;

  timerIntervalId = setInterval(() => {
    ensureTimerForToday();
    const ts = getTimerState();

    let ms = ts.accumulatedMs || 0;

    if (ts.isRunning && !ts.isPaused && ts.startedAt) {
      ms = ms + (Date.now() - ts.startedAt);

      // Live cap enforcement: stop active sessions once they reach maxSessionMinutes.
      // Applies to resumeBehavior "cap" and "ask".
      // resumeBehavior "continue" intentionally ignores the cap.

      const settings = getSettings();
      const capMs = Math.max(0, Number(settings.maxSessionMinutes || 0) * 60 * 1000);

      if (capMs > 0 && ms >= capMs && settings.resumeBehavior !== "continue") {
        const now = Date.now();

        // Clamp accumulated time to the cap
        ms = capMs;

        // Persist final capped total for today
        persistTodayTotalMs(ms);

        // Still evaluate goal completion even though we stop early at cap.
        completeTodayIfGoalReached();

        // Force UI to reflect the completion immediately (status, streak, calendar)
        const checkins = getCheckins();
        const st = stateFromCheckins(checkins);
        setStreakState(st);
        render(st, checkins, calendarViewDate);


        // Stop the timer explicitly (no spreading stale state)
        setTimerState({
          dateKey: toDateKey(new Date(now)),
          isRunning: false,
          isPaused: false,
          startedAt: null,
          accumulatedMs: ms,
          lastSeenAt: now
        });

        // Inform the user why the timer stopped
        if (settings.resumeBehavior === "ask") {
          showToast(`Capped at ${settings.maxSessionMinutes} minutes. Timer stopped; decision UI later.`);
        } else {
          showToast(`Capped at ${settings.maxSessionMinutes} minutes and stopped.`);
        }

        // Exit this tick to avoid persisting additional running state after stopping.
        return;
      }


      // Persist while actively running so graph survives reloads
      persistTodayTotalMs(ms);

      // Auto complete while actively running
      completeTodayIfGoalReached();

      // Record lastSeenAt for diagnostics / future features
      setTimerState({ ...ts, lastSeenAt: Date.now() });
    }

    // Update timer UI text
    const display = document.getElementById("timerDisplay");
    if (display) display.textContent = formatHMS(ms);

    // Update graph (small canvas; safe to redraw frequently)
    const graph = document.getElementById("studyGraph");
    if (graph) drawGraph(graph, getDailyTotals(), 14);
  }, 500);
}

/* ======================================================
   FREEZE TOGGLE CONTROL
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

  // Freeze affects streak computation
  const checkins = getCheckins();
  const state = stateFromCheckins(checkins);
  setStreakState(state);
  render(state, checkins, calendarViewDate);
}

/* ======================================================
   RESET ALL (NUCLEAR RESET)
   ====================================================== */

function resetAll() {
  clearAll();

  const emptyState = { streak: 0, lastCheckIn: null };

  // Re-establish a sensible default goal after wiping progress
  setGoalMinutes(20);
  renderGoalMinutes();

  render(emptyState, [], calendarViewDate);
}

/* ======================================================
   MONTH NAVIGATION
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
   SOUND TOGGLE
   ====================================================== */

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
   SESSION SETTINGS (UI ONLY)
   ====================================================== */

function wireSettingsForm() {
  const saveBtn = document.getElementById("saveSettingsBtn");
  if (!saveBtn) return;

  fillSettingsInputs("settings", getSettings());

  saveBtn.addEventListener("click", () => {
    const current = getSettings();
    const next = readSettingsInputs("settings", current);
    setSettings(next);
    showToast("Settings saved.");
  });
}

/* ======================================================
   WIRING
   ====================================================== */

function wireTimerButtons() {
  document.getElementById("startTimerBtn")?.addEventListener("click", startTimer);
  document.getElementById("pauseTimerBtn")?.addEventListener("click", pauseOrResumeTimer);
  document.getElementById("stopTimerBtn")?.addEventListener("click", stopTimer);
  document.getElementById("resetTodayBtn")?.addEventListener("click", resetToday);

  const freezeToggle = document.getElementById("freezeToggle");
  freezeToggle?.addEventListener("change", (e) => toggleFreeze(!!e.target.checked));
}

function wireStaticButtons() {
  goalMinusBtn?.addEventListener("click", () => setGoalMinutesStep(getGoalMinutes() - 5));
  goalPlusBtn?.addEventListener("click", () => setGoalMinutesStep(getGoalMinutes() + 5));

  editPlanBtn?.addEventListener("click", editPlanDays);

  // Manual fallback (hidden by CSS)
  checkInBtn?.addEventListener("click", () => {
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
  });

  undoBtn?.addEventListener("click", () => {
    const today = toDateKey(new Date());
    const checkins = getCheckins();
    if (!checkins.includes(today)) return;

    const updated = checkins.filter((d) => d !== today);
    setCheckins(updated);

    const newState = stateFromCheckins(updated);
    setStreakState(newState);

    showToast("Removed today’s completion.");
    render(newState, updated, calendarViewDate);
  });

  resetLink?.addEventListener("click", (e) => {
    e.preventDefault();
    resetAll();
  });

  prevMonthBtn?.addEventListener("click", prevMonth);
  nextMonthBtn?.addEventListener("click", nextMonth);

  // Keep graph crisp on resize
  window.addEventListener("resize", () => {
    const graph = document.getElementById("studyGraph");
    if (graph) drawGraph(graph, getDailyTotals(), 14);
  });
}

/* ======================================================
   BOOT APP
   ====================================================== */

function bootApp() {
  showApp();

  // Initialize Discipline Score (defaults to 100 if missing)
  ensureDisciplineScore();

  // Wire UI (safe to call once on boot)
  wireStaticButtons();
  wireTimerButtons();
  wireSoundToggle();
  wireSettingsForm();

  // ======================================================
  // Reset all data (danger action)
  // - Triggered only from the bottom "Reset all data" button
  // - Requires explicit user confirmation
  // - Preserves Discipline score by design
  // ======================================================
  const resetBtn = document.getElementById("resetAllBtn");

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {

      // Final safety check before destructive action
      const ok = window.confirm(
        "Reset all data?\n\n" +
        "This will clear:\n" +
        "- Streak\n" +
        "- Check-ins & calendar history\n" +
        "- Goal & schedule settings\n\n" +
        "Discipline score will NOT be cleared."
      );

      // User canceled → do nothing
      if (!ok) return;

      // Preserve discipline score across reset
      const discipline = getDisciplineScore();

      // Clear all stored progress and settings
      clearAll();

      // Restore preserved discipline value
      setDisciplineScore(discipline);

      // Hard reload to guarantee clean state
      location.reload();
    });
  }

  // Resume-on-open behavior (Step 2)
  applyResumeOnOpen();

  // Align timer day and start loop
  ensureTimerForToday();
  startTimerLoop();

  // Detect accidental long-running timer from previous session
  maybeShowTimerRecovery();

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

// Show saved goal minutes early (safe even before app UI is visible)
renderGoalMinutes();

(function init() {
  const settings = getSettings();

  if (!settings.onboardingDone) {
    renderOnboarding();
    return;
  }

  bootApp();
})();
