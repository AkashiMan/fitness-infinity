import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

export function AuthPage({
  mode = "login",
  onAuthed,
}: {
  mode?: "login" | "register";
  onAuthed: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const register = mode === "register";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (register) {
        const { error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        });
        if (err) throw err;
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
      onAuthed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand">
          <div className="brand-mark">FI</div>
          <div>
            <strong>Fitness Infinity</strong>
            <div className="muted">{register ? "Create a member account" : "Shared gym login"}</div>
          </div>
        </div>
        {error ? <div className="flash">{error}</div> : null}
        {register ? (
          <label className="field">
            <span>Full name</span>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </label>
        ) : null}
        <label className="field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
        </label>
        <button className="btn" disabled={busy} style={{ width: "100%" }}>
          {busy ? "Please wait…" : register ? "Register" : "Sign in"}
        </button>
        <p className="muted" style={{ marginTop: 16 }}>
          {register ? (
            <>Already have an account? <Link to="/">Sign in</Link></>
          ) : (
            <>New member? <Link to="/register">Create an account</Link></>
          )}
        </p>
      </form>
    </div>
  );
}
