import { safeEditorHtml } from "../../utils/safeHtml";

// Allow only the formatting this toolbar creates. Discard arbitrary classes,
// positioning, images, links and CSS capable of fetching external resources.
export function sanitizeDraft(html) {
  const template = document.createElement("template");
  template.innerHTML = safeEditorHtml(html);
  const allowedStyles = ["font-family", "font-size", "font-weight", "font-style", "text-decoration", "text-decoration-line", "text-align", "color", "background-color", "vertical-align"];
  template.content.querySelectorAll("*").forEach(node => {
    node.removeAttribute("class");
    if (node.hasAttribute("style")) {
      const safe = allowedStyles.map(name => {
        const value = node.style.getPropertyValue(name);
        return value && !/[\\();]/.test(value) && !/url|expression|@import/i.test(value) ? [name, value] : null;
      }).filter(Boolean);
      node.removeAttribute("style");
      safe.forEach(([name, value]) => node.style.setProperty(name, value));
    }
  });
  return template.innerHTML;
}

export function messageHtml(message) {
  if (message.editedAt) return sanitizeDraft(message.content);
  const div = document.createElement("div");
  div.textContent = String(message.content || "");
  return div.innerHTML;
}
