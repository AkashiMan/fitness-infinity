import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

export function AuthPage({
  mode = "login",
  onAuthed,
}: {
  mode?: "login" | "register";
  onAuthed: () => void | Promise<void>;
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
      await onAuthed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-hero">
      <div className="auth-hero-inner">
        <div className="auth-copy animate-fade-up">
          <p className="page-kicker">Fitness Infinity</p>
          <h1>{register ? "Create your account" : "Welcome back"}</h1>
          <p>
            {register
              ? "Register as a member. Staff can promote your account to trainer or admin after you sign in."
              : "One login for members, trainers, and admin. Your role opens the matching workspace."}
          </p>
        </div>
        <div className="animate-fade-up-delay">
          <form className="auth-panel" onSubmit={submit}>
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
          </form>
          <p className="auth-footer">
            {register ? (
              <>Already have an account? <Link to="/">Sign in</Link></>
            ) : (
              <>New member? <Link to="/register">Create an account</Link></>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}
