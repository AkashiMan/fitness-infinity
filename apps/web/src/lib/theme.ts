export type Theme = {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentContrast: string;
  success: string;
  warning: string;
  danger: string;
};

export const defaultTheme: Theme = {
  bg: "#F8FAFC",
  surface: "#FFFFFF",
  text: "#0F172A",
  muted: "#64748B",
  accent: "#FACC15",
  accentContrast: "#0F172A",
  success: "#10B981",
  warning: "#F59E0B",
  danger: "#EF4444",
};

export const ACCENT_PRESETS = [
  { id: "gold", label: "Gold", hex: "#FACC15" },
  { id: "amber", label: "Amber", hex: "#F59E0B" },
  { id: "orange", label: "Orange", hex: "#F97316" },
  { id: "green", label: "Green", hex: "#22C55E" },
  { id: "teal", label: "Teal", hex: "#14B8A6" },
  { id: "blue", label: "Blue", hex: "#3B82F6" },
  { id: "indigo", label: "Indigo", hex: "#6366F1" },
  { id: "rose", label: "Rose", hex: "#F43F5E" },
] as const;

const HEX_RE = /^#([0-9A-Fa-f]{6})$/;

export function normalizeAccentColor(value: unknown): string {
  if (typeof value !== "string") return defaultTheme.accent;
  const v = value.trim();
  if (HEX_RE.test(v)) return v.toUpperCase();
  if (/^[0-9A-Fa-f]{6}$/.test(v)) return `#${v.toUpperCase()}`;
  return defaultTheme.accent;
}

function parseHex(hex: string) {
  const n = normalizeAccentColor(hex).slice(1);
  return {
    r: parseInt(n.slice(0, 2), 16),
    g: parseInt(n.slice(2, 4), 16),
    b: parseInt(n.slice(4, 6), 16),
  };
}

function toHex(r: number, g: number, b: number) {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function mixAccent(hex: string, t: number) {
  const { r, g, b } = parseHex(hex);
  if (t >= 0) {
    return toHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t);
  }
  const k = 1 + t;
  return toHex(r * k, g * k, b * k);
}

export function accentPalette(accent?: string | null) {
  const base = normalizeAccentColor(accent);
  return {
    50: mixAccent(base, 0.92),
    100: mixAccent(base, 0.82),
    200: mixAccent(base, 0.55),
    300: base,
    400: mixAccent(base, -0.12),
    500: mixAccent(base, -0.28),
    600: mixAccent(base, -0.45),
  };
}

export function applyTheme(theme: Partial<Theme>) {
  const accent = normalizeAccentColor(theme.accent || defaultTheme.accent);
  const palette = accentPalette(accent);
  const root = document.documentElement;
  root.style.setProperty("--accent", palette[300]);
  root.style.setProperty("--accent-contrast", "#0F172A");
  ([50, 100, 200, 300, 400, 500, 600] as const).forEach((step) => {
    root.style.setProperty(`--color-gold-${step}`, palette[step]);
  });
}
