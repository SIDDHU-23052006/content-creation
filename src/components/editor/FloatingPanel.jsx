import { sanitizeDraft } from "./editorHtml";
import { X, Minus } from "lucide-react";

export default function FloatingPanel({ title, content, onClose, onMinimize }) {
  return <section aria-label={title} className="absolute top-32 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] sm:w-[min(720px,calc(100%-3rem))] backdrop-blur-xl bg-zinc-950/95 border border-white/15 rounded-2xl shadow-2xl z-40">
    <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
      <span className="text-sm font-medium">{title}</span>
      <div className="flex gap-2">
        <button type="button" onClick={onMinimize} aria-label="Minimize preview" className="p-2 hover:bg-white/10 rounded-lg focus-visible:outline-purple-400"><Minus size={16}/></button>
        <button type="button" onClick={onClose} aria-label="Close preview" className="p-2 hover:bg-white/10 rounded-lg focus-visible:outline-purple-400"><X size={16}/></button>
      </div>
    </div>
    <div className="p-4 max-h-[55dvh] overflow-auto text-sm">
      <div dangerouslySetInnerHTML={{ __html: sanitizeDraft(content) }} className="whitespace-pre-wrap break-words [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ml-5"/>
    </div>
  </section>;
}
