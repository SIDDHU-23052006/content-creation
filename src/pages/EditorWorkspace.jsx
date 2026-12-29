import { workspaceStorage, getWorkspaceSession } from "../services/workspaceStorage.js";
import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getHistory } from "../utils/historyStorage";
import { appendVersion, locateMessage, isSameRevision, MAX_DRAFT_CHARS } from "../components/editor/editorVersions";
import { sanitizeDraft, messageHtml } from "../components/editor/editorHtml";
import EditorSidebar from "../components/editor/EditorSidebar";
import FloatingPanel from "../components/editor/FloatingPanel";
import PanelTabs from "../components/editor/PanelTabs";
import { Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, List, ListOrdered, Undo2, Redo2, Quote, Save, History, ArrowLeft, Download, CheckCircle, AlertCircle, X } from "lucide-react";

const commands = [
  ["bold", Bold, "Bold", "Ctrl+B"], ["italic", Italic, "Italic", "Ctrl+I"], ["underline", Underline, "Underline", "Ctrl+U"],
  ["justifyLeft", AlignLeft, "Align left", "Ctrl+L"], ["justifyCenter", AlignCenter, "Center", "Ctrl+E"], ["justifyRight", AlignRight, "Align right", "Ctrl+R"],
  ["insertUnorderedList", List, "Bulleted list", "Ctrl+Shift+8"], ["insertOrderedList", ListOrdered, "Numbered list", "Ctrl+Shift+7"],
  ["formatBlock", Quote, "Block quote", "Ctrl+Shift+Q", "blockquote"], ["undo", Undo2, "Undo", "Ctrl+Z"], ["redo", Redo2, "Redo", "Ctrl+Y"]
];
const toolbarButton = "shrink-0 rounded-lg border border-white/15 p-2.5 hover:bg-purple-600/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-400 transition";
const historyKey = "creator_chat_history";

export default function EditorWorkspace() {
  const { state } = useLocation();
  const { chatId, messageId } = state || {};
  const navigate = useNavigate();
  const editorRef = useRef(null);
  const working = useRef(null);
  const timer = useRef(null);
  const selectedRange = useRef(null);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [panels, setPanels] = useState([]);
  const [tabs, setTabs] = useState([]);
  const [font, setFont] = useState("Calibri");
  const [size, setSize] = useState("3");
  const [status, setStatus] = useState("Loading");
  const [error, setError] = useState("");
  const [versions, setVersions] = useState([]);
  const [showVersions, setShowVersions] = useState(false);
  const [available, setAvailable] = useState(false);

  const persist = useCallback((reason = "Autosaved", silent = false) => {
    clearTimeout(timer.current);
    const work = working.current;
    if (!work || !editorRef.current) return true;
    if (work.workspaceId !== getWorkspaceSession().user?.id) return false;
    const html = sanitizeDraft(editorRef.current.innerHTML);
    if (html === work.lastSaved) {
      if (!silent) { setStatus("Saved on this device"); setError(""); }
      return true;
    }
    try {
      if (html.length > MAX_DRAFT_CHARS) throw new Error("This draft is too large to autosave. Download a recovery copy before leaving.");
      const raw = workspaceStorage.getItem(historyKey);
      const history = JSON.parse(raw || "[]");
      const message = locateMessage(history, work.chatId, work.messageId);
      if (!message) throw new Error("This conversation is no longer available. Download your draft to keep your changes.");
      if (!isSameRevision(message, work.base)) throw new Error("This draft changed in another tab or during sync. Download your unsaved version to avoid overwriting those changes.");
      const savedAt = Date.now();
      let next = Array.isArray(message.editorVersions) ? message.editorVersions : [];
      // Preserve the original version on the first edit, along with later checkpoints.
      next = appendVersion(next, work.lastSaved, work.base.editedAt || savedAt, "Previous version");
      next = appendVersion(next, html, savedAt, reason);
      message.content = html;
      message.editedAt = savedAt;
      message.editorVersions = next;
      workspaceStorage.setItem(historyKey, JSON.stringify(history));
      work.lastSaved = html;
      work.base = { content: html, editedAt: savedAt };
      if (!silent) {
        setVersions(next);
        setError("");
        setStatus("Saved on this device");
      }
      return true;
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Could not autosave this draft. Download a recovery copy.");
        setStatus("Not saved");
      }
      return false;
    }
  }, []);

  useLayoutEffect(() => {
    setAvailable(false);
    setError("");
    setStatus("Loading");
    working.current = null;
    selectedRange.current = null;
    setVersions([]);
    const message = locateMessage(getHistory(), chatId, messageId);
    if (!message || !editorRef.current) {
      setStatus("No draft selected");
      return;
    }
    const html = messageHtml(message);
    editorRef.current.innerHTML = html;
    working.current = { chatId, messageId, workspaceId:getWorkspaceSession().user?.id, lastSaved: html, base: { content: message.content, editedAt: message.editedAt || 0 } };
    setAvailable(true);
    setVersions(Array.isArray(message.editorVersions) ? message.editorVersions : []);
    setStatus("Saved on this device");
    return () => { persist("Autosaved", true); };
  }, [chatId, messageId, persist]);

  const modified = useCallback(() => {
    if (!working.current) return;
    clearTimeout(timer.current);
    setStatus("Saving…");
    timer.current = setTimeout(() => persist(), 700);
  }, [persist]);

  useEffect(() => {
    const rememberSelection = () => {
      const selection = window.getSelection();
      if (!selection?.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (editorRef.current?.contains(range.commonAncestorContainer)) selectedRange.current = range.cloneRange();
    };
    const flush = () => { if (document.visibilityState === "hidden") persist("Autosaved"); };
    const leaving = event => {
      if (!persist("Autosaved", true)) { event.preventDefault(); event.returnValue = ""; }
    };
    document.addEventListener("selectionchange", rememberSelection);
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("beforeunload", leaving);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("selectionchange", rememberSelection);
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("beforeunload", leaving);
    };
  }, [persist]);

  function exec(command, value = null) {
    const editor = editorRef.current;
    if (!working.current || !editor) return;
    editor.focus();
    const selection = window.getSelection();
    const range = selectedRange.current;
    if (range && editor.contains(range.commonAncestorContainer) && selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    document.execCommand("styleWithCSS", false, false);
    document.execCommand(command, false, value);
    modified();
  }

  const onKeyDown = (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "s") { event.preventDefault(); persist("Saved manually"); return; }
    if (key === "l" || key === "e" || key === "r") {
      if (!event.shiftKey) { event.preventDefault(); exec({ l:"justifyLeft",e:"justifyCenter",r:"justifyRight" }[key]); }
    } else if (event.shiftKey && (event.code === "Digit8" || event.code === "Digit7" || key === "q")) {
      event.preventDefault();
      if (key === "q") exec("formatBlock", "blockquote");
      else exec(event.code === "Digit8" ? "insertUnorderedList" : "insertOrderedList");
    }
  };

  const onPaste = event => {
    if (!working.current) return;
    event.preventDefault();
    const html = event.clipboardData.getData("text/html");
    if (html) document.execCommand("insertHTML", false, sanitizeDraft(html));
    else document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
    modified();
  };

  const onDrop = event => {
    // A drop can bypass the paste handler; never insert unsanitized HTML/files.
    event.preventDefault();
    if (!working.current) return;
    const html = event.dataTransfer.getData("text/html");
    const plain = event.dataTransfer.getData("text/plain");
    if (html) exec("insertHTML", sanitizeDraft(html));
    else if (plain) exec("insertText", plain);
  };

  const downloadRecovery = () => {
    const safe = sanitizeDraft(editorRef.current?.innerHTML || "");
    const blob = new Blob(["<!doctype html><html><head><meta charset=\"utf-8\"><title>Info Creator draft recovery</title></head><body>", safe, "</body></html>"], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "info-creator-draft.html";
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function restore(version) {
    if (!persist("Before restore")) return;
    editorRef.current.innerHTML = sanitizeDraft(version.html);
    selectedRange.current = null;
    persist("Restored version");
    editorRef.current.focus();
  }

  function goBack() {
    if (!persist("Saved manually")) return;
    // A direct editor visit has no conversation to go back to.
    if (!chatId) navigate("/home");
    else navigate(-1);
  }

  const openPanel = (cid, mid, content, editedAt) => {
    const id = `${cid}/${mid}`;
    setTabs(prev => prev.filter(p => p.id !== id));
    setPanels(prev => prev.some(p => p.id === id) ? prev : [...prev, { id, title: "Generated Content", content: editedAt ? sanitizeDraft(content) : messageHtml({ content }) }]);
  };
  function minimize(panel) {
    setPanels(prev => prev.filter(p => p.id !== panel.id));
    setTabs(prev => [...prev.filter(p => p.id !== panel.id), panel]);
  }

  return (
    <div className="h-[100dvh] relative bg-zinc-950 text-white overflow-hidden">
      <div className="absolute inset-0 bg-cover bg-center pointer-events-none" style={{ backgroundImage: "url('/editor.jpg')" }} />
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm pointer-events-none" />
      <EditorSidebar onOpenMessage={openPanel} onToggle={setSidebarOpen} initialOpen={sidebarOpen} />
      <main className={`absolute inset-y-0 right-0 left-12 flex flex-col min-w-0 transition-all motion-reduce:transition-none ${sidebarOpen ? "md:left-72" : ""}`}>
        <header className="relative z-20 bg-black/80 backdrop-blur-xl border-b border-white/10 px-2 sm:px-4 py-2">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button className={toolbarButton} onClick={goBack} aria-label="Save and go back" title="Save and go back"><ArrowLeft size={17}/></button>
            <div className="flex-1 min-w-[8rem]">
              <p className="font-semibold text-sm">Document editor</p>
              <p className="text-xs text-white/70 flex gap-1 items-center" role="status" aria-live="polite">{status === "Saved on this device" ? <CheckCircle size={13} className="text-green-400"/> : status === "Not saved" ? <AlertCircle size={13} className="text-red-400"/> : null}{status}</p>
            </div>
            <button className={toolbarButton} onClick={() => setShowVersions(v => !v)} disabled={!available} aria-expanded={showVersions} aria-label="Version history" title="Version history"><History size={17}/></button>
            <button className="shrink-0 flex items-center gap-2 rounded-lg bg-purple-600 hover:bg-purple-500 px-3 py-2 text-sm disabled:opacity-50" onClick={() => persist("Saved manually")} disabled={!available} title="Save changes (Ctrl+S)"><Save size={16}/><span>Save</span></button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap pt-2 pb-1" role="group" aria-label="Document formatting controls">
            <select className="shrink-0 bg-zinc-900 border border-white/15 rounded-lg px-2 py-2 text-sm focus-visible:outline-purple-400" aria-label="Font family" value={font} onChange={e => {setFont(e.target.value); exec("fontName", e.target.value);}} disabled={!available}>
              {["Calibri", "Arial", "Times New Roman", "Georgia", "Verdana"].map(name=><option key={name}>{name}</option>)}
            </select>
            <select className="shrink-0 bg-zinc-900 border border-white/15 rounded-lg px-2 py-2 text-sm focus-visible:outline-purple-400" aria-label="Font size" value={size} onChange={e => {setSize(e.target.value);exec("fontSize", e.target.value);}} disabled={!available}>
              {[["2","12"],["3","14"],["4","16"],["5","18"],["6","24"],["7","32"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}
            </select>
            {commands.map(([command,Icon,label,shortcut,value]) => <button key={command} className={toolbarButton} disabled={!available} aria-label={label} title={`${label} (${shortcut})`} onMouseDown={e => e.preventDefault()} onClick={()=>exec(command,value)}><Icon size={16}/></button>)}
          </div>
          {error && <div role="alert" className="mt-2 rounded-lg bg-red-950/70 border border-red-400/35 p-3 text-xs text-red-100 flex flex-wrap gap-2 items-center"><span className="flex-1 min-w-[10rem]">{error}</span><button className="underline flex gap-1 items-center" onClick={downloadRecovery}><Download size={14}/> Recovery copy</button><button className="underline" onClick={()=>persist("Retry")}>Retry</button><button className="underline" onClick={()=>{ if (window.confirm("Leave without saving these changes? You can download a recovery copy first.")) { working.current = null; navigate(chatId ? -1 : "/home"); } }}>Leave without saving</button></div>}
        </header>

        <div className="relative flex-1 min-h-0 overflow-auto p-3 sm:p-6">
          {!available && <div className="p-6 mx-auto max-w-xl text-sm bg-black/50 rounded-xl">Choose a generated response from your conversation to start editing. <button className="underline text-purple-300 ml-2" onClick={()=>navigate("/home")}>Return to workspace</button></div>}
          <div className={`relative mx-auto w-full max-w-[820px] min-h-[70vh] bg-white/10 backdrop-blur-2xl border border-white/20 rounded-xl shadow-2xl p-4 sm:p-10 lg:p-14 ${available ? "" : "hidden"}`}>
            <div ref={editorRef} contentEditable={available} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Editable document" tabIndex={0} spellCheck className="min-h-[65vh] outline-none text-[15px] sm:text-[17px] leading-8 caret-purple-400 selection:bg-purple-500/40 whitespace-pre-wrap break-words focus-visible:ring-1 focus-visible:ring-purple-400/30 [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ml-6 [&_blockquote]:border-l-4 [&_blockquote]:border-purple-400 [&_blockquote]:pl-4" onInput={modified} onKeyDown={onKeyDown} onPaste={onPaste} onDrop={onDrop} onBlur={()=>persist()}/>
          </div>
        </div>
        <PanelTabs tabs={tabs} onRestore={panel=>{setTabs(prev=>prev.filter(p=>p.id!==panel.id));setPanels(prev=>[...prev,panel]);}}/>
        {showVersions && <aside className="absolute z-40 top-20 right-2 max-w-[calc(100%-1rem)] w-80 rounded-2xl border border-white/15 bg-zinc-950 shadow-xl p-4" aria-label="Version history">
          <div className="flex justify-between items-center"><h2 className="font-semibold">Version history</h2><button className={toolbarButton} aria-label="Close version history" onClick={()=>setShowVersions(false)}><X size={16}/></button></div>
          <p className="text-xs text-white/60 mt-2 mb-3">Recent local snapshots. Restore creates a new version and keeps the current draft.</p>
          <div className="max-h-[50vh] overflow-auto space-y-2">
            {!versions.length && <p className="text-sm text-white/60">Versions appear after your first edit.</p>}
            {versions.map((version,i)=><div className="p-3 bg-white/5 rounded-lg flex gap-2 items-center" key={version.id || i}><div className="flex-1"><p className="text-xs font-medium">{i===0?"Latest checkpoint":version.reason || "Earlier version"}</p><p className="text-xs text-white/50">{new Date(version.savedAt).toLocaleString()}</p></div><button className="text-xs text-purple-300 underline disabled:opacity-40" onClick={()=>restore(version)} disabled={i===0 && status === "Saved on this device"}>Restore</button></div>)}
          </div>
        </aside>}
      </main>
      {panels.map(panel=><FloatingPanel key={panel.id} title={panel.title} content={panel.content} onClose={()=>setPanels(prev=>prev.filter(p=>p.id!==panel.id))} onMinimize={()=>minimize(panel)}/>)}
    </div>
  );
}
