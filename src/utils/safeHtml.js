import DOMPurify from "dompurify";

// Keep the editor's formatting while removing scripts, event handlers, and external content.
export function safeEditorHtml(value) {
  return DOMPurify.sanitize(String(value || ""), {
    ALLOWED_TAGS: ["p","br","div","span","b","strong","i","em","u","s","strike","font","blockquote","ol","ul","li","h1","h2","h3","h4","hr","sub","sup","pre","code"],
    ALLOWED_ATTR: ["style","class","align","color","face","size"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}
