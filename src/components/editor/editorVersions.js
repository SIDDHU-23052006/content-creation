export const MAX_VERSIONS = 20;
const MAX_VERSION_CHARS = 350000;
export const MAX_DRAFT_CHARS = 180000;

// Return copies so a failed storage write can't mutate the live history object.
export function appendVersion(versions, html, savedAt = Date.now(), reason = "Saved") {
  const clean = (Array.isArray(versions) ? versions : []).filter(v =>
    v && typeof v.html === "string" && Number.isFinite(v.savedAt));
  if (clean[0]?.html === html) return clean;
  const next = [{ id: String(savedAt) + "-" + Math.random().toString(36).slice(2, 8), html, savedAt, reason }, ...clean];
  let total = 0;
  return next.filter(v => {
    total += v.html.length;
    return total <= MAX_VERSION_CHARS;
  }).slice(0, MAX_VERSIONS);
}

export function locateMessage(history, chatId, messageId) {
  if (!Array.isArray(history)) return null;
  const chat = history.find(c => String(c.chatId) === String(chatId));
  return chat?.messages?.find(m => String(m.messageId) === String(messageId)) || null;
}

// Detect asynchronous sync/tab changes before overwriting.
export function isSameRevision(message, base) {
  return message && message.content === base.content && (message.editedAt || 0) === (base.editedAt || 0);
}
