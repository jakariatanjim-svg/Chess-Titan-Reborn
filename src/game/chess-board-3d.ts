import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Square } from "chess.js";
import { THEMES, type BoardTheme, type SurfaceStyle } from "./themes";
import { pieceTemplate, type PieceType } from "./piece-geometry";

export type PieceColor = "w" | "b";

export interface RenderPiece {
  square: Square;
  type: PieceType;
  color: PieceColor;
}

export interface CapturedPiece {
  type: PieceType;
  color: PieceColor;
}

export interface HighlightedMove {
  square: Square;
  capture: boolean;
}

export interface BoardHint {
  from: Square;
  to: Square;
}

export interface ChessBoardOptions {
  theme: BoardTheme;
  keepFreeView: boolean;
  interactive: boolean;
  autoRotate: boolean;
  onSquareClick?: (square: Square) => void;
}

const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

const TILE = 0.972;
const TILE_HEIGHT = 0.14;
const TILE_TOP = 0.275;
const BOARD_HALF = 4;

function squareCoordinates(square: Square): { x: number; z: number } {
  const fileIndex = square.charCodeAt(0) - "a".charCodeAt(0);
  const rank = Number(square[1]);
  return { x: fileIndex - 3.5, z: 3.5 - (rank - 1) };
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
      if ("geometry" in object && object.geometry instanceof THREE.BufferGeometry) {
        object.geometry.dispose();
      }
      const material = object.material;
      const materials = Array.isArray(material) ? material : [material];
      for (const entry of materials) {
        if (!(entry instanceof THREE.Material)) continue;
        if ("map" in entry && entry.map instanceof THREE.Texture) entry.map.dispose();
        entry.dispose();
      }
    }
  });
  root.clear();
}

export class ChessBoard3D {
  private readonly container: HTMLElement;
  private readonly interactive: boolean;
  private readonly autoRotate: boolean;
  private readonly onSquareClick: ((square: Square) => void) | null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private readonly hemisphere: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;

  private readonly worldRoot = new THREE.Group();
  private readonly pieceRoot = new THREE.Group();
  private readonly shadowRoot = new THREE.Group();
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private shadowTexture: THREE.CanvasTexture | null = null;
  private shadowMaterial: THREE.MeshBasicMaterial | null = null;
  private readonly capturedRoot = new THREE.Group();
  private readonly highlightRoot = new THREE.Group();

  private readonly tileMeshes = new Map<Square, THREE.Mesh>();
  private readonly initialCameraPosition = new THREE.Vector3(0, 12.6, 10.6);
  private readonly defaultCameraPosition = new THREE.Vector3();
  private readonly horizontalFrameWidth = 12.8;

  private theme: BoardTheme;
  private keepFreeView: boolean;
  private pieces: RenderPiece[] = [];
  private captured: CapturedPiece[] = [];
  private selectedSquare: Square | null = null;
  private highlightedMoves: HighlightedMove[] = [];
  private lastMove: { from: Square; to: Square } | null = null;
  private checkedKingSquare: Square | null = null;
  private hint: BoardHint | null = null;

  private pointerStart: THREE.Vector2 | null = null;
  private pointerDragged = false;
  private freeViewActive = false;
  private cameraAnimating = false;
  private loopActive = false;
  private loopFrame = 0;
  private stopTimer = 0;
  private cameraFrame = 0;
  private disposed = false;

  constructor(container: HTMLElement, options: ChessBoardOptions) {
    this.container = container;
    this.theme = options.theme;
    this.keepFreeView = options.keepFreeView;
    this.interactive = options.interactive;
    this.autoRotate = options.autoRotate;
    this.onSquareClick = options.onSquareClick ?? null;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute("aria-hidden", "true");

    this.scene = new THREE.Scene();
    this.buildEnvironment();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
    this.camera.position.copy(this.initialCameraPosition);
    this.camera.lookAt(0, 0.1, 0);

    this.hemisphere = new THREE.HemisphereLight("#ffffff", "#101010", 1.6);
    this.scene.add(this.hemisphere);

    this.keyLight = new THREE.DirectionalLight("#ffffff", 3.2);
    this.keyLight.position.set(5.5, 11, 6.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -8;
    this.keyLight.shadow.camera.right = 8;
    this.keyLight.shadow.camera.top = 8;
    this.keyLight.shadow.camera.bottom = -8;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.radius = 2;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight("#ffffff", 1.2);
    this.fillLight.position.set(-7, 5.5, -4.5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight("#ffffff", 1.1);
    this.rimLight.position.set(0, 6.5, -9);
    this.scene.add(this.rimLight);

    this.scene.add(
      this.worldRoot,
      this.shadowRoot,
      this.pieceRoot,
      this.capturedRoot,
      this.highlightRoot,
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.1, 0.1);
    this.defaultCameraPosition.copy(this.initialCameraPosition);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = 1.34;
    this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE;
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = THREE.TOUCH.ROTATE;
    this.controls.touches.TWO = THREE.TOUCH.ROTATE;
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 0.55;
    this.controls.enabled = true;

    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.handlePointerCancel);
    this.renderer.domElement.addEventListener("contextmenu", this.handleContextMenu);

    this.container.replaceChildren(this.renderer.domElement);
    this.renderer.domElement.style.cursor = this.autoRotate ? "grab" : "default";

    this.rebuildWorld();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    if (this.autoRotate) this.startLoop();
  }

  /** Rebuilds every material, light and piece so the finish changes instantly. */
  setTheme(theme: BoardTheme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.rebuildWorld();
    this.renderPieces();
    this.renderCaptured();
    this.renderHighlights();
    this.renderFrame();
  }

  setKeepFreeView(keep: boolean): void {
    this.keepFreeView = keep;
    if (!keep && this.freeViewActive) this.resetView();
  }

  setPosition(pieces: RenderPiece[]): void {
    this.pieces = pieces.map((piece) => ({ ...piece }));
    this.renderPieces();
    this.renderFrame();
  }

  setCapturedPieces(captured: CapturedPiece[]): void {
    this.captured = captured.map((piece) => ({ ...piece }));
    this.renderCaptured();
    this.renderFrame();
  }

  setHighlights(
    selectedSquare: Square | null,
    moves: HighlightedMove[],
    lastMove: { from: Square; to: Square } | null,
    checkedKingSquare: Square | null,
    hint: BoardHint | null,
  ): void {
    this.selectedSquare = selectedSquare;
    this.highlightedMoves = moves.map((move) => ({ ...move }));
    this.lastMove = lastMove ? { ...lastMove } : null;
    this.checkedKingSquare = checkedKingSquare;
    this.hint = hint ? { ...hint } : null;
    this.renderHighlights();
    this.renderFrame();
  }

  rotateForNextPlayer(): void {
    const target = this.controls.target.clone();
    const halfTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    const defaultOffset = this.defaultCameraPosition.clone().sub(target).applyQuaternion(halfTurn);
    this.defaultCameraPosition.copy(target).add(defaultOffset);

    const destination = this.defaultCameraPosition.clone();
    if (this.keepFreeView && this.freeViewActive) {
      const freeOffset = this.camera.position.clone().sub(target).applyQuaternion(halfTurn);
      destination.copy(target).add(freeOffset);
    } else {
      this.freeViewActive = false;
    }
    this.animateCameraTo(destination);
  }

  resetView(): void {
    this.freeViewActive = false;
    this.animateCameraTo(this.defaultCameraPosition);
  }

  resetPlayerView(): void {
    this.freeViewActive = false;
    this.defaultCameraPosition.copy(this.initialCameraPosition);
    this.animateCameraTo(this.defaultCameraPosition);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    window.clearTimeout(this.stopTimer);
    if (this.cameraFrame) cancelAnimationFrame(this.cameraFrame);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.removeEventListener("pointerup", this.handlePointerUp);
    this.renderer.domElement.removeEventListener("pointercancel", this.handlePointerCancel);
    this.renderer.domElement.removeEventListener("contextmenu", this.handleContextMenu);
    disposeTree(this.worldRoot);
    disposeTree(this.pieceRoot);
    disposeTree(this.capturedRoot);
    disposeTree(this.highlightRoot);
    this.shadowRoot.clear();
    this.shadowMaterial?.dispose();
    this.shadowMaterial = null;
    this.shadowTexture?.dispose();
    this.shadowTexture = null;
    this.scene.environment = null;
    this.environmentTarget?.dispose();
    this.environmentTarget = null;
    this.renderer.dispose();
    this.container.replaceChildren();
  }

  /* ------------------------------------------------------------------ world */

  private rebuildWorld(): void {
    disposeTree(this.worldRoot);
    this.tileMeshes.clear();
    this.refreshPieceMaterials();

    const spec = THEMES[this.theme];
    this.scene.background = new THREE.Color(spec.background);
    this.scene.environmentIntensity = spec.environmentIntensity;
    this.renderer.toneMappingExposure = spec.exposure;

    this.hemisphere.color.set(spec.ambient.sky);
    this.hemisphere.groundColor.set(spec.ambient.ground);
    this.hemisphere.intensity = spec.ambient.intensity;
    this.keyLight.color.set(spec.keyLight.color);
    this.keyLight.intensity = spec.keyLight.intensity;
    this.fillLight.color.set(spec.fillLight.color);
    this.fillLight.intensity = spec.fillLight.intensity;
    this.rimLight.color.set(spec.rimLight.color);
    this.rimLight.intensity = spec.rimLight.intensity;

    const groundMaterial = this.surfaceMaterial(spec.ground);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.66;
    ground.receiveShadow = true;
    this.worldRoot.add(ground);

    const stageMaterial = this.surfaceMaterial(spec.stage);
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.1, 0.16, 96), stageMaterial);
    stage.position.y = -0.58;
    stage.receiveShadow = true;
    this.worldRoot.add(stage);

    const frameMaterial = this.surfaceMaterial(spec.frame);
    const trimMaterial = this.surfaceMaterial(spec.trim);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.34, 9.4), frameMaterial);
    plinth.position.y = -0.36;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.worldRoot.add(plinth);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(9, 0.34, 9), frameMaterial);
    frame.position.y = -0.02;
    frame.castShadow = true;
    frame.receiveShadow = true;
    this.worldRoot.add(frame);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(8.14, 0.12, 8.14),
      this.surfaceMaterial(spec.seam.intensity > 0
        ? { ...spec.frame, color: spec.seam.color, emissive: spec.seam.color, emissiveIntensity: spec.seam.intensity, metalness: 0.4, roughness: 0.4 }
        : spec.frame),
    );
    // Sits just under the tiles so the gap reads as a glowing seam.
    deck.position.y = 0.2;
    deck.receiveShadow = true;
    this.worldRoot.add(deck);

    for (const axis of ["north", "south", "east", "west"] as const) {
      const horizontal = axis === "north" || axis === "south";
      const rail = new THREE.Mesh(
        horizontal
          ? new THREE.BoxGeometry(9.02, 0.055, 0.16)
          : new THREE.BoxGeometry(0.16, 0.055, 9.02),
        trimMaterial,
      );
      const offset = 4.43;
      rail.position.set(
        horizontal ? 0 : axis === "east" ? offset : -offset,
        0.17,
        horizontal ? (axis === "south" ? offset : -offset) : 0,
      );
      rail.castShadow = true;
      this.worldRoot.add(rail);
    }

    this.buildFrameOrnaments(frameMaterial, trimMaterial);

    for (let rank = 8; rank >= 1; rank -= 1) {
      for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
        const square = `${files[fileIndex]}${rank}` as Square;
        const isDark = (rank + fileIndex) % 2 === 1;
        const material = this.tileMaterial(isDark, spec);
        const tile = new THREE.Mesh(new THREE.BoxGeometry(TILE, TILE_HEIGHT, TILE), material);
        const position = squareCoordinates(square);
        tile.position.set(position.x, TILE_TOP - TILE_HEIGHT / 2, position.z);
        tile.castShadow = true;
        tile.receiveShadow = true;
        tile.userData.square = square;
        this.tileMeshes.set(square, tile);
        this.worldRoot.add(tile);
      }
    }

    this.buildTrays(frameMaterial);
    this.buildLabels(spec.label);
  }

  /** Thin gilt inlay lines and the diamond corner studs from the reference board. */
  private buildFrameOrnaments(frameMaterial: THREE.Material, trimMaterial: THREE.Material): void {
    const inlay = (width: number, depth: number, x: number, z: number, y: number): THREE.Mesh => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.018, depth), trimMaterial);
      bar.position.set(x, y, z);
      bar.receiveShadow = true;
      return bar;
    };

    const inner = 4.27;
    const innerLength = inner * 2 + 0.02;
    for (const side of [-1, 1]) {
      this.worldRoot.add(inlay(innerLength, 0.017, 0, side * inner, 0.168));
      this.worldRoot.add(inlay(0.017, innerLength, side * inner, 0, 0.168));
    }

    const outer = 4.69;
    for (const side of [-1, 1]) {
      this.worldRoot.add(inlay(9.34, 0.022, 0, side * outer, -0.176));
      this.worldRoot.add(inlay(0.022, 9.34, side * outer, 0, -0.176));
    }

    const stud = 4.3;
    for (const x of [-stud, stud]) {
      for (const z of [-stud, stud]) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.028, 0.5), frameMaterial);
        plate.position.set(x, 0.166, z);
        plate.receiveShadow = true;
        this.worldRoot.add(plate);

        const diamond = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.036, 0.29), trimMaterial);
        diamond.position.set(x, 0.19, z);
        diamond.rotation.y = Math.PI / 4;
        diamond.castShadow = true;
        this.worldRoot.add(diamond);

        const pip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.12), frameMaterial);
        pip.position.set(x, 0.208, z);
        pip.rotation.y = Math.PI / 4;
        this.worldRoot.add(pip);
      }
    }
  }

  private buildTrays(frameMaterial: THREE.Material): void {
    for (const side of [-1, 1]) {
      const centerX = side * 5.06;
      const tray = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.58, 8.3), frameMaterial);
      tray.position.set(centerX, -0.24, 0);
      tray.castShadow = true;
      tray.receiveShadow = true;
      this.worldRoot.add(tray);

      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 8.2), frameMaterial);
      lip.position.set(centerX, 0.055, 0);
      lip.receiveShadow = true;
      this.worldRoot.add(lip);
    }
  }

  private buildLabels(color: string): void {
    const entries = [
      ...files.map((file, index) => ({ text: file.toUpperCase(), x: index - 3.5, z: 4.32 })),
      ...Array.from({ length: 8 }, (_, index) => ({ text: String(index + 1), x: 4.32, z: 3.5 - index })),
    ];

    for (const entry of entries) {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 128;
      const context = canvas.getContext("2d");
      if (!context) continue;
      context.clearRect(0, 0, 128, 128);
      context.fillStyle = "#ffffff";
      context.font = "700 62px 'Segoe UI', system-ui, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(entry.text, 64, 68);

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.SpriteMaterial({
        map: texture,
        color,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(entry.x, 0.2, entry.z);
      sprite.scale.set(0.3, 0.3, 1);
      this.worldRoot.add(sprite);
    }
  }

  private surfaceMaterial(style: SurfaceStyle): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({
      color: style.color,
      metalness: style.metalness,
      roughness: style.roughness,
      clearcoat: style.clearcoat,
      clearcoatRoughness: style.clearcoatRoughness,
      envMapIntensity: style.envMapIntensity,
      transparent: style.transparent,
      opacity: style.opacity,
      emissive: style.emissive,
      emissiveIntensity: style.emissiveIntensity,
      iridescence: style.iridescence,
      side: style.transparent ? THREE.DoubleSide : THREE.FrontSide,
    });
  }

  private tileMaterial(isDark: boolean, spec = THEMES[this.theme]): THREE.MeshPhysicalMaterial {
    const style = isDark ? spec.darkTile : spec.lightTile;
    const material = this.surfaceMaterial(style);
    if (spec.tilePattern !== "solid") {
      const map = this.createStoneTexture(style.color, isDark, spec.tilePattern === "glass");
      if (map) {
        material.map = map;
        material.color.set("#ffffff");
      }
    }
    return material;
  }

  private createStoneTexture(baseColor: string, isDark: boolean, glass: boolean): THREE.CanvasTexture | null {
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return null;

    context.fillStyle = baseColor;
    context.fillRect(0, 0, size, size);

    const wash = context.createLinearGradient(0, 0, size, size);
    wash.addColorStop(0, isDark ? "rgba(190, 218, 201, 0.12)" : "rgba(255, 252, 241, 0.45)");
    wash.addColorStop(0.5, isDark ? "rgba(10, 26, 24, 0.14)" : "rgba(119, 94, 71, 0.07)");
    wash.addColorStop(1, isDark ? "rgba(4, 14, 13, 0.26)" : "rgba(255, 255, 255, 0.14)");
    context.fillStyle = wash;
    context.fillRect(0, 0, size, size);

    let seed = isDark ? 7283 : 1949;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    // Soft mineral mottling gives the marble its cloudy depth.
    for (let index = 0; index < 16; index += 1) {
      const radius = 40 + random() * 120;
      const centerX = random() * size;
      const centerY = random() * size;
      const cloud = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
      const alpha = 0.05 + random() * 0.07;
      cloud.addColorStop(0, isDark ? `rgba(214, 232, 219, ${alpha})` : `rgba(255, 251, 238, ${alpha * 1.4})`);
      cloud.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = cloud;
      context.beginPath();
      context.arc(centerX, centerY, radius, 0, Math.PI * 2);
      context.fill();
    }

    const veins = glass ? 5 : 9;
    for (let index = 0; index < veins; index += 1) {
      const startX = random() * size;
      const drift = (random() - 0.5) * size * 0.7;
      const middleX = startX + drift;
      const endX = startX + drift * 0.55 + (random() - 0.5) * 100;
      const width = 2 + random() * (glass ? 4 : 7);
      context.beginPath();
      context.moveTo(startX, -40);
      context.bezierCurveTo(startX - drift * 0.18, size * 0.28, middleX + drift * 0.22, size * 0.67, endX, size + 40);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = width;
      context.strokeStyle = isDark ? "rgba(8, 24, 21, 0.34)" : "rgba(100, 78, 63, 0.2)";
      context.stroke();
      context.lineWidth = Math.max(1, width * 0.24);
      context.strokeStyle = glass
        ? "rgba(232, 252, 255, 0.72)"
        : isDark
          ? "rgba(173, 205, 181, 0.34)"
          : "rgba(255, 250, 237, 0.78)";
      context.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
    return texture;
  }

  /* ----------------------------------------------------------------- pieces */

  private pieceMaterial(role: string, color: PieceColor): THREE.Material {
    if (role === "accent") return this.materialCache.accent;
    return color === "w" ? this.materialCache.white : this.materialCache.black;
  }

  private readonly materialCache: {
    white: THREE.MeshPhysicalMaterial;
    black: THREE.MeshPhysicalMaterial;
    accent: THREE.MeshPhysicalMaterial;
  } = {
    white: new THREE.MeshPhysicalMaterial(),
    black: new THREE.MeshPhysicalMaterial(),
    accent: new THREE.MeshPhysicalMaterial(),
  };

  private refreshPieceMaterials(): void {
    const spec = THEMES[this.theme];
    this.applySurface(this.materialCache.white, spec.whitePiece);
    this.applySurface(this.materialCache.black, spec.blackPiece);
    this.applySurface(this.materialCache.accent, spec.accentPiece);
  }

  private applySurface(material: THREE.MeshPhysicalMaterial, style: SurfaceStyle): void {
    material.color.set(style.color);
    material.metalness = style.metalness;
    material.roughness = style.roughness;
    material.clearcoat = style.clearcoat;
    material.clearcoatRoughness = style.clearcoatRoughness;
    material.envMapIntensity = style.envMapIntensity;
    material.transparent = style.transparent;
    material.opacity = style.opacity;
    material.emissive.set(style.emissive);
    material.emissiveIntensity = style.emissiveIntensity;
    material.iridescence = style.iridescence;
    material.needsUpdate = true;
  }

  private createPieceModel(type: PieceType, color: PieceColor): THREE.Group {
    const model = pieceTemplate(type).clone(true);
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.material = this.pieceMaterial(String(object.userData.role ?? "body"), color);
      object.castShadow = true;
      object.receiveShadow = true;
    });
    // Knight heads are sculpted facing +x; turn them toward the opponent.
    if (type === "n") model.rotation.y = color === "w" ? Math.PI / 2 : -Math.PI / 2;
    return model;
  }

  private renderPieces(): void {
    this.pieceRoot.clear();
    this.renderShadows();
    for (const piece of this.pieces) {
      const model = this.createPieceModel(piece.type, piece.color);
      const position = squareCoordinates(piece.square);
      model.position.set(position.x, TILE_TOP, position.z);
      this.pieceRoot.add(model);
    }
  }

  private renderCaptured(): void {
    this.capturedRoot.clear();
    this.renderShadows();
    const byColor: Record<PieceColor, CapturedPiece[]> = { w: [], b: [] };
    for (const piece of this.captured) byColor[piece.color].push(piece);

    for (const color of ["w", "b"] as const) {
      const side = color === "w" ? 1 : -1;
      for (const [index, piece] of byColor[color].entries()) {
        const column = Math.floor(index / 9);
        const row = index % 9;
        const model = this.createPieceModel(piece.type, piece.color);
        model.scale.setScalar(0.44);
        model.position.set(side * (5.02 + column * 0.36), 0.075, 3.35 - row * 0.86);
        this.capturedRoot.add(model);
      }
    }
  }

  private renderHighlights(): void {
    disposeTree(this.highlightRoot);

    const spec = THEMES[this.theme];
    const accent = spec.trim.color;
    const moveBlue = "#2f8dff";
    const hintGreen = "#4be08b";

    if (this.lastMove) {
      this.addSquareTint(this.lastMove.from, moveBlue, 0.18);
      this.addSquareTint(this.lastMove.to, moveBlue, 0.18);
      this.addSquareOutline(this.lastMove.from, "#7bb6ff", 0.026);
      this.addSquareOutline(this.lastMove.to, "#7bb6ff", 0.026);
    }

    if (this.checkedKingSquare) {
      this.addSquareTint(this.checkedKingSquare, "#ed273b", 0.52);
      this.addSquareOutline(this.checkedKingSquare, "#ff5162", 0.05);
    }

    if (this.hint) {
      this.addSquareTint(this.hint.from, hintGreen, 0.35);
      this.addSquareTint(this.hint.to, hintGreen, 0.42);
      this.addSquareOutline(this.hint.from, hintGreen, 0.035);
      this.addSquareOutline(this.hint.to, hintGreen, 0.035);
    }

    if (this.selectedSquare) {
      this.addSquareTint(this.selectedSquare, accent, 0.34);
      this.addSquareOutline(this.selectedSquare, accent, 0.032);
    }

    // Chess Titans marks playable squares with arrows in the four corners of the
    // square; a lone dot in the middle was never part of that language.
    const arrow = new THREE.Shape();
    arrow.moveTo(0.108, 0);
    arrow.lineTo(0.01, 0.074);
    arrow.lineTo(0.01, 0.031);
    arrow.lineTo(-0.086, 0.031);
    arrow.lineTo(-0.086, -0.031);
    arrow.lineTo(0.01, -0.031);
    arrow.lineTo(0.01, -0.074);
    arrow.closePath();
    const arrowGeometry = new THREE.ShapeGeometry(arrow);

    const moveColor = new THREE.Color(spec.trim.color).lerp(new THREE.Color("#6f4708"), 0.42);
    const captureColor = new THREE.Color("#e4522f");

    for (const move of this.highlightedMoves) {
      const { x, z } = squareCoordinates(move.square);
      if (move.capture) {
        this.addSquareTint(move.square, "#c23a26", 0.26);
        this.addSquareOutline(move.square, "#ff8d6b", 0.036);
      }
      const material = new THREE.MeshBasicMaterial({
        color: move.capture ? captureColor : moveColor,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const holder = new THREE.Group();
          holder.position.set(x + sx * 0.302, TILE_TOP + 0.011, z + sz * 0.302);
          holder.rotation.y = Math.atan2(sz, -sx);
          const tip = new THREE.Mesh(arrowGeometry, material);
          tip.rotation.x = -Math.PI / 2;
          tip.renderOrder = 3;
          holder.add(tip);
          this.highlightRoot.add(holder);
        }
      }
    }
  }

  private addSquareTint(square: Square, color: string, opacity: number): void {
    const position = squareCoordinates(square);
    const tint = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE * 0.98, TILE * 0.98),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    tint.rotation.x = -Math.PI / 2;
    tint.position.set(position.x, TILE_TOP + 0.002, position.z);
    tint.renderOrder = 1;
    this.highlightRoot.add(tint);
  }

  private addSquareOutline(square: Square, color: string, thickness: number): void {
    const { x, z } = squareCoordinates(square);
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const half = TILE * 0.49;
    const y = TILE_TOP + 0.012;
    const bars = [
      { geometry: new THREE.BoxGeometry(TILE * 0.98, 0.014, thickness), position: [x, y, z - half] as const },
      { geometry: new THREE.BoxGeometry(TILE * 0.98, 0.014, thickness), position: [x, y, z + half] as const },
      { geometry: new THREE.BoxGeometry(thickness, 0.014, TILE * 0.98), position: [x - half, y, z] as const },
      { geometry: new THREE.BoxGeometry(thickness, 0.014, TILE * 0.98), position: [x + half, y, z] as const },
    ];
    for (const bar of bars) {
      const mesh = new THREE.Mesh(bar.geometry, material);
      mesh.position.set(bar.position[0], bar.position[1], bar.position[2]);
      mesh.renderOrder = 2;
      this.highlightRoot.add(mesh);
    }
  }

  /* ------------------------------------------------------------------ stage */

  /** Neutral studio with soft boxes, so every curve gets a real reflection. */
  private buildEnvironment(): void {
    const generator = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget?.dispose();
    this.environmentTarget = generator.fromScene(room, 0.035);
    this.scene.environment = this.environmentTarget.texture;
    room.dispose();
    generator.dispose();
  }

  /** Soft contact darkness under each piece; without it the models float. */
  private renderShadows(): void {
    this.shadowRoot.clear();
    if (!this.shadowMaterial) {
      const size = 128;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context) return;
      const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, "rgba(0, 0, 0, 0.62)");
      gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.34)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, size, size);
      this.shadowTexture = new THREE.CanvasTexture(canvas);
      this.shadowMaterial = new THREE.MeshBasicMaterial({
        map: this.shadowTexture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
    }

    for (const piece of this.pieces) {
      const { x, z } = squareCoordinates(piece.square);
      this.shadowRoot.add(this.contactShadow(x, z, 1.0));
    }
    const byColor: Record<PieceColor, CapturedPiece[]> = { w: [], b: [] };
    for (const piece of this.captured) byColor[piece.color].push(piece);
    for (const color of ["w", "b"] as const) {
      const side = color === "w" ? 1 : -1;
      for (const index of byColor[color].keys()) {
        const column = Math.floor(index / 9);
        const row = index % 9;
        this.shadowRoot.add(
          this.contactShadow(side * (5.02 + column * 0.36), 3.35 - row * 0.86, 0.46),
        );
      }
    }
  }

  private contactShadow(x: number, z: number, size: number): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), this.shadowMaterial!);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, TILE_TOP + 0.004, z);
    mesh.renderOrder = 1;
    return mesh;
  }

  private resize(): void {
    const bounds = this.container.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return;
    this.camera.aspect = bounds.width / bounds.height;
    const distance = this.camera.position.distanceTo(this.controls.target);
    const verticalFit = THREE.MathUtils.radToDeg(
      Math.atan(this.horizontalFrameWidth / (2 * distance * Math.max(this.camera.aspect, 0.35))),
    );
    this.camera.fov = THREE.MathUtils.clamp(verticalFit * 2, 26, 52);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(bounds.width, bounds.height, false);
    this.renderFrame();
  }

  private renderFrame(): void {
    if (this.disposed) return;
    if (!this.cameraAnimating) this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private startLoop(): void {
    if (this.loopActive || this.disposed) return;
    this.loopActive = true;
    const tick = (): void => {
      if (!this.loopActive || this.disposed) return;
      if (!this.cameraAnimating) this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.loopFrame = requestAnimationFrame(tick);
    };
    this.loopFrame = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (!this.loopActive) return;
    this.loopActive = false;
    cancelAnimationFrame(this.loopFrame);
    this.loopFrame = 0;
    this.renderFrame();
  }

  private animateCameraTo(destination: THREE.Vector3): void {
    if (this.disposed) return;
    this.startLoop();
    if (this.cameraFrame) cancelAnimationFrame(this.cameraFrame);
    this.cameraFrame = 0;
    this.cameraAnimating = true;
    this.controls.enabled = false;

    const target = this.controls.target.clone();
    const start = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(target));
    const end = new THREE.Spherical().setFromVector3(destination.clone().sub(target));
    const thetaDelta = THREE.MathUtils.euclideanModulo(end.theta - start.theta + Math.PI, Math.PI * 2) - Math.PI;
    const duration = 640;
    let startTime: number | null = null;

    const step = (time: number): void => {
      if (this.disposed) return;
      startTime ??= time;
      const progress = Math.min(1, (time - startTime) / duration);
      const eased = progress * progress * (3 - 2 * progress);
      const spherical = new THREE.Spherical(
        THREE.MathUtils.lerp(start.radius, end.radius, eased),
        THREE.MathUtils.lerp(start.phi, end.phi, eased),
        start.theta + thetaDelta * eased,
      );
      this.camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
      this.camera.lookAt(target);
      this.renderer.render(this.scene, this.camera);

      if (progress < 1) {
        this.cameraFrame = requestAnimationFrame(step);
        return;
      }

      this.camera.position.copy(destination);
      this.camera.lookAt(target);
      this.cameraFrame = 0;
      this.cameraAnimating = false;
      this.controls.enabled = true;
      this.controls.update();
      if (!this.autoRotate) this.stopLoop();
    };

    this.cameraFrame = requestAnimationFrame(step);
  }

  /* ---------------------------------------------------------------- pointer */

  private squareAt(clientX: number, clientY: number): Square | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    this.pointer.set(
      ((clientX - bounds.left) / bounds.width) * 2 - 1,
      -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(Array.from(this.tileMeshes.values()), false);
    return (hits[0]?.object.userData.square as Square | undefined) ?? null;
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.cameraAnimating) return;
    this.pointerStart = new THREE.Vector2(event.clientX, event.clientY);
    this.pointerDragged = false;
    window.clearTimeout(this.stopTimer);
    this.startLoop();
    if (this.interactive) this.renderer.domElement.style.cursor = "grabbing";
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.pointerStart) {
      if (this.pointerStart.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 6) {
        this.pointerDragged = true;
      }
      return;
    }
    if (!this.interactive) return;
    this.renderer.domElement.style.cursor = this.squareAt(event.clientX, event.clientY) ? "pointer" : "grab";
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start) return;

    if (!this.pointerDragged && event.button === 0 && this.interactive) {
      const square = this.squareAt(event.clientX, event.clientY);
      if (square) this.onSquareClick?.(square);
    } else if (this.pointerDragged && this.interactive) {
      this.freeViewActive = true;
      if (!this.keepFreeView) window.setTimeout(() => this.resetView(), 220);
    }

    this.renderer.domElement.style.cursor = this.interactive ? "grab" : "default";
    this.stopTimer = window.setTimeout(() => this.stopLoop(), 260);
  };

  private readonly handlePointerCancel = (): void => {
    this.pointerStart = null;
    this.pointerDragged = false;
    this.stopTimer = window.setTimeout(() => this.stopLoop(), 220);
  };

  private readonly handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };
}

/** Convenience export for layout code that needs the board footprint. */
export const BOARD_EXTENT = BOARD_HALF;
