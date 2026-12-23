import { useEffect, useState } from "react";
const preference = "aquatwin-theme";

function savedTheme() {
  try {
    return JSON.parse(localStorage.getItem(preference)) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

// One saved theme for both workspaces.
export function useTheme() {
  const [theme, setTheme] = useState(savedTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(preference, JSON.stringify(theme));
    } catch {
      // The current page still changes theme.
    }
  }, [theme]);
  return [theme, setTheme];
}
