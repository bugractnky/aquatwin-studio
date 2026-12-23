import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useRef, useState } from "react";
import { Menu, Moon, Sun, Waves, X } from "lucide-react";
import LanguagePicker from "./LanguagePicker.jsx";

// Sidebar, header and phone menu shared by the demo and the API workspace.
export default function Shell({
  site,
  groups,
  page,
  onNavigate,
  sidebarBottom,
  place,
  title,
  actions,
  theme,
  onTheme,
  onLanguage,
  children,
}) {
  const [menu, setMenu] = useState(false);
  const menuButton = useRef(null),
    sidebarRef = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const side = sidebarRef.current;
    const items = [...side.querySelectorAll("button,a[href]")].filter(
      (el) => el.getClientRects().length,
    );
    items[0]?.focus();
    const handler = (e) => {
      if (e.key === "Escape") {
        setMenu(false);
        return;
      }
      if (e.key === "Tab") {
        const first = items[0],
          last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      menuButton.current?.focus();
    };
  }, [menu]);
  function go(value) {
    setMenu(false);
    onNavigate(value);
  }
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {trEn("Ana içeriğe geç", "Skip to main content")}
      </a>
      <aside
        ref={sidebarRef}
        className={`sidebar ${menu ? "opened" : ""}`}
        aria-label={trEn("Ana gezinme", "Main navigation")}
      >
        <a
          className="brand"
          href="#main-content"
          onClick={() => go(groups[0].tabs[0][0])}
        >
          <span>
            <Waves size={26} />
          </span>
          <strong>
            Aqua<span>Twin</span>
          </strong>
        </a>
        <button
          className="mobile-close icon-btn"
          aria-label={trEn("Menüyü kapat", "Close menu")}
          onClick={() => setMenu(false)}
        >
          <X />
        </button>
        <div className="workspace">{site}</div>
        {groups.map(({ caption, tabs }) => (
          <React.Fragment key={caption}>
            <span className="nav-caption">{caption}</span>
            <nav aria-label={caption}>
              {tabs.map(([key, Icon, label]) => (
                <button
                  key={key}
                  aria-current={page === key ? "page" : undefined}
                  className={page === key ? "active" : ""}
                  onClick={() => go(key)}
                >
                  <Icon size={19} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          </React.Fragment>
        ))}
        <div className="sidebar-bottom">
          {sidebarBottom(go)}
          <small className="version">AquaTwin Studio · v0.2</small>
        </div>
      </aside>
      {menu && (
        <button
          className="menu-backdrop"
          aria-label={trEn("Menüyü kapat", "Close menu")}
          onClick={() => setMenu(false)}
        />
      )}
      <div className="main-shell">
        <header className="app-header">
          <div className="header-title">
            <button
              ref={menuButton}
              className="icon-btn mobile-menu"
              aria-label={trEn("Menüyü aç", "Open menu")}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Menu />
            </button>
            <span>
              {place} <span className="slash">/</span> <strong>{title}</strong>
            </span>
          </div>
          <div className="header-actions">
            <LanguagePicker onChange={onLanguage} />
            {actions}
            <button
              className="btn theme-btn"
              aria-label={(isEnglish() ? `Switch to ${theme === "light" ? "dark" : "light"} theme` : `${theme === "light" ? "Koyu" : "Açık"} temaya geç`)}
              onClick={() => onTheme(theme === "light" ? "dark" : "light")}
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
              <span>{theme === "light" ? trEn("Koyu tema", "Dark theme") : trEn("Açık tema", "Light theme")}</span>
            </button>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
