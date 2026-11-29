import type { GameMode, PlayerColor, StrengthId } from "./settings";

export interface SavedGame {
  fen: string;
  mode: GameMode;
  playerColor: PlayerColor;
  strength: StrengthId;
  timeControl: number;
  whiteMs: number;
  blackMs: number;
  moveStartedAt: number | null;
  savedAt: number;
}

const STORAGE_KEY = "chess-titan-saved-game";

function isColor(value: unknown): value is PlayerColor {
  return value === "w" || value === "b";
}

function isMode(value: unknown): value is GameMode {
  return value === "local" || value === "computer";
}

function isStrength(value: unknown): value is StrengthId {
  return value === "casual" || value === "club" || value === "strong" || value === "master";
}

export function hasSavedGame(): boolean {
  return loadGame() !== null;
}

export function loadGame(): SavedGame | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;
    const value = JSON.parse(stored) as Partial<SavedGame>;
    if (typeof value.fen !== "string" || !value.fen) return null;
    if (!isMode(value.mode) || !isColor(value.playerColor) || !isStrength(value.strength)) return null;
    return {
      fen: value.fen,
      mode: value.mode,
      playerColor: value.playerColor,
      strength: value.strength,
      timeControl: typeof value.timeControl === "number" ? value.timeControl : 0,
      whiteMs: typeof value.whiteMs === "number" ? value.whiteMs : 0,
      blackMs: typeof value.blackMs === "number" ? value.blackMs : 0,
      moveStartedAt: typeof value.moveStartedAt === "number" ? value.moveStartedAt : null,
      savedAt: typeof value.savedAt === "number" ? value.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveGame(game: SavedGame): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
    // Saving is best effort; the game keeps running without it.
  }
}

export function clearGame(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
