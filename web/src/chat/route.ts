export type ChatRoute = {
  view: "chat";
  mode: "sample" | "live";
  kind: "browse" | "invalid";
};
export function parseChatRoute(raw: string): ChatRoute {
  const valid = /^#?chat(?:\?mode=(sample|live))?$/.exec(raw);
  return {
    view: "chat",
    mode: valid?.[1] === "sample" ? "sample" : "live",
    kind: valid ? "browse" : "invalid",
  };
}
