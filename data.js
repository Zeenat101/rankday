// data.js
// This file is the ONLY place allowed to talk to localStorage.
// Later, you can replace the internals with Supabase calls.

export const STREAK_KEY = "rankday:streakState:v2";
export const GOAL_KEY = "rankday:goalMinutes:v1";
export const CHECKINS_KEY = "rankday:checkins:v1";

// ======================================================
// EXTRA STORAGE KEYS (advanced features)
// ------------------------------------------------------
// These support timer, graph, freeze, achievements,
// and user preferences. Keeping them centralized
// makes future backend migration easy.
// ======================================================

export const DAILY_TOTALS_KEY = "rankday:dailyTotalsMs:v1";
// { [YYYY-MM-DD]: number (milliseconds studied that day) }

export const TIMER_STATE_KEY  = "rankday:timerState:v1";
// { dateKey,isRunning,isPaused,startedAt,accumulatedMs }

export const FREEZE_STATE_KEY = "rankday:freezeState:v1";
// { isFrozen,currentStartKey,periods:[{start,end}] }

export const EARNED_ACH_KEY   = "rankday:earnedAchievements:v1";
// string[] of achievement IDs

export const PREFS_KEY        = "rankday:prefs:v1";
// { soundEnabled: boolean }


// ---- Streak state (cached for fast UI reads) ----
// The true source of truth is the check-in dates.
// This is a derived, convenience state.

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

// We keep streak + lastCheckIn for fast UI, but the source of truth is check-in dates.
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

// ---- Goal minutes ----
export function getGoalMinutes() {
  const raw = localStorage.getItem(GOAL_KEY);
  const value = Number(raw);
  return value > 0 ? value : 20;
}

export function setGoalMinutes(minutes) {
  localStorage.setItem(GOAL_KEY, String(minutes));
}

// ---- Check-in history (source of truth) ----
// Returns an array of date keys: ["YYYY-MM-DD", ...]
export function getCheckins() {
  const raw = localStorage.getItem(CHECKINS_KEY);
  if (!raw) return [];

  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    // Keep only strings
    return arr.filter((d) => typeof d === "string");
  } catch {
    return [];
  }
}

// Saves check-in array (de-duplicated and sorted)
export function setCheckins(dates) {
  const uniqueSorted = Array.from(new Set(dates)).sort();
  localStorage.setItem(CHECKINS_KEY, JSON.stringify(uniqueSorted));
}

// ======================================================
// RESET ALL USER PROGRESS (SAFE RESET)
// ------------------------------------------------------
// Clears *all* progress-related data:
//
// - streak state
// - daily goal minutes
// - check-in history
// - study timer state
// - per-day study totals (graph)
// - freeze / vacation periods
// - earned achievements
// - user preferences (sound, etc.)
//
// IMPORTANT:
// - Does NOT clear onboarding or study plan settings
//   (those are intentionally preserved so users
//    don’t have to reconfigure their schedule).
// ======================================================
export function clearAll() {
  // Core streak data
  localStorage.removeItem(STREAK_KEY);
  localStorage.removeItem(GOAL_KEY);
  localStorage.removeItem(CHECKINS_KEY);

  // Extended features
  localStorage.removeItem(DAILY_TOTALS_KEY);
  localStorage.removeItem(TIMER_STATE_KEY);
  localStorage.removeItem(FREEZE_STATE_KEY);
  localStorage.removeItem(EARNED_ACH_KEY);
  localStorage.removeItem(PREFS_KEY);
}




// ---- Daily totals ----
export function getDailyTotals() {
  return safeParse(localStorage.getItem(DAILY_TOTALS_KEY), {});
}

export function setDailyTotals(obj) {
  localStorage.setItem(DAILY_TOTALS_KEY, JSON.stringify(obj || {}));
}

// ---- Timer state ----
export function getTimerState() {
  const fallback = {
  dateKey: null,
  isRunning: false,
  isPaused: false,
  startedAt: null,
  accumulatedMs: 0
  };
  return { ...fallback, ...safeParse(localStorage.getItem(TIMER_STATE_KEY), fallback) };
}

export function setTimerState(state) {
  localStorage.setItem(TIMER_STATE_KEY, JSON.stringify(state));
}

// ---- Freeze (vacation pause) ----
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

// ---- Earned achievements ----
export function getEarnedAchievements() {
  const arr = safeParse(localStorage.getItem(EARNED_ACH_KEY), []);
  return Array.isArray(arr) ? arr.filter(x => typeof x === "string") : [];
}

export function setEarnedAchievements(ids) {
  const clean = Array.from(new Set((ids || []).filter(x => typeof x === "string")));
  localStorage.setItem(EARNED_ACH_KEY, JSON.stringify(clean));
}

// ---- Preferences (sound, etc.) ----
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
