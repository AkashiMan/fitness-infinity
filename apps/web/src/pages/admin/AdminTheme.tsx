import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { ACCENT_PRESETS, Theme, applyTheme, defaultTheme, normalizeAccentColor } from "../../lib/theme";
import { PageHeader, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

function themeFields(source: Partial<Theme> & Record<string, unknown>): Theme {
  return {
    bg: typeof source.bg === "string" ? source.bg : defaultTheme.bg,
    surface: typeof source.surface === "string" ? source.surface : defaultTheme.surface,
    text: typeof source.text === "string" ? source.text : defaultTheme.text,
    muted: typeof source.muted === "string" ? source.muted : defaultTheme.muted,
    accent: normalizeAccentColor(source.accent),
    accentContrast: typeof source.accentContrast === "string" ? source.accentContrast : defaultTheme.accentContrast,
    success: typeof source.success === "string" ? source.success : defaultTheme.success,
    warning: typeof source.warning === "string" ? source.warning : defaultTheme.warning,
    danger: typeof source.danger === "string" ? source.danger : defaultTheme.danger,
  };
}

export function AdminTheme() {
  const [theme, setTheme] = useState<Theme>(defaultTheme);
  const [accent, setAccent] = useState(defaultTheme.accent);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [ready, setReady] = useState(false);
  const confirmAction = useConfirm();

  useEffect(() => {
    api<Partial<Theme>>("/theme").then((saved) => {
      const next = themeFields(saved);
      setTheme(next);
      setAccent(next.accent);
      applyTheme(next);
      setReady(true);
    }).catch(() => setReady(true));
  }, []);

  function choose(value: string) {
    const color = normalizeAccentColor(value);
    setAccent(color);
    applyTheme({ ...theme, accent: color });
  }

  return (
    <div className="page-shell">
      <PageHeader
        title="Theme color"
        description="Navy and white stay the same. This color updates buttons, highlights, and the active navigation item across admin, member, and trainer."
      />
      {notice ? <div className={notice.kind === "error" ? "flash" : "okmsg"}>{notice.text}</div> : null}
      <SectionCard title="Accent">
        {!ready ? <SkeletonText lines={6} /> : <>
        <div className="row">
          <label className="color-picker">
            <input type="color" value={accent} aria-label="Pick accent color" onChange={(e) => choose(e.target.value)} />
            <span>
              <strong>Custom</strong>
              <div className="muted">{accent}</div>
            </span>
          </label>
          <input className="hex-input" value={accent} onChange={(e) => choose(e.target.value)} onBlur={() => setAccent(normalizeAccentColor(accent))} />
        </div>
        <div className="preset-row" style={{ marginTop: 14 }}>
          {ACCENT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={normalizeAccentColor(accent) === preset.hex ? "preset on" : "preset"}
              onClick={() => choose(preset.hex)}
            >
              <span className="swatch" style={{ background: preset.hex }} />
              {preset.label}
            </button>
          ))}
        </div>
        <div className="accent-preview" style={{ background: accent }}>
          <div>
            <div className="page-kicker">Preview</div>
            <strong>Accent surfaces and secondary buttons</strong>
          </div>
          <span className="chip progress">Primary stays navy</span>
        </div>
        <div className="row" style={{ marginTop: 16 }}>
          <button
            className="btn"
            onClick={() => {
              const color = normalizeAccentColor(accent);
              const payload: Theme = { ...theme, accent: color, accentContrast: "#0F172A" };
              confirmAction({
                title: "Save accent",
                message: "Are you sure you want to save this accent for the whole gym?",
                confirmLabel: "Save",
                tone: "primary",
                success: "Accent saved for the whole gym",
                run: async () => {
                  try {
                    const saved = themeFields(await api<Partial<Theme>>("/theme", {
                      method: "PUT",
                      body: JSON.stringify(payload),
                    }));
                    setTheme(saved);
                    setAccent(saved.accent);
                    applyTheme(saved);
                    setNotice({ kind: "ok", text: "Accent saved for the whole gym" });
                  } catch (error) {
                    const stored = normalizeAccentColor(theme.accent);
                    setAccent(stored);
                    applyTheme({ ...theme, accent: stored });
                    const message = error instanceof Error ? error.message : "Could not save the accent";
                    setNotice({ kind: "error", text: message });
                    throw new Error(message);
                  }
                },
              });
            }}
          >
            Save accent
          </button>
          <button className="btn secondary" onClick={() => choose(defaultTheme.accent)}>Reset preview</button>
        </div>
        </>}
      </SectionCard>
    </div>
  );
}
