"use client";
import { useEffect, useState } from "react";

type Scheme = "light" | "dark" | "system";
const KEY = "gf-appearance";
export function useAppearance() {
  const [scheme, choose] = useState<Scheme>("system");
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      let value: Scheme = "system";
      try {
        const saved = localStorage.getItem(KEY);
        if (saved === "light" || saved === "dark") value = saved;
      } catch {}
      change(value, false);
    }
    apply();
    media.addEventListener("change", apply);
    window.addEventListener("storage", apply);
    return () => {
      media.removeEventListener("change", apply);
      window.removeEventListener("storage", apply);
    };
  }, []);
  function change(value: Scheme, persist = true) {
    const dark =
      value === "dark" || (value === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    const tag = document.querySelector('meta[name="theme-color"]');
    tag?.setAttribute("content", dark ? "#151f32" : "#ffffff");
    choose(value);
    if (persist)
      try {
        localStorage.setItem(KEY, value);
      } catch {}
  }
  function toggle() {
    change(document.documentElement.classList.contains("dark") ? "light" : "dark");
  }
  return { scheme, toggle, automatic: () => change("system") };
}
