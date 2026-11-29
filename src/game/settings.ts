import { isBoardTheme, type BoardTheme } from "./themes";

export type GameMode = "local" | "computer";
export type PlayerColor = "w" | "b";
export type StrengthId = "casual" | "club" | "strong" | "master";

export interface Preferences {
  theme: BoardTheme;
  keepFreeView: boolean;
  rotateLocalBoard: boolean;
  mode: GameMode;
  playerColor: PlayerColor;
  strength: StrengthId;
  timeControl: number;
}

export interface Strength {
  label: string;
  blurb: string;
  depth: number;
  skill: number;
}

export const STRENGTHS: Record<StrengthId, Strength> = {
  casual: { label: "Casual", blurb: "Relaxed, makes beginner mistakes", depth: 3, skill: 2 },
  club: { label: "Club", blurb: "Solid club-level play", depth: 6, skill: 8 },
  strong: { label: "Strong", blurb: "Sharp tactical opponent", depth: 10, skill: 14 },
  master: { label: "Master", blurb: "Deep search, full strength", depth: 15, skill: 20 },
};

export const STRENGTH_ORDER: StrengthId[] = ["casual", "club", "strong", "master"];

export const TIME_CONTROLS: Array<{ seconds: number; label: string }> = [
  { seconds: 0, label: "No clock" },
  { seconds: 300, label: "5 minutes" },
  { seconds: 600, label: "10 minutes" },
  { seconds: 1800, label: "30 minutes" },
];

const STORAGE_KEY = "chess-titan-preferences";

const DEFAULTS: Preferences = {
  theme: "remaster",
  keepFreeView: false,
  rotateLocalBoard: true,
  mode: "computer",
  playerColor: "w",
  strength: "club",
  timeControl: 0,
};

let current: Preferences = loadPreferences();
const listeners = new Set<(preferences: Preferences) => void>();

function coerce(raw: unknown): Preferences {
  if (!raw || typeof raw !== "object") return { ...DEFAULTS };
  const value = raw as Record<string, unknown>;
  const strength = STRENGTH_ORDER.includes(value.strength as StrengthId)
    ? (value.strength as StrengthId)
    : DEFAULTS.strength;
  return {
    theme: isBoardTheme(typeof value.theme === "string" ? value.theme : null)
      ? (value.theme as BoardTheme)
      : DEFAULTS.theme,
    keepFreeView: typeof value.keepFreeView === "boolean" ? value.keepFreeView : DEFAULTS.keepFreeView,
    rotateLocalBoard:
      typeof value.rotateLocalBoard === "boolean" ? value.rotateLocalBoard : DEFAULTS.rotateLocalBoard,
    mode: value.mode === "local" ? "local" : "computer",
    playerColor: value.playerColor === "b" ? "b" : "w",
    strength,
    timeControl: TIME_CONTROLS.some((control) => control.seconds === value.timeControl)
      ? (value.timeControl as number)
      : DEFAULTS.timeControl,
  };
}

function loadPreferences(): Preferences {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? coerce(JSON.parse(stored)) : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function getPreferences(): Preferences {
  return current;
}

export function updatePreferences(patch: Partial<Preferences>): Preferences {
  current = coerce({ ...current, ...patch });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Preferences stay in memory when storage is unavailable.
  }
  listeners.forEach((listener) => listener(current));
  return current;
}

export function subscribeToPreferences(listener: (preferences: Preferences) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
