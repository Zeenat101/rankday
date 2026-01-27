// data.js
// ======================================================
// Rankday Storage Layer (single source of localStorage I/O)
//
// Design principle:
// - ONLY this file reads/writes localStorage.
// - app.js operates through these functions.
// - This makes future migration to Supabase/other backend clean.
// ======================================================

export const STREAK_KEY = "rankday:streakState:v2";
export const GOAL_KEY = "rankday:goalMinutes:v1";
export const CHECKINS_KEY = "rankday:checkins:v1";

export const DISCIPLINE_KEY = "rankday:disciplineScore:v1";
// number (0–100)


// ======================================================
// EXTRA STORAGE KEYS (advanced features)
// ======================================================

export const DAILY_TOTALS_KEY = "rankday:dailyTotalsMs:v1";
// { [YYYY-MM-DD]: number (milliseconds studied that day) }

export const TIMER_STATE_KEY = "rankday:timerState:v1";
// { dateKey,isRunning,isPaused,startedAt,accumulatedMs,lastSeenAt? }

export const FREEZE_STATE_KEY = "rankday:freezeState:v1";
// { isFrozen,currentStartKey,periods:[{start,end}] }

export const EARNED_ACH_KEY = "rankday:earnedAchievements:v1";
// string[] of achievement IDs

export const PREFS_KEY = "rankday:prefs:v1";
// { soundEnabled: boolean }

export const SETTINGS_KEY = "rankday_settings";
// { onboardingDone, studyDays, maxSessionMinutes, midnightRule, resumeBehavior, manualAdjustPolicy }

// ======================================================
// Internal helpers
// ======================================================

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SETTINGS = {
  onboardingDone: false,
  studyDays: [1, 2, 3, 4, 5],
  maxSessionMinutes: 120,
  midnightRule: "stop",
  resumeBehavior: "ask",
  manualAdjustPolicy: "flagged"
};

function normalizeSettings(input) {
  const s = input || {};
  const out = { ...DEFAULT_SETTINGS };

  if (typeof s.onboardingDone === "boolean") out.onboardingDone = s.onboardingDone;

  if (Array.isArray(s.studyDays) && s.studyDays.length) {
    const cleaned = s.studyDays
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    out.studyDays = cleaned.length ? Array.from(new Set(cleaned)).sort() : out.studyDays;
  }

  if (Number.isFinite(Number(s.maxSessionMinutes))) {
    const v = Math.round(Number(s.maxSessionMinutes));
    out.maxSessionMinutes = Math.max(5, Math.min(720, v));
  }

  if (s.midnightRule === "stop" || s.midnightRule === "split") {
    out.midnightRule = s.midnightRule;
  }

  if (s.resumeBehavior === "cap" || s.resumeBehavior === "ask" || s.resumeBehavior === "continue") {
    out.resumeBehavior = s.resumeBehavior;
  }

  if (s.manualAdjustPolicy === "none" || s.manualAdjustPolicy === "flagged" || s.manualAdjustPolicy === "full") {
    out.manualAdjustPolicy = s.manualAdjustPolicy;
  }

  return out;
}

export function getSettings() {
  const raw = safeParse(localStorage.getItem(SETTINGS_KEY), {});
  return normalizeSettings(raw);
}

export function setSettings(next) {
  const current = getSettings();
  const merged = normalizeSettings({ ...current, ...next });
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
  return merged;
}

// ======================================================
// Streak state (derived convenience cache)
// Source of truth is CHECKINS_KEY.
// ======================================================

export function getStreakState() {
  const raw = localStorage.getItem(STREAK_KEY);
  if (!raw) return { streak: 0, lastCheckIn: null };

  try {
    const parsed = JSON.parse(raw);
    return {
      streak: Math.max(0, Number(parsed.streak) || 0),
      lastCheckIn: typeof parsed.lastCheckIn === "string" ? parsed.lastCheckIn : null
    };
  } catch {
    return { streak: 0, lastCheckIn: null };
  }
}

export function setStreakState(state) {
  localStorage.setItem(STREAK_KEY, JSON.stringify(state));
}

// ======================================================
// Goal minutes
// ======================================================

export function getGoalMinutes() {
  const raw = localStorage.getItem(GOAL_KEY);
  const value = Number(raw);
  return value > 0 ? value : 20;
}

export function setGoalMinutes(minutes) {
  localStorage.setItem(GOAL_KEY, String(minutes));
}

// ======================================================
// Check-in history (source of truth)
// Array of date keys: ["YYYY-MM-DD", ...]
// ======================================================

export function getCheckins() {
  const raw = localStorage.getItem(CHECKINS_KEY);
  if (!raw) return [];

  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((d) => typeof d === "string");
  } catch {
    return [];
  }
}

export function setCheckins(dates) {
  const uniqueSorted = Array.from(new Set(dates)).sort();
  localStorage.setItem(CHECKINS_KEY, JSON.stringify(uniqueSorted));
}

// ======================================================
// Reset all user progress (safe reset)
// - Does NOT clear onboarding/study plan settings.
// ======================================================

export function clearAll() {
  localStorage.removeItem(STREAK_KEY);
  localStorage.removeItem(GOAL_KEY);
  localStorage.removeItem(CHECKINS_KEY);

  localStorage.removeItem(DAILY_TOTALS_KEY);
  localStorage.removeItem(TIMER_STATE_KEY);
  localStorage.removeItem(FREEZE_STATE_KEY);
  localStorage.removeItem(EARNED_ACH_KEY);
  localStorage.removeItem(PREFS_KEY);
  // NOTE:
  // Discipline score is intentionally NOT cleared.
  // It represents long-term behavior and survives full resets.
  //localStorage.removeItem(DISCIPLINE_KEY);

}

// ======================================================
// Daily totals (graph)
// ======================================================

export function getDailyTotals() {
  return safeParse(localStorage.getItem(DAILY_TOTALS_KEY), {});
}

export function setDailyTotals(obj) {
  localStorage.setItem(DAILY_TOTALS_KEY, JSON.stringify(obj || {}));
}

// ======================================================
// Timer state
// Note: new optional field "lastSeenAt" may exist.
// Older stored values safely merge with fallback.
// ======================================================

export function getTimerState() {
  const fallback = {
    dateKey: null,
    isRunning: false,
    isPaused: false,
    startedAt: null,
    accumulatedMs: 0,
    lastSeenAt: null
  };

  return { ...fallback, ...safeParse(localStorage.getItem(TIMER_STATE_KEY), fallback) };
}

export function setTimerState(state) {
  localStorage.setItem(TIMER_STATE_KEY, JSON.stringify(state));
}

// ======================================================
// Freeze (vacation pause)
// ======================================================

export function getFreezeState() {
  return safeParse(localStorage.getItem(FREEZE_STATE_KEY), {
    isFrozen: false,
    currentStartKey: null,
    periods: []
  });
}

export function setFreezeState(state) {
  localStorage.setItem(FREEZE_STATE_KEY, JSON.stringify(state));
}

// ======================================================
// Earned achievements
// ======================================================

export function getEarnedAchievements() {
  const arr = safeParse(localStorage.getItem(EARNED_ACH_KEY), []);
  return Array.isArray(arr) ? arr.filter(x => typeof x === "string") : [];
}

export function setEarnedAchievements(ids) {
  const clean = Array.from(new Set((ids || []).filter(x => typeof x === "string")));
  localStorage.setItem(EARNED_ACH_KEY, JSON.stringify(clean));
}

// ======================================================
// Preferences (sound, etc.)
// ======================================================

export function getPrefs() {
  const p = safeParse(localStorage.getItem(PREFS_KEY), {});
  return {
    soundEnabled: p.soundEnabled !== false // default true
  };
}

export function setPrefs(next) {
  const current = getPrefs();
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ...current, ...next }));
}

export function getDisciplineScore() {
  const raw = localStorage.getItem(DISCIPLINE_KEY);
  const n = Number(raw);
  if (!Number.isFinite(n)) return 100;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function setDisciplineScore(score) {
  const n = Number(score);
  const safe = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 100;
  localStorage.setItem(DISCIPLINE_KEY, String(safe));
}

/**
 * Ensures Discipline Score exists in storage.
 * - Called once on app boot
 * - Initializes to 100 if missing or invalid
 * - Fixes legacy bug where value was saved as 0
 */
export function ensureDisciplineScore() {
  const raw = localStorage.getItem(DISCIPLINE_KEY);
  const n = Number(raw);

  // Missing, NaN, or zero means "not initialized"
  if (raw === null || !Number.isFinite(n) || n === 0) {
    localStorage.setItem(DISCIPLINE_KEY, "100");
    return 100;
  }

  const safe = Math.max(0, Math.min(100, Math.round(n)));
  if (safe !== n) {
    localStorage.setItem(DISCIPLINE_KEY, String(safe));
  }
  return safe;
}
