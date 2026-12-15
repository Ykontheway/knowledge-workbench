import { useEffect } from "react";
import { isReplayPreview } from "../preview";
export function composing(event: KeyboardEvent) { return event.isComposing || event.keyCode === 229; }
export function useWorkbenchShortcuts() {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || composing(event) || event.altKey || event.repeat || !(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        const sample = window.location.hash.includes("sample") || isReplayPreview();
        window.location.hash = `#search?mode=${sample ? "sample" : "live"}`;
        setTimeout(() => document.querySelector<HTMLInputElement>('input[aria-label="查询关键词"], select[aria-label="选择预置查询"]')?.focus(), 100);
      } else if (event.key.toLowerCase() === "s") {
        const save = document.querySelector<HTMLButtonElement>('button[data-shortcut="save"]');
        if (save) { event.preventDefault(); if (!save.disabled) save.click(); }
      } else if (event.key === "Enter") {
        const target = event.target;
        if (target instanceof HTMLElement) {
          const form = target.closest<HTMLFormElement>("form");
          if (form) { event.preventDefault(); form.requestSubmit(); }
        }
      }
    };
    window.addEventListener("keydown", keydown); return () => window.removeEventListener("keydown", keydown);
  }, []);
}
