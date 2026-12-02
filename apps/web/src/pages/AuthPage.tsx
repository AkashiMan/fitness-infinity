import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { beginSignupCode, finishSignupCode, supabase } from "../lib/supabase";
import { api } from "../lib/api";

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {off ? (
        <>
          <path d="M3 3l18 18" />
          <path d="M10.6 10.6A2 2 0 0 0 13.4 13.4" />
          <path d="M9.9 5.1A9.8 9.8 0 0 1 12 4.8c5.2 0 9.3 3.2 11 7.2a12 12 0 0 1-2.2 3.4" />
          <path d="M6.6 6.6C4.6 7.9 3 9.7 2 12c1.7 4 5.8 7.2 10 7.2 1.5 0 2.9-.3 4.2-.8" />
        </>
      ) : (
        <>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

type PublicSite = {
  settings: { heroSubtitle: string | null; gymName?: string | null };
  images: { kind: string; url: string; altText: string }[];
};

export function AuthPage({
  mode = "login",
  onAuthed,
}: {
  mode?: "login" | "register";
  onAuthed: () => void | Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [website, setWebsite] = useState("");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [codeStep, setCodeStep] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [visual, setVisual] = useState<PublicSite | null>(null);
  const register = mode === "register";
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    document.title = register ? "Create account · Fitness Infinity" : "Sign in · Fitness Infinity";
  }, [register]);

  useEffect(() => {
    api<PublicSite>("/public/site").then(setVisual).catch(() => setVisual(null));
  }, []);

  useEffect(() => {
    if (!codeStep) return;
    const node = dialogRef.current;
    if (node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, [codeStep]);

  useEffect(() => {
    if (!codeStep || resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [codeStep, resendAt]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (register && codeStep) {
        const token = digits.join("");
        if (token.length !== digits.length || !/^\d+$/.test(token)) {
          setError(`Enter the ${digits.length}-digit code from your email.`);
          return;
        }
        await api("/register/confirm", {
          method: "POST",
          body: JSON.stringify({ email, password, code: token }),
        });
        finishSignupCode();
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
        await onAuthed();
        return;
      }
      if (register) {
        beginSignupCode();
        const existing = await supabase.auth.getSession();
        if (existing.data.session) await supabase.auth.signOut();
        const result = await api<{ digits: number }>("/register/start", {
          method: "POST",
          body: JSON.stringify({ email, password, fullName, website }),
        });
        const count = result.digits || 6;
        setDigits(Array.from({ length: count }, () => ""));
        setCodeStep(true);
        setResendAt(Date.now() + 30_000);
        window.setTimeout(() => boxes.current[0]?.focus(), 0);
        setNotice(`Enter the ${count}-digit code sent to ${email}.`);
        return;
      }
      finishSignupCode();
      const { error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) throw err;
      await onAuthed();
    } catch (err) {
      if (register && !codeStep) finishSignupCode();
      const message = err instanceof Error ? err.message : "Could not sign in";
      if (/deactivated/i.test(message)) await supabase.auth.signOut();
      const unconfirmed = /email not confirmed/i.test(message) || (err as { code?: string }).code === "email_not_confirmed";
      const badCode = codeStep && /otp|token|expired|invalid/i.test(message);
      setError(
        unconfirmed
          ? "Confirm your email before you sign in. Open the message we sent you and enter the 6-digit code."
          : badCode
            ? "That code is wrong or expired. Check the email and try again."
            : message,
      );
    } finally {
      setBusy(false);
    }
  }

  function writeDigits(start: number, value: string) {
    const incoming = value.replace(/\D/g, "");
    if (!incoming) return;
    const next = [...digits];
    incoming.split("").forEach((digit, offset) => {
      if (start + offset < next.length) next[start + offset] = digit;
    });
    setDigits(next);
    const focusAt = Math.min(start + incoming.length, next.length - 1);
    boxes.current[focusAt]?.focus();
  }

  function onDigitKey(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const next = [...digits];
      if (next[index]) {
        next[index] = "";
        setDigits(next);
        return;
      }
      if (index > 0) {
        next[index - 1] = "";
        setDigits(next);
        boxes.current[index - 1]?.focus();
      }
    }
    if (event.key === "ArrowLeft" && index > 0) boxes.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < digits.length - 1) boxes.current[index + 1]?.focus();
  }

  async function resend() {
    if (wait > 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ digits: number }>("/register/resend", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      const count = result.digits || digits.length;
      setDigits(Array.from({ length: count }, () => ""));
      setResendAt(Date.now() + 30_000);
      setNotice(`A new ${count}-digit code was sent to ${email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send a new code");
    } finally {
      setBusy(false);
    }
  }

  const loginImage = visual?.images.find((image) => image.kind === "login");
  const logo = visual?.images.find((image) => image.kind === "logo");
  const gymName = visual?.settings.gymName || "Fitness Infinity";
  const line = visual?.settings.heroSubtitle;
  const errorId = error ? "auth-error" : undefined;

  return (
    <div className="auth-screen">
      <a className="skip-link" href="#auth-form">Skip to form</a>
      <section className={`auth-visual${loginImage ? "" : " auth-visual-plain"}`} aria-hidden="true">
        {loginImage ? <img src={loginImage.url} alt="" width={1200} height={1600} /> : null}
        <div>
          <p className="auth-brand">{logo ? <img src={logo.url} alt="" width={36} height={36} /> : null}{gymName}</p>
          {line ? <p className="auth-sub">{line}</p> : null}
        </div>
      </section>
      <section className="auth-panel-wrap">
        <Link className="auth-back" to="/"><span aria-hidden="true">←</span> Back to website</Link>
        <form id="auth-form" className="auth-panel" onSubmit={submit}>
          <h1 className="auth-brand">{logo ? <img src={logo.url} alt="" width={36} height={36} /> : null}{gymName}</h1>
          <p className="auth-lead">{register ? "Create your account" : "Sign in"}</p>
          {error && !codeStep ? <div id="auth-error" className="flash" role="alert">{error}</div> : null}
          {register ? (
            <label className="field">
              <span>Full name</span>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required aria-invalid={!!error} aria-describedby={errorId} />
            </label>
          ) : null}
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required aria-invalid={!!error} aria-describedby={errorId} />
          </label>
          <label className="field">
            <span>Password</span>
            <span className="password-row">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={register ? "new-password" : "current-password"}
                required
                minLength={8}
                aria-invalid={!!error}
                aria-describedby={errorId}
              />
              <button
                type="button"
                className="password-eye"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((value) => !value)}
              >
                <EyeIcon off={showPassword} />
              </button>
            </span>
          </label>
          {register ? (
            <label className="hp" aria-hidden="true">
              Website
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </label>
          ) : null}
          <button className="btn" disabled={busy || codeStep} aria-busy={busy} style={{ width: "100%" }}>
            {busy && !codeStep ? "Please wait…" : register ? "Create account" : "Sign in"}
          </button>
        </form>
        <p className="auth-switch">
          {register ? (
            <>Already have an account? <Link to="/login" onClick={() => finishSignupCode()}>Sign in</Link></>
          ) : (
            <>New member? <Link to="/register">Create an account</Link></>
          )}
        </p>
        {register ? (
          <p className="auth-legal">
            By creating an account you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy</Link>.
          </p>
        ) : null}
      </section>
      {codeStep ? (
        <dialog ref={dialogRef} className="code-modal" aria-labelledby="signup-code-title" aria-describedby="signup-code-step">
          <form onSubmit={submit}>
            <p id="signup-code-step">Step 2 of 2: enter the {digits.length}-digit code sent to your email</p>
            <h2 id="signup-code-title">Enter your code</h2>
            <p>We sent a {digits.length}-digit code to {email}. Type it here to create your account.</p>
            {error ? <div id="code-error" className="flash" role="alert">{error}</div> : null}
            {notice ? <div className="okmsg" role="status">{notice}</div> : null}
            <div className="code-boxes" onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (!/\d/.test(text)) return;
              event.preventDefault();
              writeDigits(0, text);
            }}>
              <span>One-time code</span>
              <div>
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(node) => { boxes.current[index] = node; }}
                    className={digits.length > 6 ? "code-digit compact" : "code-digit"}
                    inputMode="numeric"
                    autoComplete={index === 0 ? "one-time-code" : "off"}
                    maxLength={1}
                    aria-label={`Digit ${index + 1}`}
                    aria-invalid={!!error}
                    aria-describedby={error ? "code-error" : "signup-code-step"}
                    value={digit}
                    onChange={(event) => writeDigits(index, event.target.value)}
                    onKeyDown={(event) => onDigitKey(index, event)}
                  />
                ))}
              </div>
            </div>
            <button className="btn" disabled={busy} aria-busy={busy} style={{ width: "100%" }}>
              {busy ? "Please wait…" : "Confirm code"}
            </button>
            <button className="btn secondary" type="button" disabled={busy || wait > 0} style={{ width: "100%", marginTop: 8 }} onClick={() => void resend()}>
              {wait > 0 ? `Send a new code (${wait}s)` : "Send a new code"}
            </button>
          </form>
        </dialog>
      ) : null}
    </div>
  );
}
