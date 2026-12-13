import React from "react";
import { getLanguage, trEn } from "./language.js";

export default function LanguagePicker({ onChange }) {
  return (
    <select
      className="language-picker"
      aria-label={trEn("Dil", "Language")}
      value={getLanguage()}
      onChange={(event) => onChange(event.target.value)}
    >
      <option lang="tr" value="tr">Türkçe</option>
      <option lang="en" value="en">English</option>
    </select>
  );
}
