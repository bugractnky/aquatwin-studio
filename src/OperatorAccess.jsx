import { trEn } from "./language.js";
import React, { useEffect, useState } from "react";
import { LogIn, ShieldCheck } from "lucide-react";
import { planningRequest } from "./planning.js";

export function useOperator() {
  const [session, setSession] = useState({
    enabled: false,
    authenticated: false,
    csrf_token: null,
    loading: true,
    error: "",
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    planningRequest("/operator/session", { signal: controller.signal })
      .then((s) => setSession({ ...s, loading: false, error: "" }))
      .catch((e) => {
        if (!controller.signal.aborted)
          setSession({
            enabled: false,
            authenticated: false,
            csrf_token: null,
            loading: false,
            error: e.message,
          });
      });
    return () => controller.abort();
  }, [attempt]);
  return { session, setSession, refresh: () => setAttempt((n) => n + 1) };
}

export default function OperatorAccess({ operator }) {
  const { session, setSession, refresh } = operator;
  const [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const s = await planningRequest("/operator/session", {
        method: "POST",
        body: { password },
      });
      setSession({ ...s, loading: false, error: "" });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await planningRequest("/operator/session", {
        method: "DELETE",
        csrf: session.csrf_token,
      });
      setSession({ ...session, authenticated: false, csrf_token: null });
    } catch (e) {
      if (e.status === 401)
        setSession({ ...session, authenticated: false, csrf_token: null });
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel operator-access" aria-label={trEn("Operatör oturumu", "Operator session")}>
      {session.loading ? (
        <p role="status">{trEn("Operatör erişimi kontrol ediliyor…", "Checking operator access…")}</p>
      ) : session.error ? (
        <div className="plan-actions" role="alert">
          <p>
            {trEn("Operatör girişi kontrol edilemedi.", "Operator access could not be checked.")} {session.error}
          </p>
          <button className="btn" onClick={refresh}>
            {trEn("Yeniden dene", "Try again")}
          </button>
        </div>
      ) : !session.enabled ? (
        <p>
          {trEn("Bu sunucuda operatör girişi ayarlanmamış; planları görebilir ama değiştiremezsiniz. Girişi sunucu yöneticisi açabilir.", "Operator access is not configured on this server; you can view plans but not change them. The server administrator can enable it.")}
        </p>
      ) : session.authenticated ? (
        <div className="plan-actions">
          <ShieldCheck size={20} />
          <p role="status">{trEn("Operatör oturumu açık", "Operator signed in")}</p>
          <button className="btn" onClick={logout} disabled={busy}>
            {trEn("Oturumu kapat", "Sign out")}
          </button>
        </div>
      ) : (
        <form className="plan-actions" onSubmit={submit}>
          <p>
            <strong>{trEn("Plan oluşturmak veya değiştirmek için giriş yapın", "Sign in to create or change plans")}</strong>
            {trEn("Planları ve ölçümleri görmek için giriş gerekmez.", "Viewing plans and measurements needs no sign-in.")}
          </p>
          <label>
            {trEn("Operatör parolası", "Operator password")}
            <input
              type="password"
              required
              maxLength={256}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="btn primary" disabled={busy}>
            <LogIn size={17} />
            {busy ? trEn("Giriş yapılıyor…", "Signing in…") : trEn("Operatör girişi", "Operator sign in")}
          </button>
        </form>
      )}
      {error && (
        <div role="alert" className="notice warning">
          {error}
        </div>
      )}
    </section>
  );
}
