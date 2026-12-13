import { trEn } from "./language.js";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./SourceApp.jsx";
import "./style.css";
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: false };
  }
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <main className="fatal-error">
        <h1>{trEn("Görünüm yüklenemedi", "Unable to load the view")}</h1>
        <p>
          {trEn("Tarayıcıda kaydedilmiş ölçümler otomatik silinmedi. Sayfayı yenileyerek geri yüklemeyi deneyin.", "Measurements saved in this browser have been preserved. Reload the page to try restoring the view.")}
        </p>
        <button onClick={() => location.reload()}>{trEn("Sayfayı yenile", "Reload page")}</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
