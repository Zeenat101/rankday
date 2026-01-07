// data.js
// This file is the ONLY place allowed to talk to localStorage.
// Later, you can replace the internals with Supabase calls.

export const STREAK_KEY = "rankday:streakState:v2";
export const GOAL_KEY = "rankday:goalMinutes:v1";
export const CHECKINS_KEY = "rankday:checkins:v1";

// ---- Streak state (derived UI can read this quickly) ----
// We keep streak + lastCheckIn for fast UI, but the source of truth is check-in dates.
export function getStreakState() {
  const raw = localStorage.getItem(STREAK_KEY);
  if (!raw) return { streak: 0, lastCheckIn: null };

  try {
    const parsed = JSON.parse(raw);
    return {
      streak: Number(parsed.streak) || 0,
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

// Clears everything for this app
export function clearAll() {
  localStorage.removeItem(STREAK_KEY);
  localStorage.removeItem(GOAL_KEY);
  localStorage.removeItem(CHECKINS_KEY);
}
