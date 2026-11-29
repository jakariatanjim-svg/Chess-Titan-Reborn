export type BoardTheme = "remaster" | "classic" | "titan" | "marble";

export interface SurfaceStyle {
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  opacity: number;
  transparent: boolean;
  emissive: string;
  emissiveIntensity: number;
  iridescence: number;
}

export interface ThemeSpec {
  label: string;
  tagline: string;
  background: string;
  exposure: number;
  environmentIntensity: number;
  ambient: { sky: string; ground: string; intensity: number };
  keyLight: { color: string; intensity: number };
  fillLight: { color: string; intensity: number };
  rimLight: { color: string; intensity: number };
  ground: SurfaceStyle;
  stage: SurfaceStyle;
  lightTile: SurfaceStyle;
  darkTile: SurfaceStyle;
  tilePattern: "solid" | "marble" | "glass";
  seam: { color: string; intensity: number };
  frame: SurfaceStyle;
  trim: SurfaceStyle;
  label: string;
  whitePiece: SurfaceStyle;
  blackPiece: SurfaceStyle;
  accentPiece: SurfaceStyle;
}

const DEFAULT_SURFACE: SurfaceStyle = {
  color: "#ffffff",
  metalness: 0.1,
  roughness: 0.45,
  clearcoat: 0.4,
  clearcoatRoughness: 0.3,
  envMapIntensity: 1,
  opacity: 1,
  transparent: false,
  emissive: "#000000",
  emissiveIntensity: 0,
  iridescence: 0,
};

function surface(patch: Partial<SurfaceStyle>): SurfaceStyle {
  return { ...DEFAULT_SURFACE, ...patch };
}

/**
 * Four finishes. "Remaster" is the modern glass showcase, "Classic" recreates the
 * warm, polished look of the original desktop Chess Titans, and the remaining two
 * are stone-and-gold variants.
 */
export const THEMES: Record<BoardTheme, ThemeSpec> = {
  remaster: {
    label: "ReMaster",
    tagline: "Ivory and graphite pieces, gold inlay and marble squares",
    background: "#0c1a1c",
    exposure: 1.06,
    environmentIntensity: 0.95,
    ambient: { sky: "#e4f1f3", ground: "#0d1517", intensity: 0.85 },
    keyLight: { color: "#fff4e0", intensity: 3.8 },
    fillLight: { color: "#9ec4cf", intensity: 0.9 },
    rimLight: { color: "#f8ecd2", intensity: 1.7 },
    ground: surface({
      color: "#0a1415",
      metalness: 0.2,
      roughness: 0.7,
    }),
    stage: surface({
      color: "#102225",
      metalness: 0.3,
      roughness: 0.42,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    }),
    lightTile: surface({
      color: "#e8dcc5",
      metalness: 0.06,
      roughness: 0.26,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1,
    }),
    darkTile: surface({
      color: "#2e4c44",
      metalness: 0.08,
      roughness: 0.28,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1,
    }),
    tilePattern: "marble",
    seam: { color: "#0b1a19", intensity: 0 },
    frame: surface({
      color: "#16292c",
      metalness: 0.35,
      roughness: 0.38,
      clearcoat: 0.6,
      clearcoatRoughness: 0.22,
    }),
    trim: surface({
      color: "#c9a45d",
      metalness: 0.95,
      roughness: 0.17,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
    }),
    label: "#e9d8ab",
    whitePiece: surface({
      color: "#f7f1e3",
      metalness: 0.06,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.25,
    }),
    blackPiece: surface({
      color: "#2b3033",
      metalness: 0.55,
      roughness: 0.17,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.3,
    }),
    accentPiece: surface({
      color: "#d2ac62",
      metalness: 0.95,
      roughness: 0.15,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.35,
    }),
  },

  classic: {
    label: "Classic Titans",
    tagline: "The polished ivory and graphite set from the original game",
    background: "#121a1c",
    exposure: 1.08,
    environmentIntensity: 0.95,
    ambient: { sky: "#e6f0f0", ground: "#1b1410", intensity: 0.95 },
    keyLight: { color: "#fff1d6", intensity: 3.1 },
    fillLight: { color: "#b9cfd6", intensity: 1.1 },
    rimLight: { color: "#f3e6c9", intensity: 1.1 },
    ground: surface({
      color: "#221a14",
      metalness: 0.15,
      roughness: 0.62,
      clearcoat: 0.2,
      clearcoatRoughness: 0.5,
    }),
    stage: surface({
      color: "#2c2118",
      metalness: 0.2,
      roughness: 0.48,
      clearcoat: 0.35,
      clearcoatRoughness: 0.4,
    }),
    lightTile: surface({
      color: "#e9dcc2",
      metalness: 0.04,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.9,
    }),
    darkTile: surface({
      color: "#39463f",
      metalness: 0.06,
      roughness: 0.38,
      clearcoat: 0.55,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.85,
    }),
    tilePattern: "marble",
    seam: { color: "#0e1512", intensity: 0 },
    frame: surface({
      color: "#3a2a1c",
      metalness: 0.12,
      roughness: 0.5,
      clearcoat: 0.4,
      clearcoatRoughness: 0.35,
    }),
    trim: surface({
      color: "#b9975f",
      metalness: 0.9,
      roughness: 0.28,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.1,
    }),
    label: "#d9c7a1",
    whitePiece: surface({
      color: "#f7f1e4",
      metalness: 0.05,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15,
    }),
    blackPiece: surface({
      color: "#1d2225",
      metalness: 0.42,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.25,
    }),
    accentPiece: surface({
      color: "#c2a067",
      metalness: 0.92,
      roughness: 0.24,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
      envMapIntensity: 1.2,
    }),
  },

  titan: {
    label: "Titan Signature",
    tagline: "Veined marble, graphite and fine gold inlay",
    background: "#14282c",
    exposure: 1.14,
    environmentIntensity: 1.1,
    ambient: { sky: "#e8f2f4", ground: "#15191a", intensity: 0.95 },
    keyLight: { color: "#fff0d4", intensity: 3.6 },
    fillLight: { color: "#9dc6d2", intensity: 1.3 },
    rimLight: { color: "#e8f2f0", intensity: 1.05 },
    ground: surface({
      color: "#10292d",
      metalness: 0.1,
      roughness: 0.85,
    }),
    stage: surface({
      color: "#133134",
      metalness: 0.18,
      roughness: 0.6,
      clearcoat: 0.3,
      clearcoatRoughness: 0.4,
    }),
    lightTile: surface({
      color: "#d6c9ad",
      metalness: 0.12,
      roughness: 0.3,
      clearcoat: 0.92,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1,
    }),
    darkTile: surface({
      color: "#202b2a",
      metalness: 0.16,
      roughness: 0.3,
      clearcoat: 0.92,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1,
    }),
    tilePattern: "marble",
    seam: { color: "#0c1b1c", intensity: 0 },
    frame: surface({
      color: "#141c1c",
      metalness: 0.45,
      roughness: 0.3,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.05,
    }),
    trim: surface({
      color: "#c7a45c",
      metalness: 0.95,
      roughness: 0.16,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
    }),
    label: "#e4d5b6",
    whitePiece: surface({
      color: "#f2e9d7",
      metalness: 0.1,
      roughness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.1,
    }),
    blackPiece: surface({
      color: "#202427",
      metalness: 0.72,
      roughness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
    }),
    accentPiece: surface({
      color: "#d8b765",
      metalness: 0.88,
      roughness: 0.17,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
    }),
  },

  marble: {
    label: "Royal Marble",
    tagline: "Cream stone and emerald felt with gilded rails",
    background: "#101a17",
    exposure: 1.1,
    environmentIntensity: 1.05,
    ambient: { sky: "#eaf3ea", ground: "#101512", intensity: 0.95 },
    keyLight: { color: "#fff6e2", intensity: 3.3 },
    fillLight: { color: "#a8cfc0", intensity: 1.15 },
    rimLight: { color: "#e6f0e2", intensity: 0.95 },
    ground: surface({
      color: "#0f1d19",
      metalness: 0.12,
      roughness: 0.8,
    }),
    stage: surface({
      color: "#14251f",
      metalness: 0.2,
      roughness: 0.55,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
    }),
    lightTile: surface({
      color: "#e6dccb",
      metalness: 0.05,
      roughness: 0.34,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.95,
    }),
    darkTile: surface({
      color: "#28443d",
      metalness: 0.08,
      roughness: 0.34,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.95,
    }),
    tilePattern: "marble",
    seam: { color: "#0b1614", intensity: 0 },
    frame: surface({
      color: "#142923",
      metalness: 0.3,
      roughness: 0.42,
      clearcoat: 0.4,
      clearcoatRoughness: 0.25,
    }),
    trim: surface({
      color: "#c6a86b",
      metalness: 0.9,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.15,
    }),
    label: "#e7d6ad",
    whitePiece: surface({
      color: "#fffaf0",
      metalness: 0.05,
      roughness: 0.22,
      clearcoat: 0.95,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.05,
    }),
    blackPiece: surface({
      color: "#17342d",
      metalness: 0.35,
      roughness: 0.2,
      clearcoat: 0.95,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.15,
    }),
    accentPiece: surface({
      color: "#ead08f",
      metalness: 0.9,
      roughness: 0.2,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.2,
    }),
  },
};

export const THEME_ORDER: BoardTheme[] = ["remaster", "classic", "titan", "marble"];

export function isBoardTheme(value: string | null | undefined): value is BoardTheme {
  return value === "remaster" || value === "classic" || value === "titan" || value === "marble";
}
