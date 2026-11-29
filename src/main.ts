import "./styles.css";
import { ChessBoard3D, type RenderPiece } from "./game/chess-board-3d";
import type { PieceType } from "./game/piece-geometry";
import { loadGame } from "./game/game-store";
import {
  getPreferences,
  subscribeToPreferences,
  TIME_CONTROLS,
  updatePreferences,
} from "./game/settings";
import { isBoardTheme, THEMES, THEME_ORDER, type BoardTheme } from "./game/themes";

function requireElement<T extends Element>(element: T | null, description: string): T {
  if (!element) throw new Error(`The ${description} is missing.`);
  return element;
}

const BACK_RANK: PieceType[] = ["r", "n", "b", "q", "k", "b", "n", "r"];
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

const START_POSITION: RenderPiece[] = FILES.flatMap((file, index) => [
  { square: `${file}2` as RenderPiece["square"], type: "p", color: "w" },
  { square: `${file}7` as RenderPiece["square"], type: "p", color: "b" },
  { square: `${file}1` as RenderPiece["square"], type: BACK_RANK[index], color: "w" },
  { square: `${file}8` as RenderPiece["square"], type: BACK_RANK[index], color: "b" },
]);

const app = requireElement(document.querySelector<HTMLElement>("#app"), "application root");

app.innerHTML = `
  <main class="app-shell">
    <section class="menu-screen" data-menu>
      <header class="site-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">CT</span>
          <span class="brand-name">Chess Titan Reborn</span>
        </div>
        <nav class="site-links" aria-label="Site">
          <button type="button" data-open-credits>Credits</button>
          <button type="button" data-open-settings>Settings</button>
        </nav>
      </header>

      <div class="menu-grid">
        <div class="menu-copy">
          <p class="eyebrow">Chess Titans, rebuilt for the browser</p>
          <h1>The table is set.<br><span>Take your seat.</span></h1>
          <p class="intro">
            A real 3D board on a glass table, four hand-built finishes, and a bundled chess engine that
            plays right here on your device. No account, no server, no download.
          </p>
          <div class="menu-actions">
            <button class="primary-action" type="button" data-continue hidden>Continue game</button>
            <button class="secondary-action" type="button" data-play-computer>Play the computer</button>
            <button class="secondary-action" type="button" data-play-local>Two players</button>
          </div>
          <p class="loading-status" data-loading-status aria-live="polite"></p>

          <div class="finish-block">
            <p class="finish-title">Board finish</p>
            <div class="finish-picker" data-finish-picker role="group" aria-label="Board finish"></div>
            <p class="finish-note" data-finish-note></p>
          </div>
        </div>

        <div class="showcase">
          <div class="showcase-board" data-showcase aria-hidden="true"></div>
          <p class="showcase-caption" data-showcase-caption></p>
        </div>
      </div>

      <ul class="feature-strip">
        <li>
          <strong>Four finishes</strong>
          ReMaster glass, Classic Titans, marble and gold.
        </li>
        <li>
          <strong>Four strengths</strong>
          From a relaxed Casual game to full-strength Master.
        </li>
        <li>
          <strong>Keeps your seat</strong>
          Board, clocks and unfinished games stay on this device.
        </li>
      </ul>

      <footer class="site-credit">© 2026 jakariatanjim-svg · GNU GPL v3.0</footer>
    </section>

    <section class="game-viewport" data-game-viewport aria-label="Chess game" hidden></section>

    <dialog class="app-dialog" data-settings-dialog aria-labelledby="settings-title">
      <div class="dialog-content">
        <p class="eyebrow">Preferences</p>
        <h2 id="settings-title">Settings</h2>
        <label class="setting-control" for="board-theme">
          Board finish
          <select id="board-theme" data-board-theme>
            ${THEME_ORDER.map((theme) => `<option value="${theme}">${THEMES[theme].label}</option>`).join("")}
          </select>
        </label>
        <label class="toggle-control">
          <input type="checkbox" data-keep-free-view />
          <span>Keep the adjusted view after dragging</span>
        </label>
        <label class="toggle-control">
          <input type="checkbox" data-rotate-local />
          <span>Turn the board to the next player in two-player games</span>
        </label>
        <p class="dialog-note">
          Defaults for a new game: ${TIME_CONTROLS.map((control) => control.label).join(", ")}. Clocks and
          strength are chosen when a game starts.
        </p>
        <p class="dialog-note">Drag with the mouse or one finger to turn the board. Mouse-wheel zoom is disabled.</p>
        <button class="primary-action" type="button" data-close-settings>Done</button>
      </div>
    </dialog>

    <dialog class="app-dialog" data-credits-dialog aria-labelledby="credits-title">
      <div class="dialog-content">
        <p class="eyebrow">The people and tools behind the board</p>
        <h2 id="credits-title">Credits</h2>
        <p class="credit-line"><strong>Chess Titan Reborn</strong><br>© 2026 jakariatanjim-svg</p>
        <p class="credit-line"><strong>Chess rules</strong><br>chess.js (BSD-2-Clause)</p>
        <p class="credit-line"><strong>3D graphics</strong><br>Three.js (MIT)</p>
        <p class="credit-line"><strong>Computer engine</strong><br>Stockfish 19 Lite runs locally in your browser (GPLv3).</p>
        <p class="credit-line"><strong>Project license</strong><br>GNU GPL v3.0 only. See the COPYRIGHT and LICENSE files in the repository.</p>
        <button class="primary-action" type="button" data-close-credits>Close</button>
      </div>
    </dialog>
  </main>
`;

const menu = requireElement(app.querySelector<HTMLElement>("[data-menu]"), "main menu");
const viewport = requireElement(app.querySelector<HTMLElement>("[data-game-viewport]"), "game viewport");
const showcaseElement = requireElement(app.querySelector<HTMLElement>("[data-showcase]"), "showcase board");
const showcaseCaption = requireElement(app.querySelector<HTMLElement>("[data-showcase-caption]"), "showcase caption");
const finishNote = requireElement(app.querySelector<HTMLElement>("[data-finish-note]"), "finish note");
const finishPicker = requireElement(app.querySelector<HTMLElement>("[data-finish-picker]"), "finish picker");
const status = requireElement(app.querySelector<HTMLElement>("[data-loading-status]"), "loading status");
const continueButton = requireElement(app.querySelector<HTMLButtonElement>("[data-continue]"), "continue button");
const settingsDialog = requireElement(app.querySelector<HTMLDialogElement>("[data-settings-dialog]"), "settings dialog");
const creditsDialog = requireElement(app.querySelector<HTMLDialogElement>("[data-credits-dialog]"), "credits dialog");
const themeSelect = requireElement(app.querySelector<HTMLSelectElement>("[data-board-theme]"), "board theme selector");
const keepFreeViewInput = requireElement(app.querySelector<HTMLInputElement>("[data-keep-free-view]"), "free view setting");
const rotateLocalInput = requireElement(app.querySelector<HTMLInputElement>("[data-rotate-local]"), "rotate local setting");

let showcase: ChessBoard3D | null = null;
let disposeGame: (() => void) | null = null;
let launching = false;

const finishButtons = new Map<BoardTheme, HTMLButtonElement>();
for (const theme of THEME_ORDER) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "finish-chip";
  button.dataset.theme = theme;
  button.innerHTML = `<span class="finish-swatch" aria-hidden="true"></span><span>${THEMES[theme].label}</span>`;
  finishPicker.append(button);
  finishButtons.set(theme, button);
}

function syncPreferences(): void {
  const preferences = getPreferences();
  themeSelect.value = preferences.theme;
  keepFreeViewInput.checked = preferences.keepFreeView;
  rotateLocalInput.checked = preferences.rotateLocalBoard;
  for (const [theme, button] of finishButtons) {
    button.setAttribute("aria-pressed", String(theme === preferences.theme));
  }
  const spec = THEMES[preferences.theme];
  showcaseCaption.textContent = spec.tagline;
  finishNote.textContent = `${spec.label} — ${spec.tagline}.`;
}

function mountShowcase(): void {
  if (showcase) return;
  const preferences = getPreferences();
  showcase = new ChessBoard3D(showcaseElement, {
    theme: preferences.theme,
    keepFreeView: true,
    interactive: false,
    autoRotate: true,
  });
  showcase.setPosition(START_POSITION);
  showcase.setCapturedPieces([]);
  showcase.setHighlights(null, [], null, null, null);
}

function unmountShowcase(): void {
  showcase?.dispose();
  showcase = null;
}

function refreshContinue(): void {
  const saved = loadGame();
  continueButton.hidden = saved === null;
  if (saved) {
    const label = saved.mode === "computer" ? "Continue vs computer" : "Continue two-player game";
    continueButton.textContent = label;
  }
}

async function launchGame(resume: boolean): Promise<void> {
  if (launching) return;
  launching = true;
  status.textContent = "Setting the table…";
  const saved = resume ? loadGame() : null;
  try {
    const { mountChessGame } = await import("./game/chess-game");
    unmountShowcase();
    menu.hidden = true;
    viewport.hidden = false;
    app.classList.add("is-playing");
    disposeGame = mountChessGame(viewport, { resume: saved });
    status.textContent = "";
  } catch {
    menu.hidden = false;
    viewport.hidden = true;
    app.classList.remove("is-playing");
    status.textContent = "The game could not be opened. Please check that WebGL is enabled and try again.";
    mountShowcase();
  } finally {
    launching = false;
  }
}

function returnToMenu(): void {
  disposeGame?.();
  disposeGame = null;
  viewport.hidden = true;
  menu.hidden = false;
  app.classList.remove("is-playing");
  status.textContent = "";
  mountShowcase();
  refreshContinue();
}

app.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const finishChip = target.closest<HTMLButtonElement>(".finish-chip");
  if (finishChip?.dataset.theme && isBoardTheme(finishChip.dataset.theme)) {
    updatePreferences({ theme: finishChip.dataset.theme });
    return;
  }

  if (target.closest("[data-play-computer]")) {
    updatePreferences({ mode: "computer" });
    void launchGame(false);
  } else if (target.closest("[data-play-local]")) {
    updatePreferences({ mode: "local" });
    void launchGame(false);
  } else if (target.closest("[data-continue]")) {
    void launchGame(true);
  } else if (target.closest("[data-back-to-menu]")) {
    returnToMenu();
  } else if (target.closest("[data-open-settings]")) {
    if (!settingsDialog.open) settingsDialog.showModal();
  } else if (target.closest("[data-open-credits]")) {
    if (!creditsDialog.open) creditsDialog.showModal();
  } else if (target.closest("[data-close-settings]")) {
    settingsDialog.close();
  } else if (target.closest("[data-close-credits]")) {
    creditsDialog.close();
  }
});

themeSelect.addEventListener("change", () => {
  if (isBoardTheme(themeSelect.value)) updatePreferences({ theme: themeSelect.value });
});

keepFreeViewInput.addEventListener("change", () => {
  updatePreferences({ keepFreeView: keepFreeViewInput.checked });
});

rotateLocalInput.addEventListener("change", () => {
  updatePreferences({ rotateLocalBoard: rotateLocalInput.checked });
});

subscribeToPreferences((preferences) => {
  syncPreferences();
  showcase?.setTheme(preferences.theme);
});

syncPreferences();
refreshContinue();
mountShowcase();
