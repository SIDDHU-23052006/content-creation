import { useState, useEffect } from "react";
import { getHistory } from "../../utils/historyStorage";
import { ChevronLeft, ChevronRight, Copy, Check } from "lucide-react";
import { messageHtml } from "./editorHtml";

function plainMessage(msg) {
  const node = document.createElement("div");
  node.innerHTML = messageHtml(msg);
  return node.textContent || "";
}

export default function EditorSidebar({ onOpenMessage, onToggle, initialOpen = true }) {
  const [open, setOpen] = useState(initialOpen);
  const savedHistory = getHistory();
  const history = Array.isArray(savedHistory) ? savedHistory : [];
  const [copiedId, setCopiedId] = useState(null);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => { onToggle(open); }, [open, onToggle]);

  return (
    <aside aria-label="Chat history" className={`fixed top-0 left-0 h-full z-30 transition-all motion-reduce:transition-none backdrop-blur-2xl border-r border-white/10 ${open ? "w-72 max-w-[85vw] bg-zinc-950/95" : "w-12 bg-black/50"}`}>
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label={open ? "Close chat history" : "Open chat history"} className="absolute right-1 top-3 bg-purple-600 w-9 h-9 rounded-lg flex items-center justify-center focus-visible:outline focus-visible:outline-white hover:bg-purple-500">
        {open ? <ChevronLeft size={18}/> : <ChevronRight size={18}/>}
      </button>
      {!open && <div className="h-full flex items-start justify-center pt-24 pointer-events-none"><span className="rotate-90 text-xs opacity-70 tracking-widest">HISTORY</span></div>}
      {open && <div className="p-4 pt-16 overflow-y-auto h-full space-y-4">
        <h2 className="text-sm font-semibold text-white/70">Chat sessions</h2>
        {!history.length && <p className="text-sm text-white/60">No conversations yet.</p>}
        {copyError && <p role="alert" className="text-xs text-red-300">Couldn't copy this draft. Try opening and selecting its text.</p>}
        {history.map(chat => <div key={chat.chatId} className="space-y-3">
          <p className="text-xs text-white/65 font-semibold">{chat.title || "Untitled chat"}</p>
          {(chat.messages || []).filter(m => m.role === "assistant" && m.content).map(msg => {
            const id = `${chat.chatId}/${msg.messageId}`;
            const plain = plainMessage(msg);
            return <div key={id} className="p-3 rounded-xl bg-white/5 border border-white/10 hover:bg-purple-600/15">
              <button type="button" className="block text-left w-full rounded focus-visible:outline focus-visible:outline-purple-400" onClick={() => {
                onOpenMessage(chat.chatId, msg.messageId, msg.content, msg.editedAt);
                if (window.innerWidth < 768) setOpen(false);
              }}><span className="block text-xs line-clamp-3 break-words">{plain.slice(0,120)}</span><span className="text-xs text-purple-300 mt-1 block">Open preview</span></button>
              <button type="button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(plain);
                  setCopiedId(id); setCopyError(false);
                  setTimeout(() => setCopiedId(current => current === id ? null : current), 1200);
                } catch { setCopyError(true); }
              }} className="mt-3 text-xs flex gap-2 items-center text-white/70 hover:text-white rounded focus-visible:outline focus-visible:outline-purple-400">{copiedId === id ? <><Check size={15} className="text-green-400"/>Copied!</> : <><Copy size={15}/>Copy</>}</button>
            </div>;
          })}
        </div>)}
      </div>}
    </aside>
  );
}
