import { trEn, getLanguage, setLanguage } from "./language.js";
import React, { lazy, Suspense, useState } from "react";
import App from "./App.jsx";
const ApiWorkspace = lazy(() => import("./ApiWorkspace.jsx"));
export default function SourceApp() {
  const [, renderLanguage] = useState(getLanguage);
  function changeLanguage(next) {
    setLanguage(next);
    renderLanguage(getLanguage());
  }
  const [source, setSource] = useState(() => {
    try {
      return localStorage.getItem("aquatwin-source") === "api" ? "api" : "demo";
    } catch {
      return "demo";
    }
  });
  function select(value) {
    try {
      localStorage.setItem("aquatwin-source", value);
    } catch {}
    setSource(value);
  }
  return source === "demo" ? (
    <App onLanguage={changeLanguage} onOpenApi={() => select("api")} />
  ) : (
    <Suspense
      fallback={
        <main className="api-workspace">
          <h1>{trEn("API çalışma alanı yükleniyor…", "Loading API workspace…")}</h1>
        </main>
      }
    >
      <ApiWorkspace onLanguage={changeLanguage} onOpenDemo={() => select("demo")} />
    </Suspense>
  );
}
