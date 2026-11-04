import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { applyTheme, defaultTheme, Theme } from "../../lib/theme";

const fields: { key: keyof Theme; label: string }[] = [
  { key: "bg", label: "Background" },
  { key: "surface", label: "Surface / cards" },
  { key: "text", label: "Text" },
  { key: "muted", label: "Muted text" },
  { key: "accent", label: "Accent" },
  { key: "accentContrast", label: "Accent contrast" },
  { key: "success", label: "Success" },
  { key: "warning", label: "Warning" },
  { key: "danger", label: "Danger" },
];

export function AdminTheme() {
  const [theme, setTheme] = useState<Theme>(defaultTheme);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<Theme>("/theme").then((t) => {
      setTheme({ ...defaultTheme, ...t });
      applyTheme(t);
    });
  }, []);

  function patch(key: keyof Theme, value: string) {
    const next = { ...theme, [key]: value };
    setTheme(next);
    applyTheme(next);
  }

  return (
    <div className="grid">
      <h1>Color palette</h1>
      <p className="muted">Changes apply live to Admin, Member, and Trainer workspaces after you save.</p>
      {msg ? <div className="okmsg">{msg}</div> : null}
      <div className="panel color-grid">
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            <input type="color" value={theme[f.key]} onChange={(e) => patch(f.key, e.target.value)} />
            <input value={theme[f.key]} onChange={(e) => patch(f.key, e.target.value)} />
          </label>
        ))}
      </div>
      <div className="row">
        <button className="btn" onClick={async () => {
          const saved = await api<Theme>("/theme", { method: "PUT", body: JSON.stringify(theme) });
          applyTheme(saved);
          setMsg("Palette saved for the whole gym app");
        }}>Save palette</button>
        <button className="btn secondary" onClick={() => { setTheme(defaultTheme); applyTheme(defaultTheme); }}>Reset preview</button>
      </div>
    </div>
  );
}
