import { Chess, type Square } from "chess.js";
import {
  ChessBoard3D,
  type BoardHint,
  type CapturedPiece,
  type PieceColor,
  type RenderPiece,
} from "./chess-board-3d";
import type { PieceType } from "./piece-geometry";
import { StockfishEngine } from "./stockfish-engine";
import {
  getPreferences,
  STRENGTHS,
  subscribeToPreferences,
  TIME_CONTROLS,
  updatePreferences,
  type GameMode,
  type PlayerColor,
  type StrengthId,
} from "./settings";
import { clearGame, saveGame, type SavedGame } from "./game-store";

export interface ChessGameOptions {
  resume: SavedGame | null;
}

type PromotionPiece = "q" | "r" | "b" | "n";

interface ManualResult {
  title: string;
  reason: string;
}

const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const ranks = [8, 7, 6, 5, 4, 3, 2, 1] as const;
const promotionPieces: PromotionPiece[] = ["q", "r", "b", "n"];
const pieceNames: Record<PieceType, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};
const pieceGlyphs: Record<string, string> = {
  wp: "♙",
  wn: "♘",
  wb: "♗",
  wr: "♖",
  wq: "♕",
  wk: "♔",
  bp: "♟",
  bn: "♞",
  bb: "♝",
  br: "♜",
  bq: "♛",
  bk: "♚",
};

function requireElement<T extends Element>(element: T | null, description: string): T {
  if (!element) throw new Error(`The ${description} is missing.`);
  return element;
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function mountChessGame(container: HTMLElement, options: ChessGameOptions): () => void {
  const preferences = getPreferences();
  const resume = options.resume;

  let mode: GameMode = resume?.mode ?? preferences.mode;
  let playerColor: PlayerColor = resume?.playerColor ?? preferences.playerColor;
  let strength: StrengthId = resume?.strength ?? preferences.strength;
  let timeControl: number = resume?.timeControl ?? preferences.timeControl;

  let chess = new Chess();
  if (resume) {
    try {
      chess = new Chess(resume.fen);
    } catch {
      chess = new Chess();
    }
  }

  const baseMs = timeControl > 0 ? timeControl * 1000 : 0;
  let whiteMs = resume ? resume.whiteMs : baseMs;
  let blackMs = resume ? resume.blackMs : baseMs;
  if (resume && resume.timeControl > 0 && resume.moveStartedAt) {
    const elapsed = Math.max(0, Date.now() - resume.moveStartedAt);
    if (chess.turn() === "w") whiteMs = Math.max(0, whiteMs - elapsed);
    else blackMs = Math.max(0, blackMs - elapsed);
  }

  let selectedSquare: Square | null = null;
  let pendingPromotion: { from: Square; to: Square } | null = null;
  let hint: BoardHint | null = null;
  let hintBusy = false;
  let hintTimer = 0;

  let engine: StockfishEngine | null = null;
  let hintEngine: StockfishEngine | null = null;
  let engineThinking = false;
  let engineFailed = false;
  let engineMessage = "";
  let engineReady = mode === "local";

  let resetting = false;
  let disposed = false;
  // Bumped whenever a new game starts so stale engine results are ignored.
  let generation = 0;
  let manualResult: ManualResult | null = null;
  let notice = "";
  let clockRunning = chess.history().length > 0 && timeControl > 0;
  let lastTick = performance.now();

  container.innerHTML = `
    <section class="game-screen" aria-labelledby="game-heading">
      <header class="game-header">
        <div class="game-brand">
          <span class="brand-mark" aria-hidden="true">CT</span>
          <div class="brand-copy">
            <p class="brand-name" id="game-heading">Chess Titan Reborn</p>
            <p class="turn-status" data-turn-status aria-live="polite"></p>
            <p class="engine-status" data-engine-status aria-live="polite" hidden></p>
          </div>
        </div>
        <nav class="classic-menus" aria-label="Game menus">
          <details class="game-menu">
            <summary>Game</summary>
            <div class="game-menu-popover" aria-label="Game actions">
              <button class="game-menu-item" type="button" data-new-game>New game…</button>
              <button class="game-menu-item" type="button" data-flip>Flip board</button>
              <button class="game-menu-item" type="button" data-hint>Show hint</button>
              <button class="game-menu-item" type="button" data-undo>Undo move</button>
              <button class="game-menu-item" type="button" data-resign>Resign</button>
              <button class="game-menu-item" type="button" data-open-settings>Settings</button>
              <button class="game-menu-item" type="button" data-back-to-menu>Main menu</button>
            </div>
          </details>
          <details class="game-menu">
            <summary>Help</summary>
            <div class="game-menu-popover game-help-popover">
              <p>Click one of your pieces, then choose a highlighted square. Drag with the mouse or one finger to turn the board.</p>
              <p>The last move is marked in blue and a checked king's square in red.</p>
              <p>Captured pieces stay visible in the colour-coded trays beside the board.</p>
              <details class="keyboard-board">
                <summary>Keyboard board</summary>
                <div class="accessible-chessboard" data-board-controls role="group" aria-label="Chessboard square controls"></div>
              </details>
            </div>
          </details>
        </nav>
      </header>

      <div class="game-body">
        <div class="board-column">
          <div class="chessboard-3d" data-chessboard aria-label="Interactive 3D chessboard. Left-click a piece and then a highlighted square to move. Drag to rotate the view; mouse-wheel zoom is disabled."></div>
          <p class="interaction-hint visually-hidden" data-interaction-hint aria-live="polite"></p>
          <div class="board-message" data-board-message hidden></div>
          <section class="promotion-card" data-promotion-card hidden aria-labelledby="promotion-heading">
            <p class="eyebrow" id="promotion-heading">Choose promotion</p>
            <div class="promotion-options" data-promotion-options></div>
          </section>
          <section class="result-banner" data-result hidden aria-live="polite">
            <p class="eyebrow" data-result-reason></p>
            <h2 data-result-title></h2>
            <div class="result-actions">
              <button class="primary-action" type="button" data-new-game>New game</button>
              <button class="secondary-action" type="button" data-back-to-menu>Main menu</button>
            </div>
          </section>
        </div>

        <aside class="match-panel" aria-label="Match details">
          <div class="player-card" data-player-card="b">
            <div class="player-meta">
              <span class="player-disc player-disc--b" aria-hidden="true"></span>
              <div>
                <p class="player-name">Black</p>
                <p class="player-role" data-player-role="b"></p>
              </div>
              <span class="player-clock" data-clock-b>—</span>
            </div>
            <p class="player-captures" data-captures-b aria-label="Pieces captured by Black"></p>
          </div>

          <ol class="move-list" data-move-list aria-label="Move history"></ol>

          <div class="player-card" data-player-card="w">
            <div class="player-meta">
              <span class="player-disc player-disc--w" aria-hidden="true"></span>
              <div>
                <p class="player-name">White</p>
                <p class="player-role" data-player-role="w"></p>
              </div>
              <span class="player-clock" data-clock-w>—</span>
            </div>
            <p class="player-captures" data-captures-w aria-label="Pieces captured by White"></p>
          </div>

          <div class="match-actions">
            <button class="secondary-action" type="button" data-hint>Hint</button>
            <button class="secondary-action" type="button" data-undo>Undo</button>
          </div>
        </aside>
      </div>

      <dialog class="app-dialog" data-new-game-dialog aria-labelledby="new-game-title">
        <form method="dialog" class="dialog-content">
          <p class="eyebrow">Set the table</p>
          <h2 id="new-game-title">New game</h2>
          <label class="setting-control" for="ng-mode">
            Opponent
            <select id="ng-mode" data-ng-mode>
              <option value="computer">Computer</option>
              <option value="local">Two players (same device)</option>
            </select>
          </label>
          <label class="setting-control" for="ng-side">
            Your side
            <select id="ng-side" data-ng-side>
              <option value="w">White</option>
              <option value="b">Black</option>
              <option value="r">Random</option>
            </select>
          </label>
          <label class="setting-control" for="ng-strength">
            Computer strength
            <select id="ng-strength" data-ng-strength></select>
          </label>
          <label class="setting-control" for="ng-time">
            Clock
            <select id="ng-time" data-ng-time></select>
          </label>
          <p class="dialog-note" data-strength-note></p>
          <div class="dialog-actions">
            <button class="secondary-action" type="button" data-close-new-game>Cancel</button>
            <button class="primary-action" type="submit" data-start-game>Start game</button>
          </div>
        </form>
      </dialog>
    </section>
  `;

  const gameScreen = requireElement(container.querySelector<HTMLElement>(".game-screen"), "game screen");
  const boardElement = requireElement(container.querySelector<HTMLElement>("[data-chessboard]"), "3D board");
  const boardControls = requireElement(container.querySelector<HTMLElement>("[data-board-controls]"), "accessible board");
  const turnStatus = requireElement(container.querySelector<HTMLElement>("[data-turn-status]"), "turn status");
  const engineStatus = requireElement(container.querySelector<HTMLElement>("[data-engine-status]"), "engine status");
  const interactionHint = requireElement(container.querySelector<HTMLElement>("[data-interaction-hint]"), "interaction hint");
  const boardMessage = requireElement(container.querySelector<HTMLElement>("[data-board-message]"), "board message");
  const undoButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-undo]"));
  const hintButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("[data-hint]"));
  const promotionCard = requireElement(container.querySelector<HTMLElement>("[data-promotion-card]"), "promotion panel");
  const promotionOptions = requireElement(container.querySelector<HTMLElement>("[data-promotion-options]"), "promotion options");
  const resultPanel = requireElement(container.querySelector<HTMLElement>("[data-result]"), "result panel");
  const resultTitle = requireElement(container.querySelector<HTMLElement>("[data-result-title]"), "result title");
  const resultReason = requireElement(container.querySelector<HTMLElement>("[data-result-reason]"), "result reason");
  const moveList = requireElement(container.querySelector<HTMLElement>("[data-move-list]"), "move list");
  const newGameDialog = requireElement(container.querySelector<HTMLDialogElement>("[data-new-game-dialog]"), "new game dialog");
  const modeSelect = requireElement(container.querySelector<HTMLSelectElement>("[data-ng-mode]"), "mode select");
  const sideSelect = requireElement(container.querySelector<HTMLSelectElement>("[data-ng-side]"), "side select");
  const strengthSelect = requireElement(container.querySelector<HTMLSelectElement>("[data-ng-strength]"), "strength select");
  const timeSelect = requireElement(container.querySelector<HTMLSelectElement>("[data-ng-time]"), "time select");
  const strengthNote = requireElement(container.querySelector<HTMLElement>("[data-strength-note]"), "strength note");
  const clockNodes: Record<PieceColor, HTMLElement> = {
    w: requireElement(container.querySelector<HTMLElement>("[data-clock-w]"), "white clock"),
    b: requireElement(container.querySelector<HTMLElement>("[data-clock-b]"), "black clock"),
  };
  const captureNodes: Record<PieceColor, HTMLElement> = {
    w: requireElement(container.querySelector<HTMLElement>("[data-captures-w]"), "white captures"),
    b: requireElement(container.querySelector<HTMLElement>("[data-captures-b]"), "black captures"),
  };
  const roleNodes: Record<PieceColor, HTMLElement> = {
    w: requireElement(container.querySelector<HTMLElement>('[data-player-role="w"]'), "white role"),
    b: requireElement(container.querySelector<HTMLElement>('[data-player-role="b"]'), "black role"),
  };

  for (const id of ["casual", "club", "strong", "master"] as StrengthId[]) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = STRENGTHS[id].label;
    strengthSelect.append(option);
  }
  for (const control of TIME_CONTROLS) {
    const option = document.createElement("option");
    option.value = String(control.seconds);
    option.textContent = control.label;
    timeSelect.append(option);
  }

  const squareButtons = new Map<Square, HTMLButtonElement>();
  for (const rank of ranks) {
    for (const file of files) {
      const square = `${file}${rank}` as Square;
      const button = document.createElement("button");
      button.className = "accessible-square";
      button.type = "button";
      button.dataset.square = square;
      button.textContent = square;
      squareButtons.set(square, button);
      boardControls.append(button);
    }
  }

  const boardView = new ChessBoard3D(boardElement, {
    theme: preferences.theme,
    keepFreeView: preferences.keepFreeView,
    interactive: true,
    autoRotate: false,
    onSquareClick: (square) => handleSquareClick(square),
  });

  const unsubscribe = subscribeToPreferences((next) => {
    boardView.setTheme(next.theme);
    boardView.setKeepFreeView(next.keepFreeView);
  });

  if (mode === "computer" && playerColor === "b") boardView.rotateForNextPlayer();

  const colorName = (color: PieceColor): string => (color === "w" ? "White" : "Black");
  const activeStrength = (): (typeof STRENGTHS)[StrengthId] => STRENGTHS[strength];

  function isGameOver(): boolean {
    return manualResult !== null || chess.isGameOver();
  }

  function isHumanTurn(): boolean {
    return mode === "local" || chess.turn() === playerColor;
  }

  function describeGameState(): string {
    if (manualResult) return manualResult.title;
    if (chess.isCheckmate()) return `Checkmate — ${colorName(chess.turn() === "w" ? "b" : "w")} wins.`;
    if (chess.isStalemate()) return "Draw by stalemate.";
    if (chess.isThreefoldRepetition()) return "Draw by threefold repetition.";
    if (chess.isInsufficientMaterial()) return "Draw by insufficient material.";
    if (chess.isDraw()) return "Draw.";

    const turn = `${colorName(chess.turn())} to move`;
    return chess.isCheck() ? `${turn} — check.` : `${turn}.`;
  }

  function boardPieces(): RenderPiece[] {
    const position = chess.board();
    const pieces: RenderPiece[] = [];
    for (let row = 0; row < ranks.length; row += 1) {
      for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
        const piece = position[row][fileIndex];
        if (!piece) continue;
        pieces.push({
          square: `${files[fileIndex]}${ranks[row]}` as Square,
          type: piece.type,
          color: piece.color,
        });
      }
    }
    return pieces;
  }

  function capturedPieces(): CapturedPiece[] {
    const captured: CapturedPiece[] = [];
    for (const move of chess.history({ verbose: true })) {
      if (!move.captured) continue;
      captured.push({ type: move.captured as PieceType, color: move.color === "w" ? "b" : "w" });
    }
    return captured;
  }

  function checkedKingSquare(): Square | null {
    if (!chess.isCheck()) return null;
    const position = chess.board();
    for (let row = 0; row < ranks.length; row += 1) {
      for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
        const piece = position[row][fileIndex];
        if (piece?.type === "k" && piece.color === chess.turn()) {
          return `${files[fileIndex]}${ranks[row]}` as Square;
        }
      }
    }
    return null;
  }

  function canUndo(): boolean {
    const history = chess.history();
    if (!history.length || resetting || engineThinking || isGameOver()) return false;
    if (mode === "local") return true;
    return history.length >= 2 || engineFailed;
  }

  function renderCaptures(): void {
    const captured = capturedPieces();
    for (const color of ["w", "b"] as const) {
      const taken = captured.filter((piece) => piece.color === color);
      captureNodes[color].textContent = taken.length
        ? taken.map((piece) => pieceGlyphs[`${piece.color}${piece.type}`]).join(" ")
        : "No captures yet";
      captureNodes[color].classList.toggle("is-empty", taken.length === 0);
    }
  }

  function renderMoves(): void {
    const history = chess.history();
    moveList.replaceChildren();
    for (let index = 0; index < history.length; index += 2) {
      const row = document.createElement("li");
      row.className = "move-row";
      const number = document.createElement("span");
      number.className = "move-number";
      number.textContent = `${index / 2 + 1}.`;
      const white = document.createElement("span");
      white.className = "move-san";
      white.textContent = history[index] ?? "";
      const black = document.createElement("span");
      black.className = "move-san";
      black.textContent = history[index + 1] ?? "";
      row.append(number, white, black);
      moveList.append(row);
    }
    if (!history.length) {
      const empty = document.createElement("li");
      empty.className = "move-row move-row--empty";
      empty.textContent = "Moves will appear here.";
      moveList.append(empty);
    }
    moveList.scrollTop = moveList.scrollHeight;
  }

  function renderClocks(): void {
    if (timeControl <= 0) {
      clockNodes.w.textContent = "∞";
      clockNodes.b.textContent = "∞";
      renderClockHighlight();
      return;
    }
    clockNodes.w.textContent = formatClock(whiteMs);
    clockNodes.b.textContent = formatClock(blackMs);
    renderClockHighlight();
  }

  function renderClockHighlight(): void {
    const turn = chess.turn();
    clockNodes.w.classList.toggle("is-active", timeControl > 0 && turn === "w" && !isGameOver());
    clockNodes.b.classList.toggle("is-active", timeControl > 0 && turn === "b" && !isGameOver());
    clockNodes.w.classList.toggle("is-low", timeControl > 0 && whiteMs <= 30_000);
    clockNodes.b.classList.toggle("is-low", timeControl > 0 && blackMs <= 30_000);
  }

  function renderRoles(): void {
    const computerLabel = `${activeStrength().label} computer`;
    if (mode === "computer") {
      roleNodes[playerColor].textContent = "You";
      roleNodes[playerColor === "w" ? "b" : "w"].textContent = computerLabel;
    } else {
      roleNodes.w.textContent = "Player 1";
      roleNodes.b.textContent = "Player 2";
    }
  }

  function renderPromotionOptions(): void {
    promotionCard.hidden = pendingPromotion === null;
    promotionOptions.replaceChildren();
    if (!pendingPromotion) return;
    for (const type of promotionPieces) {
      const button = document.createElement("button");
      button.className = "promotion-piece";
      button.type = "button";
      button.dataset.promotion = type;
      button.setAttribute("aria-label", `Promote to ${pieceNames[type]}`);
      button.textContent = pieceGlyphs[`${chess.turn()}${type}`];
      promotionOptions.append(button);
    }
  }

  function renderResult(): void {
    const finished = isGameOver();
    if (!finished) {
      resultTitle.textContent = "";
      resultReason.textContent = "";
      resultPanel.hidden = true;
      return;
    }
    if (manualResult) {
      resultTitle.textContent = manualResult.title;
      resultReason.textContent = manualResult.reason;
    } else if (chess.isCheckmate()) {
      resultTitle.textContent = `${colorName(chess.turn() === "w" ? "b" : "w")} wins`;
      resultReason.textContent = "Checkmate.";
    } else if (chess.isGameOver()) {
      resultTitle.textContent = "Draw";
      resultReason.textContent = chess.isStalemate()
        ? "Stalemate."
        : chess.isThreefoldRepetition()
          ? "Threefold repetition."
          : chess.isInsufficientMaterial()
            ? "Insufficient material."
            : "The game is drawn.";
    }
    resultPanel.hidden = false;
  }

  function render(positionChanged = false): void {
    if (disposed) return;
    turnStatus.textContent = describeGameState();
    for (const button of undoButtons) button.disabled = !canUndo();
    for (const button of hintButtons) button.disabled = hintBusy || isGameOver() || engineThinking;

    const moveHint = pendingPromotion
      ? "Choose the piece for your pawn promotion."
      : selectedSquare
        ? `Selected ${selectedSquare}. Choose a highlighted square or another piece.`
        : "Select one of your pieces, then choose a highlighted square.";
    interactionHint.textContent = `${moveHint} Previous move squares are blue; a checked king's square is red. Drag to rotate the view.`;

    if (mode === "computer") {
      engineStatus.hidden = false;
      engineStatus.textContent = engineFailed
        ? engineMessage
        : engineThinking
          ? "Stockfish is calculating…"
          : engineReady
            ? `Stockfish 19 Lite · ${activeStrength().label}`
            : "Loading Stockfish…";
    } else {
      engineStatus.hidden = true;
      engineStatus.textContent = "";
    }

    const message = engineFailed
      ? "The engine could not start, so you can keep playing both sides. Start a new game or switch to two-player play."
      : notice;
    boardMessage.hidden = message.length === 0;
    boardMessage.textContent = message;

    if (positionChanged) {
      boardView.setPosition(boardPieces());
      boardView.setCapturedPieces(capturedPieces());
    }
    const legalMoves = selectedSquare ? chess.moves({ square: selectedSquare, verbose: true }) : [];
    boardView.setHighlights(
      selectedSquare,
      legalMoves.map((move) => ({ square: move.to, capture: move.isCapture() })),
      chess.history({ verbose: true }).at(-1) ?? null,
      checkedKingSquare(),
      hint,
    );

    renderCaptures();
    renderMoves();
    renderClocks();
    renderRoles();
    renderPromotionOptions();
    renderResult();
    renderAccessibleBoard();
  }

  function renderAccessibleBoard(): void {
    const blocked =
      resetting || engineThinking || isGameOver() || pendingPromotion !== null || (!isHumanTurn() && !engineFailed);
    for (const [square, button] of squareButtons) {
      const piece = chess.get(square);
      button.setAttribute(
        "aria-label",
        piece ? `${square}, ${colorName(piece.color)} ${pieceNames[piece.type]}` : `${square}, empty`,
      );
      button.setAttribute("aria-pressed", String(selectedSquare === square));
      button.textContent = piece ? `${pieceGlyphs[`${piece.color}${piece.type}`]} ${square}` : square;
      button.disabled = blocked;
    }
  }

  /* ------------------------------------------------------------- persistence */

  function persist(): void {
    if (disposed) return;
    if (isGameOver()) {
      clearGame();
      return;
    }
    saveGame({
      fen: chess.fen(),
      mode,
      playerColor,
      strength,
      timeControl,
      whiteMs,
      blackMs,
      moveStartedAt: clockRunning ? Date.now() : null,
      savedAt: Date.now(),
    });
  }

  /* ------------------------------------------------------------------ engine */

  function ensureEngine(): StockfishEngine | null {
    if (engine) return engine;
    try {
      engine = new StockfishEngine();
      engineMessage = "";
      engine.ready().then(
        () => {
          if (disposed) return;
          engineReady = true;
          render();
          void maybeEngineMove();
        },
        (error: unknown) => {
          if (disposed) return;
          engineFailed = true;
          engineMessage = error instanceof Error ? error.message : "Stockfish could not be loaded.";
          render();
        },
      );
    } catch {
      engineFailed = true;
      engineMessage = "The bundled Stockfish worker could not be started.";
    }
    return engine;
  }

  async function maybeEngineMove(): Promise<void> {
    if (
      disposed ||
      mode !== "computer" ||
      resetting ||
      engineThinking ||
      isGameOver() ||
      isHumanTurn()
    ) {
      return;
    }
    const activeEngine = ensureEngine();
    if (!activeEngine || engineFailed) return;

    const token = generation;
    engineThinking = true;
    render();
    try {
      const profile = activeStrength();
      const move = await activeEngine.search(chess.fen(), profile.depth, profile.skill);
      if (disposed || token !== generation) return;
      engineThinking = false;
      if (resetting) {
        render();
        return;
      }
      if (!move) {
        if (!isGameOver()) {
          engineFailed = true;
          engineMessage = "Stockfish did not return a legal move. You can keep playing both sides.";
        }
        render();
        return;
      }
      chess.move(move);
      selectedSquare = null;
      pendingPromotion = null;
      hint = null;
      notice = "";
      clockRunning = timeControl > 0 && !isGameOver();
      lastTick = performance.now();
      render(true);
      persist();
    } catch (error) {
      if (disposed || token !== generation) return;
      engineThinking = false;
      if (resetting) {
        render();
        return;
      }
      engineFailed = true;
      engineMessage = error instanceof Error ? error.message : "Stockfish could not calculate a move.";
      render();
    }
  }

  async function showHint(): Promise<void> {
    if (hintBusy || isGameOver() || disposed) return;
    hintBusy = true;
    render();
    try {
      if (!hintEngine) hintEngine = new StockfishEngine();
      await hintEngine.ready();
      const move = await hintEngine.search(chess.fen(), 12);
      if (disposed) return;
      if (move) {
        hint = { from: move.from, to: move.to };
        if (hintTimer) window.clearTimeout(hintTimer);
        hintTimer = window.setTimeout(() => {
          hint = null;
          render();
        }, 5000);
      }
    } catch {
      if (disposed) return;
      notice = "A hint is not available right now. Check that the engine files loaded and try again.";
    } finally {
      hintBusy = false;
      render();
    }
  }

  /* -------------------------------------------------------------- game rules */

  function startNewGame(): void {
    const nextMode = modeSelect.value === "local" ? "local" : "computer";
    const sideValue = sideSelect.value;
    const nextColor: PlayerColor =
      sideValue === "r" ? (Math.random() < 0.5 ? "w" : "b") : sideValue === "b" ? "b" : "w";
    const nextStrength = (strengthSelect.value as StrengthId) ?? "club";
    const nextTime = Number(timeSelect.value) || 0;

    mode = nextMode;
    playerColor = nextColor;
    strength = nextStrength;
    timeControl = nextTime;
    updatePreferences({
      mode: nextMode,
      playerColor: nextColor,
      strength: nextStrength,
      timeControl: nextTime,
    });

    generation += 1;
    chess = new Chess();
    selectedSquare = null;
    pendingPromotion = null;
    hint = null;
    notice = "";
    manualResult = null;
    engineThinking = false;
    engine?.dispose();
    engine = null;
    engineFailed = false;
    engineMessage = "";
    engineReady = mode === "local";
    whiteMs = timeControl > 0 ? timeControl * 1000 : 0;
    blackMs = whiteMs;
    clockRunning = false;
    lastTick = performance.now();
    hintBusy = false;

    boardView.resetPlayerView();
    if (mode === "computer" && playerColor === "b") boardView.rotateForNextPlayer();

    render(true);
    persist();
    if (mode === "computer") {
      ensureEngine();
      void maybeEngineMove();
    }
  }

  function commitMove(from: Square, to: Square, promotion?: PromotionPiece): void {
    chess.move({ from, to, ...(promotion ? { promotion } : {}) });
    selectedSquare = null;
    pendingPromotion = null;
    hint = null;
    if (mode === "local" && getPreferences().rotateLocalBoard) boardView.rotateForNextPlayer();
    clockRunning = timeControl > 0 && !isGameOver();
    lastTick = performance.now();
    notice = "";
    render(true);
    persist();
    if (mode === "computer" && !isGameOver()) void maybeEngineMove();
  }

  function handleSquareClick(square: Square): void {
    if (disposed || resetting || isGameOver() || pendingPromotion || engineThinking) return;
    if (!isHumanTurn() && !engineFailed) return;

    if (selectedSquare) {
      const move = chess
        .moves({ square: selectedSquare, verbose: true })
        .find((candidate) => candidate.to === square);
      if (move) {
        if (move.promotion) {
          pendingPromotion = { from: selectedSquare, to: square };
          render();
        } else {
          commitMove(selectedSquare, square);
        }
        return;
      }
    }

    const piece = chess.get(square);
    selectedSquare = piece?.color === chess.turn() ? square : null;
    render();
  }

  function undoTurn(): void {
    if (!canUndo()) return;
    const history = chess.history({ verbose: true });
    if (mode === "local") {
      chess.undo();
    } else if (history.length >= 2) {
      chess.undo();
      chess.undo();
    } else {
      chess.undo();
    }
    manualResult = null;
    selectedSquare = null;
    pendingPromotion = null;
    hint = null;
    clockRunning = timeControl > 0 && chess.history().length > 0;
    lastTick = performance.now();
    render(true);
    persist();
    if (mode === "computer" && !isGameOver()) void maybeEngineMove();
  }

  function resign(): void {
    if (isGameOver()) return;
    const loser: PlayerColor = mode === "local" ? chess.turn() : playerColor;
    manualResult = {
      title: `${colorName(loser === "w" ? "b" : "w")} wins`,
      reason: `${colorName(loser)} resigned.`,
    };
    clockRunning = false;
    render();
    persist();
  }

  function flipBoard(): void {
    boardView.rotateForNextPlayer();
  }

  /* ------------------------------------------------------------------ clocks */

  const clockTimer = window.setInterval(() => {
    if (disposed || timeControl <= 0 || !clockRunning || isGameOver()) {
      lastTick = performance.now();
      return;
    }
    const now = performance.now();
    const elapsed = Math.max(0, now - lastTick);
    lastTick = now;
    if (chess.turn() === "w") whiteMs = Math.max(0, whiteMs - elapsed);
    else blackMs = Math.max(0, blackMs - elapsed);

    if (whiteMs <= 0 || blackMs <= 0) {
      const loser: PlayerColor = whiteMs <= 0 ? "w" : "b";
      manualResult = {
        title: `${colorName(loser === "w" ? "b" : "w")} wins`,
        reason: `${colorName(loser)} ran out of time.`,
      };
      clockRunning = false;
      clearGame();
      render();
      return;
    }
    renderClocks();
  }, 250);

  /* ------------------------------------------------------------------ events */

  function openNewGameDialog(): void {
    modeSelect.value = mode;
    sideSelect.value = playerColor;
    sideSelect.disabled = mode === "local";
    strengthSelect.value = strength;
    timeSelect.value = String(timeControl);
    strengthSelect.disabled = mode === "local";
    strengthNote.textContent = STRENGTHS[strength].blurb;
    if (!newGameDialog.open) newGameDialog.showModal();
  }

  gameScreen.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest("[data-new-game], [data-undo], [data-hint], [data-resign], [data-flip]")) {
      target.closest<HTMLDetailsElement>("details.game-menu")?.removeAttribute("open");
    }

    if (target.closest("[data-new-game]")) {
      openNewGameDialog();
      return;
    }
    if (target.closest("[data-undo]")) {
      undoTurn();
      return;
    }
    if (target.closest("[data-hint]")) {
      void showHint();
      return;
    }
    if (target.closest("[data-resign]")) {
      resign();
      return;
    }
    if (target.closest("[data-flip]")) {
      flipBoard();
      return;
    }

    const accessibleSquare = target.closest<HTMLButtonElement>("button[data-square]");
    const square = accessibleSquare?.dataset.square;
    if (square) {
      handleSquareClick(square as Square);
      return;
    }

    const promotionButton = target.closest<HTMLButtonElement>("[data-promotion]");
    const promotion = promotionButton?.dataset.promotion as PromotionPiece | undefined;
    if (pendingPromotion && promotion && promotionPieces.includes(promotion)) {
      commitMove(pendingPromotion.from, pendingPromotion.to, promotion);
    }
  });

  modeSelect.addEventListener("change", () => {
    const local = modeSelect.value === "local";
    sideSelect.disabled = local;
    strengthSelect.disabled = local;
  });

  strengthSelect.addEventListener("change", () => {
    const value = strengthSelect.value as StrengthId;
    strengthNote.textContent = STRENGTHS[value].blurb;
  });

  requireElement(container.querySelector<HTMLButtonElement>("[data-close-new-game]"), "close new game").addEventListener(
    "click",
    () => newGameDialog.close("cancel"),
  );

  requireElement(container.querySelector<HTMLButtonElement>("[data-start-game]"), "start game").addEventListener(
    "click",
    () => {
      newGameDialog.close("start");
      startNewGame();
    },
  );

  render(true);
  if (mode === "computer") {
    ensureEngine();
    void maybeEngineMove();
  }

  return () => {
    if (disposed) return;
    persist();
    disposed = true;
    window.clearInterval(clockTimer);
    window.clearTimeout(hintTimer);
    unsubscribe();
    engine?.dispose();
    hintEngine?.dispose();
    boardView.dispose();
    container.replaceChildren();
  };
}
