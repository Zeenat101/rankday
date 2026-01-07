// app.js (ES module)
// This file contains business rules + UI logic.
// It does NOT talk to localStorage directly (data.js does that).

import {
  getStreakState,
  setStreakState,
  getGoalMinutes,
  setGoalMinutes,
  getCheckins,
  setCheckins,
  clearAll
} from "./data.js";

// ---- Date helpers (pure functions: no DOM, no storage) ----

// Turns 5 into "05"
function pad2(n) {
  return String(n).padStart(2, "0");
}

// Local date key: "YYYY-MM-DD"
function toDateKey(date) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

// Parse "YYYY-MM-DD" into Date (local)
function fromDateKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function getYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toDateKey(d);
}

function formatDateKey(key) {
  if (!key) return "—";
  const d = fromDateKey(key);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// If user missed days, streak resets
function normalizeState(state) {
  const today = toDateKey(new Date());
  if (!state.lastCheckIn) return state;

  if (state.lastCheckIn === today) return state;
  if (state.lastCheckIn === getYesterdayKey()) return state;

  return { ...state, streak: 0 };
}

// Compute streak from check-ins (source of truth)
function computeStreakFromCheckins(checkins) {
  const set = new Set(checkins);
  let streak = 0;

  // Start from today; if today not checked, start from yesterday
  let cursor = new Date();
  const todayKey = toDateKey(cursor);

  if (!set.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (true) {
    const key = toDateKey(cursor);
    if (!set.has(key)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

// ---- UI references ----
const streakEl = document.getElementById("streak");
const statusEl = document.getElementById("status");
const tipEl = document.getElementById("tip");

const checkInBtn = document.getElementById("checkInBtn");
const undoBtn = document.getElementById("undoBtn");
const resetLink = document.getElementById("resetLink");

const goalInput = document.getElementById("goalInput");

const startDateEl = document.getElementById("startDate");
const lastDateEl = document.getElementById("lastDate");

const badgesListEl = document.getElementById("badgesList");

const calendarEl = document.getElementById("calendar");
const monthLabelEl = document.getElementById("monthLabel");
const prevMonthBtn = document.getElementById("prevMonthBtn");
const nextMonthBtn = document.getElementById("nextMonthBtn");

// ---- Constants / configuration ----
const BADGES = [
  { days: 3, label: "Consistency Starter (3 days)" },
  { days: 7, label: "One Week (7 days)" },
  { days: 14, label: "Two Weeks (14 days)" },
  { days: 30, label: "One Month (30 days)" }
];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ---- Badge rendering ----
// Renders milestone badges based on the current streak.
// Badges are derived from streak count and are not stored.
function renderBadges(streak) {
  badgesListEl.innerHTML = "";

  for (const b of BADGES) {
    const earned = streak >= b.days;

    const el = document.createElement("div");
    el.className = earned ? "badge" : "badge locked";
    el.textContent = earned ? `✅ ${b.label}` : `🔒 ${b.label}`;

    badgesListEl.appendChild(el);
  }
}

// ---- Calendar rendering ----
// Renders a month grid and highlights days that are in check-ins.
function renderCalendar(viewDate, checkins) {
  calendarEl.innerHTML = "";

  // Header row: weekdays
  for (const w of WEEKDAYS) {
    const head = document.createElement("div");
    head.className = "cal-head";
    head.textContent = w;
    calendarEl.appendChild(head);
  }

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth(); // 0-11
  const firstOfMonth = new Date(year, month, 1);

  // We want Monday as first day. JS getDay: Sun=0..Sat=6
  const jsDay = firstOfMonth.getDay(); // 0..6
  const mondayIndex = (jsDay + 6) % 7; // Mon=0..Sun=6

  // Start date for grid = first day minus offset
  const gridStart = new Date(year, month, 1 - mondayIndex);

  const checkSet = new Set(checkins);
  const todayKey = toDateKey(new Date());

  // 6 weeks x 7 days = 42 cells (common calendar layout)
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);

    const key = toDateKey(d);

    const cell = document.createElement("div");
    cell.className = "cal-day";

    // Muted if not in the current month
    if (d.getMonth() !== month) cell.classList.add("muted");

    // Mark studied days
    if (checkSet.has(key)) cell.classList.add("done");

    // Mark today
    if (key === todayKey) cell.classList.add("today");

    const num = document.createElement("div");
    num.className = "day-num";
    num.textContent = String(d.getDate());

    cell.appendChild(num);
    calendarEl.appendChild(cell);
  }

  // Month label
  monthLabelEl.textContent = viewDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

// ---- Main render ----
// Updates the HTML to match current state.
function render(state, checkins, viewDate) {
  const today = toDateKey(new Date());
  const checkedInToday = state.lastCheckIn === today;

  streakEl.textContent = String(state.streak);

  // Short, clean status
  statusEl.textContent = checkedInToday ? "Checked in today" : "Not checked in today";

  checkInBtn.disabled = checkedInToday;
  undoBtn.disabled = !checkedInToday;

  // Start date = earliest check-in
  const startKey = checkins.length ? checkins[0] : null;
  startDateEl.textContent = formatDateKey(startKey);

  // Last check-in = lastCheckIn
  lastDateEl.textContent = formatDateKey(state.lastCheckIn);

  // Tip based on user goal
  const goal = getGoalMinutes();
  if (state.streak === 0 && !checkedInToday) {
    tipEl.textContent = `Start small: ${goal} minutes today.`;
  } else if (state.streak > 0 && state.streak < 3) {
    tipEl.textContent = "Most people quit early. Reach Day 3.";
  } else if (state.streak >= 3 && state.streak < 7) {
    tipEl.textContent = "Good. Push to one full week.";
  } else if (state.streak >= 7 && state.streak < 14) {
    tipEl.textContent = "A week done. Keep the chain alive.";
  } else {
    tipEl.textContent = "You’re building a habit. Don’t break it.";
  }

  // Badges
  renderBadges(state.streak);

  // Calendar
  renderCalendar(viewDate, checkins);
}

// ---- Actions ----

// Called when user clicks "I studied today"
function checkIn() {
  const today = toDateKey(new Date());

  // Add today's date to check-in history
  const checkins = getCheckins();
  if (checkins.includes(today)) return;

  checkins.push(today);
  setCheckins(checkins);

  // Recompute streak from check-ins (source of truth)
  const streak = computeStreakFromCheckins(getCheckins());

  // Update state (fast UI)
  const state = normalizeState(getStreakState());
  state.streak = streak;
  state.lastCheckIn = today;

  setStreakState(state);

  // Re-render
  render(state, getCheckins(), calendarViewDate);
}

// Undo only reverses today's check-in (MVP safety rule)
function undoToday() {
  const today = toDateKey(new Date());
  const state = getStreakState();

  if (state.lastCheckIn !== today) return;

  const checkins = getCheckins().filter((d) => d !== today);
  setCheckins(checkins);

  // After undo, lastCheckIn should become yesterday if it exists in history; otherwise null
  const newCheckins = getCheckins();
  const newLast = newCheckins.length ? newCheckins[newCheckins.length - 1] : null;

  const streak = computeStreakFromCheckins(newCheckins);

  const newState = normalizeState({ streak, lastCheckIn: newLast });
  setStreakState(newState);

  render(newState, newCheckins, calendarViewDate);
}

// Clear everything
function resetAll() {
  clearAll();

  // Reset UI state
  const emptyState = { streak: 0, lastCheckIn: null };
  const goal = 20;
  goalInput.value = goal;

  render(emptyState, [], calendarViewDate);
}

// ---- Calendar month navigation ----
let calendarViewDate = new Date(); // current month view

function prevMonth() {
  calendarViewDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() - 1, 1);
  render(getStreakState(), getCheckins(), calendarViewDate);
}

function nextMonth() {
  calendarViewDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() + 1, 1);
  render(getStreakState(), getCheckins(), calendarViewDate);
}

// ---- Wiring + init ----

// Goal minutes: load + save
goalInput.value = getGoalMinutes();

goalInput.addEventListener("change", () => {
  const value = Number(goalInput.value);
  if (value >= 5) {
    setGoalMinutes(value);
    // Update tip immediately
    render(getStreakState(), getCheckins(), calendarViewDate);
  } else {
    goalInput.value = getGoalMinutes();
  }
});

checkInBtn.addEventListener("click", checkIn);
undoBtn.addEventListener("click", undoToday);

resetLink.addEventListener("click", (e) => {
  e.preventDefault();
  resetAll();
});

prevMonthBtn.addEventListener("click", prevMonth);
nextMonthBtn.addEventListener("click", nextMonthBtn.disabled ? () => {} : nextMonth);

// First render: migrate old users safely (if any)
(function init() {
  const checkins = getCheckins();

  // If there are no checkins but there is an old streak state, keep UI consistent.
  // (This is a lightweight compatibility approach.)
  const state = normalizeState(getStreakState());

  // If we have checkins, recompute streak from them and trust that.
  if (checkins.length) {
    const streak = computeStreakFromCheckins(checkins);
    const last = checkins[checkins.length - 1];
    const updated = normalizeState({ streak, lastCheckIn: last });
    setStreakState(updated);
    render(updated, checkins, calendarViewDate);
    return;
  }

  setStreakState(state);
  render(state, checkins, calendarViewDate);
})();
