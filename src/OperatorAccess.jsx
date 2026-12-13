import { trEn } from "./language.js";
import React, { useEffect, useState } from "react";
import { planningRequest } from "./planning.js";

export function useOperator() {
  const [session, setSession] = useState({
    enabled: false,
    authenticated: false,
    csrf_token: null,
    loading: true,
    error: "",
  });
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
  }, []);
  return { session, setSession };
}

export default function OperatorAccess({ operator }) {
  const { session, setSession } = operator;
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
      <h2>{trEn("Görev planlama", "Mission planning")}</h2>
      {session.loading ? (
        <p role="status">{trEn("Operatör erişimi kontrol ediliyor…", "Checking operator access…")}</p>
      ) : session.error ? (
        <p role="alert">{session.error}</p>
      ) : !session.enabled ? (
        <p>
          {trEn("Bu sunucuda görev planlama girişi etkin değil. Sunucu yöneticisinin operatör erişimini ayarlaması gerekiyor. Ölçümleri okumaya devam edebilirsiniz.", "Mission-planning access is not enabled on this server. The server administrator must configure operator access. You can continue reading measurements.")}
        </p>
      ) : session.authenticated ? (
        <div className="plan-actions">
          <p role="status">{trEn("Operatör oturumu açık", "Operator signed in")}</p>
          <button className="btn" onClick={logout} disabled={busy}>
            {trEn("Oturumu kapat", "Sign out")}
          </button>
        </div>
      ) : (
        <form className="plan-actions" onSubmit={submit}>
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
          <button className="btn" disabled={busy}>
            {busy ? trEn("Giriş yapılıyor…", "Signing in…") : trEn("Operatör girişi", "Operator sign in")}
          </button>
          <p>
            {trEn("Plan oluşturmak ve düzenlemek için giriş yapın. Cihaz token’ı kullanılmaz.", "Sign in to create and edit plans. The device token is not used.")}
          </p>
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
