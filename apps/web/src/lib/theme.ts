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
  bg: "#0B0D10",
  surface: "#151A21",
  text: "#F4F6F8",
  muted: "#9AA4B2",
  accent: "#E11D2E",
  accentContrast: "#FFFFFF",
  success: "#22C55E",
  warning: "#F59E0B",
  danger: "#EF4444",
};

export function applyTheme(theme: Partial<Theme>) {
  const t = { ...defaultTheme, ...theme };
  const root = document.documentElement;
  root.style.setProperty("--bg", t.bg);
  root.style.setProperty("--surface", t.surface);
  root.style.setProperty("--text", t.text);
  root.style.setProperty("--muted", t.muted);
  root.style.setProperty("--accent", t.accent);
  root.style.setProperty("--accent-contrast", t.accentContrast);
  root.style.setProperty("--success", t.success);
  root.style.setProperty("--warning", t.warning);
  root.style.setProperty("--danger", t.danger);
}
