import { CODE_LENGTH, PASSWORD_MIN, normalizeEmail, validateEmail, validatePassword, type AuthConfigInfo } from "@ves/shared";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AuthError, getAuthConfig, logIn, resetPassword, sendCode, signUp, useAuthStore } from "./authStore";
import "./auth.css";

type Mode = "login" | "signup" | "reset";

/**
 * Log in / sign up (email code + password) / forgot password.
 * Used before the game and before /admin; on success the auth store gets the token.
 * `allowSignup={false}` (the /admin page): log in only; new accounts are made on the event page.
 */
export function AuthScreen({ title = "Snow Town", subtitle, allowSignup = true }: { title?: string; subtitle?: ReactNode; allowSignup?: boolean }) {
  const notice = useAuthStore((s) => s.notice);
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [config, setConfig] = useState<AuthConfigInfo | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  // Keep retrying while the server is unreachable (e.g. it is restarting), then clear the message.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      getAuthConfig()
        .then((c) => {
          if (stop) return;
          setConfig(c);
          setConfigError(null);
        })
        .catch((e) => {
          if (stop) return;
          setConfigError(e instanceof AuthError && e.status ? e.message : "Can't reach the server. Trying again…");
          timer = setTimeout(load, 3000);
        });
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);

  const domainHint = config?.allowedDomains.length ? config.allowedDomains.map((d) => "@" + d).join(" / ") : null;

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-logo">❄️</span>
          <h1>{title}</h1>
          {subtitle && <p className="auth-sub">{subtitle}</p>}
        </div>

        {mode !== "reset" && allowSignup && (
          <div className="auth-tabs" role="tablist">
            <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>
              Log in
            </button>
            <button role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>
              Sign up
            </button>
          </div>
        )}

        {notice && mode === "login" && <p className="auth-notice">{notice}</p>}
        {!allowSignup && mode === "login" && (
          <p className="auth-info">
            Log in with your Snow Town account. No account yet? <a href="/">Sign up on the event page</a>.
          </p>
        )}
        {configError ? (
          <p className="auth-error">{configError}</p>
        ) : mode === "login" ? (
          <LoginForm email={email} setEmail={setEmail} onForgot={() => setMode("reset")} />
        ) : (
          <CodeFlow
            key={mode}
            purpose={mode === "signup" ? "signup" : "reset"}
            email={email}
            setEmail={setEmail}
            domainHint={mode === "signup" ? domainHint : null}
            allowedDomains={mode === "signup" ? config?.allowedDomains ?? [] : []}
            mailConfigured={config?.mailConfigured ?? true}
            onBack={() => setMode("login")}
          />
        )}
      </div>
    </div>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof AuthError ? e.message : "Something went wrong");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function LoginForm({ email, setEmail, onForgot }: { email: string; setEmail: (s: string) => void; onForgot: () => void }) {
  const [password, setPassword] = useState("");
  const { busy, error, run } = useSubmit();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => logIn(normalizeEmail(email), password));
  };
  return (
    <form className="auth-form" onSubmit={submit}>
      <Field label="Email">
        <input type="email" autoComplete="email" autoFocus placeholder="you@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Password">
        <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
      </Field>
      {error && <p className="auth-error">{error}</p>}
      <button className="auth-primary" disabled={busy || !email || !password}>
        {busy ? "Logging in…" : "Log in"}
      </button>
      <button type="button" className="auth-link" onClick={onForgot}>
        Forgot password?
      </button>
    </form>
  );
}

/** Sign up and password reset share the same two steps: email → code + new password. */
function CodeFlow(props: {
  purpose: "signup" | "reset";
  email: string;
  setEmail: (s: string) => void;
  domainHint: string | null;
  allowedDomains: string[];
  mailConfigured: boolean;
  onBack: () => void;
}) {
  const { purpose, email, setEmail } = props;
  const [step, setStep] = useState<1 | 2>(1);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const { busy, error, setError, run } = useSubmit();
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [resendAt]);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const send = async () => {
    const clean = normalizeEmail(email);
    const bad = validateEmail(clean, props.allowedDomains);
    if (bad) return setError(bad);
    const ok = await run(async () => {
      const r = await sendCode(clean, purpose);
      setResendAt(Date.now() + r.resendInMs);
      setNow(Date.now());
    });
    if (ok) {
      setStep(2);
      setTimeout(() => codeRef.current?.focus(), 50);
    }
  };

  const finish = (e: FormEvent) => {
    e.preventDefault();
    const bad = validatePassword(password, confirm);
    if (bad) return setError(bad);
    const clean = normalizeEmail(email);
    void run(() => (purpose === "signup" ? signUp(clean, code, password, confirm) : resetPassword(clean, code, password, confirm)));
  };

  const pwProblem = password ? validatePassword(password) : null;
  const mismatch = confirm && confirm !== password;

  return (
    <div className="auth-form">
      {purpose === "reset" && <h2 className="auth-h2">Reset your password</h2>}
      <ol className="auth-steps">
        <li className={step === 1 ? "on" : "done"}>
          <span>1</span> Email
        </li>
        <li className={step === 2 ? "on" : ""}>
          <span>2</span> Code &amp; password
        </li>
      </ol>

      {step === 1 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Field label="Email" hint={props.domainHint ? `Use your ${props.domainHint} address` : undefined}>
            <input type="email" autoComplete="email" autoFocus placeholder="you@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <p className="auth-error">{error}</p>}
          <button className="auth-primary" disabled={busy || !email}>
            {busy ? "Sending…" : "Send verification code"}
          </button>
        </form>
      ) : (
        <form onSubmit={finish}>
          <p className="auth-info">
            We sent a {CODE_LENGTH}-digit code to <strong>{normalizeEmail(email)}</strong>.
            {!props.mailConfigured && <em> (Email isn't set up on this server yet: the code is in the server log.)</em>}
          </p>
          <Field label="Verification code">
            <input
              ref={codeRef}
              className="auth-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={CODE_LENGTH}
              placeholder={"0".repeat(CODE_LENGTH)}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
            />
          </Field>
          <Field label={purpose === "signup" ? "Password" : "New password"} hint={`At least ${PASSWORD_MIN} characters, letters and numbers`} problem={pwProblem}>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
          </Field>
          <Field label="Confirm password" problem={mismatch ? "The two passwords don't match" : null}>
            <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </Field>
          {error && <p className="auth-error">{error}</p>}
          <button className="auth-primary" disabled={busy || code.length !== CODE_LENGTH || !password || !confirm}>
            {busy ? "Please wait…" : purpose === "signup" ? "Create account" : "Save new password"}
          </button>
          <div className="auth-row">
            <button type="button" className="auth-link" onClick={() => (setStep(1), setError(null))}>
              ← Change email
            </button>
            <button type="button" className="auth-link" disabled={wait > 0 || busy} onClick={() => void send()}>
              {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
            </button>
          </div>
        </form>
      )}
      {purpose === "reset" && (
        <button type="button" className="auth-link" onClick={props.onBack}>
          ← Back to log in
        </button>
      )}
    </div>
  );
}

function Field({ label, hint, problem, children }: { label: string; hint?: string; problem?: string | null; children: ReactNode }) {
  return (
    <label className="auth-field">
      <span className="auth-label">{label}</span>
      {children}
      {problem ? <small className="auth-problem">{problem}</small> : hint ? <small className="auth-hint">{hint}</small> : null}
    </label>
  );
}

function PasswordInput({ value, onChange, autoComplete }: { value: string; onChange: (s: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className="auth-pw">
      <input type={show ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" tabIndex={-1} onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
        {show ? "Hide" : "Show"}
      </button>
    </span>
  );
}
