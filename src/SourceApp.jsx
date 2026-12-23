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
  const [startPage, setStartPage] = useState("");
  function select(value, page = "") {
    try {
      localStorage.setItem("aquatwin-source", value);
    } catch {}
    setStartPage(page);
    setSource(value);
  }
  return source === "demo" ? (
    <App onLanguage={changeLanguage} onOpenApi={(page) => select("api", page)} />
  ) : (
    <Suspense
      fallback={
        <main className="empty-state">
          <p role="status">{trEn("API çalışma alanı yükleniyor…", "Loading API workspace…")}</p>
        </main>
      }
    >
      <ApiWorkspace
        startPage={startPage}
        onLanguage={changeLanguage}
        onOpenDemo={() => select("demo")}
      />
    </Suspense>
  );
}
