import type { HashRoute } from "./management/route";
import { isEvaluationRoute, isGuideRoute, isLifecycleRoute } from "./management/route";

/** Only the explicitly selected preview build disables live and mutation routes. */
export function isReplayPreview(mode = import.meta.env.MODE): boolean {
  return mode === "replay";
}

export function initialHash(hash: string, _preview = isReplayPreview()): string {
  return hash || "#home";
}

export function previewRouteAllowed(route: HashRoute, preview = isReplayPreview()): boolean {
  if (!preview) return true;
  if (route.view === "chat") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "tools") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "tasks") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "context") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "comparison") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "document") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "evidence") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "search") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "import") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "library") return route.kind === "invalid" || route.mode === "sample";
  if (route.view === "changes") return false;
  if (isLifecycleRoute(route) || isEvaluationRoute(route) || isGuideRoute(route)) {
    return route.mode === "replay";
  }
  return true;
}
