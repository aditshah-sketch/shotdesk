import "server-only";

export const config = {
  liveDisabled: () => process.env.SHOTDESK_DISABLE_LIVE === "1",
  gemini: () => ({ apiKey: process.env.GEMINI_API_KEY ?? "", model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" }),
  scrapingbee: () => ({ apiKey: process.env.SCRAPINGBEE_API_KEY ?? "", maxSearches: Math.max(0, Math.min(10, Number(process.env.SCRAPINGBEE_MAX_SEARCHES_PER_RUN ?? 3) || 3)) }),
  newsroom: () => process.env.NEWSROOM_NAME || "ShotDesk Demo Newsroom",
  editorPassword: () => process.env.EDITOR_PASSWORD ?? "",
  // Owner opt-in: a hosted deployment with no password is fully open.
  openAccess: () => process.env.SHOTDESK_OPEN_ACCESS === "1",
  // Any production build behind a public host counts as hosted; there the editor
  // routes stay closed until a password is set (no development bypass).
  isHostedProduction: () => process.env.NODE_ENV === "production" && (!!process.env.VERCEL || process.env.SHOTDESK_HOSTED === "1"),
};

export function capabilitySummary() {
  const g = config.gemini();
  const sb = config.scrapingbee();
  return {
    live: !config.liveDisabled(),
    gemini: !!g.apiKey && !config.liveDisabled(),
    geminiModel: g.model,
    webSearch: !!sb.apiKey && !config.liveDisabled(),
    commons: !config.liveDisabled(),
    openverse: !config.liveDisabled(),
  };
}
