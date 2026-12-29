import { useState, useEffect, useRef, useContext } from "react";
import { generateContent, fetchGenerationStatus } from "../../services/aiService";
import { PromptContext } from "../../context/PromptContext";
import { Send, Paperclip, ChevronDown, Sparkles, Square, RefreshCw, Zap } from "lucide-react";
import { parseBulkInput } from "../../utils/bulkProcessor";

const PROVIDERS = [
  { id: "openai", name: "OpenAI" },
  { id: "gemini", name: "Gemini" },
  { id: "mistral", name: "Mistral" },
];
const field = "w-full rounded-lg px-3 py-2 bg-white dark:bg-zinc-900 border border-black/15 dark:border-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-500";
const control = "rounded-lg px-3 py-2 min-h-10 inline-flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-500 disabled:opacity-50 disabled:cursor-not-allowed";
const initialPreferences = { tone: "", audience: "", keywords: "", length: "" };

export default function PromptBox({
  selectedType, reuseParams, chatId, onClearType, onSubmit, onResult,
  setActiveChatId, isNewSession, setIsNewSession, selectedVariation,
  activeTemplate, onRemoveTemplate, disabled = false, advancedMode = false,
}) {
  const [prompt, setPrompt] = useState("");
  const [preferences, setPreferences] = useState(initialPreferences);
  const [showOptions, setShowOptions] = useState(false);
  const [model, setModel] = useState("openai");
  const [status, setStatus] = useState(null);
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(false);
  const [variations, setVariations] = useState([]);
  const [variationMeta, setVariationMeta] = useState(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const requestRef = useRef(null);
  const statusRequestRef = useRef(null);
  const isGeneral = selectedType === "General";
  const { setFinalPrompt, editablePrompt, hasCustomPrompt, resetPromptPanel } = useContext(PromptContext);

  async function refreshStatus() {
    statusRequestRef.current?.abort();
    const controller = new AbortController();
    statusRequestRef.current = controller;
    setCheckingStatus(true);
    const next = await fetchGenerationStatus(controller.signal);
    if (controller.signal.aborted) return;
    setStatus(next);
    setCheckingStatus(false);
    if (next?.ready) {
      setModel(current => next.providers?.[current]?.configured
        ? current
        : PROVIDERS.find(p => next.providers?.[p.id]?.configured)?.id || current);
    }
  }
  useEffect(() => {
    refreshStatus();
    return () => {
      statusRequestRef.current?.abort();
      requestRef.current?.abort();
    };
  }, []);
  useEffect(() => {
    requestRef.current?.abort();
  }, [chatId, selectedType]);
  useEffect(() => {
    if (!reuseParams?.fromTemplate) {
      setPrompt("");
      setPreferences(initialPreferences);
      setShowOptions(false);
      setNotice("");
      setRetry(false);
    }
    setVariations([]);
    if (selectedType) inputRef.current?.focus();
  }, [selectedType]);

  useEffect(() => {
    if (!reuseParams) return;
    setPrompt(reuseParams.topic || "");
    if (!reuseParams.fromTemplate) {
      setPreferences({
        tone: reuseParams.tone || "", audience: reuseParams.audience || "",
        keywords: reuseParams.keywords || "", length: reuseParams.length || "",
      });
      setShowOptions(!isGeneral);
    }
  }, [reuseParams, isGeneral]);

  useEffect(() => {
    setVariations([]);
    setVariationMeta(null);
  }, [prompt, selectedType, preferences, model, activeTemplate]);

  useEffect(() => {
    if (!selectedType || hasCustomPrompt) return;
    setFinalPrompt(`CONTENT TYPE: ${selectedType}\n\nUSER INPUT:\n${prompt || "[Enter a topic]"}\n\nTONE: ${preferences.tone || "Default"}\nAUDIENCE: ${preferences.audience || "General"}\nKEYWORDS: ${preferences.keywords || "None"}\nLENGTH: ${preferences.length || "Medium"}\n\n${activeTemplate ? "TEMPLATE:\n" + activeTemplate.structure : ""}`);
  }, [prompt, preferences, selectedType, activeTemplate, hasCustomPrompt, setFinalPrompt]);

  const blocked = status?.ready === false;
  const canGenerate = !disabled && !busy && !blocked && !!selectedType && !!prompt.trim();
  const setPreference = (key, value) => setPreferences(prev => ({ ...prev, [key]: value }));

  async function handleTextFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.(txt|csv)$/i.test(file.name) || file.size > 100_000) {
      setNotice("Choose a TXT or CSV file smaller than 100 KB. Image, PDF and ZIP analysis is not supported.");
      return;
    }
    try {
      const content = await file.text();
      setPrompt(prev => [prev.trim(), content.trim()].filter(Boolean).join("\n\n"));
      setNotice("Text imported into your prompt. Review it before generating.");
      inputRef.current?.focus();
    } catch {
      setNotice("The file could not be read. Try copying its text into the prompt.");
    }
  }

  async function handleGenerate(variationMode = false) {
    if (!canGenerate || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(variationMode ? "variations" : "generation");
    setNotice("");
    setRetry(false);
    setVariations([]);
    const originalTopic = prompt.trim();
    const tasks = isGeneral && !variationMode ? parseBulkInput(originalTopic) : [{ topic: originalTopic, detectedType: selectedType }];
    let failed = false;
    let remaining = tasks.map(t => t.topic);
    try {
      for (const task of tasks) {
        if (controller.signal.aborted) break;
        const type = task.detectedType || selectedType;
        if (!variationMode) onSubmit?.(task.topic, { ...preferences, type });
        const result = await generateContent({
          chatId: isGeneral || isNewSession || variationMode ? null : chatId,
          type, topic: task.topic, ...preferences, model,
          manualPrompt: hasCustomPrompt ? editablePrompt : null,
          selectedTemplate: activeTemplate?.structure || null,
          lockedVariationHint: selectedVariation ? `Use this variation as inspiration:\n${selectedVariation}` : "",
          variationMode,
          signal: controller.signal,
          persist: !variationMode,
        });
        if (result.failed || result.cancelled) failed = true;
        const meta = { provider: result.provider, model: result.model, fallback: result.fallback, failed: result.failed, cancelled: result.cancelled };
        if (variationMode) {
          if (!failed) {
            const parts = result.content.split(/===\s*VARIATION\s*[A-Z]\s*===/i).map(v => v.trim()).filter(Boolean);
            if (parts.length > 1) {
              setVariations(parts);
              setVariationMeta(meta);
            } else {
              failed = true;
              setNotice("The provider did not return separate variations. Try again.");
            }
          }
        } else {
          onResult?.(result.content, result.chatId, meta);
          if (!failed && !isGeneral && isNewSession && result.chatId) {
            setActiveChatId?.(result.chatId);
            setIsNewSession?.(false);
          }
        }
        if (failed) {
          if (result.failed || result.cancelled) setNotice(result.cancelled ? "Stopped waiting. Your prompt is retained." : result.content);
          setRetry(true);
          break;
        }
        remaining.shift();
      }
      if (controller.signal.aborted) {
        failed = true;
        setNotice("Stopped waiting. Your unfinished prompt is retained.");
        setRetry(true);
      }
      if (!variationMode && !failed) {
        setPrompt("");
        resetPromptPanel();
      } else if (isGeneral && !variationMode && remaining.length) {
        setPrompt(remaining.join("\n"));
      }
    } catch {
      setNotice("Something went wrong. Your prompt is retained; please retry.");
      setRetry(true);
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setBusy(null);
    }
  }

  const providerLabel = status?.providers?.[model]?.configured ? "Configured" : status ? "Not configured" : "Not verified";
  return (
    <section className="w-full min-w-0 rounded-2xl bg-gray-100/90 dark:bg-zinc-900/90 p-3 sm:p-5" aria-label="Content composer">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
        <label htmlFor="composer-topic" className="text-sm font-semibold">{isGeneral ? "Topics" : "Your prompt"}</label>
        {selectedType && <button type="button" disabled={!!busy} onClick={onClearType} title="Change content type" className={control + " text-xs bg-purple-500/10 text-purple-700 dark:text-purple-300"}>
          {selectedType} <ChevronDown size={14} aria-hidden="true" />
        </button>}
      </div>
      <textarea id="composer-topic" ref={inputRef} value={prompt} rows={4}
        onChange={e => { setPrompt(e.target.value); setRetry(false); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && busy) requestRef.current?.abort();
          if (e.key === "Enter" && !e.shiftKey && (!isGeneral || e.ctrlKey || e.metaKey) && selectedType) {
            e.preventDefault();
            handleGenerate();
          }
        }}
        disabled={disabled || !!busy || !selectedType}
        placeholder={isGeneral ? "Enter one topic per line" : selectedType ? `What should your ${selectedType} be about? Example: announce a new project to my network.` : "Choose a content type above to start"}
        aria-describedby="composer-help composer-status"
        className={field + " resize-y min-h-24 text-base leading-relaxed placeholder:text-gray-500 dark:placeholder:text-gray-400"}
      />
      <div id="composer-help" className="flex justify-between gap-2 flex-wrap text-xs text-gray-600 dark:text-gray-400 mt-1">
        <span>{isGeneral ? "Ctrl/⌘ + Enter to generate" : "Enter to generate · Shift + Enter for a new line"}</span>
        <span>{prompt.length.toLocaleString()} characters</span>
      </div>
      {activeTemplate && <div className="mt-3 flex items-center gap-2 flex-wrap text-sm rounded-xl bg-purple-500/10 p-3">
        <Sparkles size={16} aria-hidden="true"/><span className="flex-1 font-medium">{activeTemplate.title}</span>
        <button type="button" disabled={!!busy} onClick={onRemoveTemplate} className={control}>Remove</button>
        <button type="button" disabled={!!busy} onClick={() => window.dispatchEvent(new Event("openTemplates"))} className={control}>Change</button>
      </div>}
      {selectedType && !isGeneral && <div className="mt-3">
        <button type="button" disabled={!!busy} aria-expanded={showOptions} aria-controls="composer-preferences"
          onClick={() => setShowOptions(v => !v)} className={control + " text-sm text-purple-700 dark:text-purple-300"}>
          {showOptions ? "Hide writing preferences" : "Writing preferences (optional)"} <ChevronDown size={16} aria-hidden="true" className={showOptions ? "rotate-180" : ""}/>
        </button>
        {showOptions && <fieldset id="composer-preferences" disabled={!!busy} className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <legend className="sr-only">Writing preferences</legend>
          <label className="text-xs space-y-1">Tone<select value={preferences.tone} onChange={e => setPreference("tone", e.target.value)} className={field}><option value="">Use profile default</option>{["Professional","Casual","Friendly","Persuasive"].map(v => <option key={v}>{v}</option>)}</select></label>
          <label className="text-xs space-y-1">Audience<input value={preferences.audience} onChange={e => setPreference("audience", e.target.value)} placeholder="e.g. students" className={field}/></label>
          <label className="text-xs space-y-1">Keywords<input value={preferences.keywords} onChange={e => setPreference("keywords", e.target.value)} placeholder="Comma separated" className={field}/></label>
          <label className="text-xs space-y-1">Length<select value={preferences.length} onChange={e => setPreference("length", e.target.value)} className={field}><option value="">Default</option>{["Short","Medium","Long"].map(v => <option key={v}>{v}</option>)}</select></label>
        </fieldset>}
      </div>}
      <div id="composer-status" className="mt-3 p-3 rounded-xl bg-white/70 dark:bg-white/5 border border-black/10 dark:border-white/10">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p role="status" className="text-xs">{checkingStatus ? "Checking AI availability…" : blocked ? (status?.reason || "AI generation unavailable. Please try again later.") : status ? "AI configured · provider availability may vary" : "AI availability could not be verified."}</p>
          <button type="button" disabled={checkingStatus || !!busy} onClick={refreshStatus} aria-label="Refresh AI availability" className={control + " text-xs"}><RefreshCw size={14} aria-hidden="true"/> Refresh</button>
        </div>
        <label className="text-xs inline-flex flex-wrap items-center gap-2">Preferred AI
          <select value={model} disabled={!!busy} onChange={e => setModel(e.target.value)} className={field + " !w-auto"}>
            {PROVIDERS.map(p => <option key={p.id} value={p.id} disabled={status && !status.providers?.[p.id]?.configured}>{p.name}{status ? status.providers?.[p.id]?.configured ? " · configured" : " · unavailable" : ""}</option>)}
          </select>
          <span>{providerLabel}</span>
        </label>
        <p className="text-xs mt-2 text-gray-600 dark:text-gray-400">If the preferred provider fails, the server may try another configured provider. The response identifies which generated it.</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input ref={fileInputRef} type="file" accept=".txt,.csv" onChange={handleTextFile} className="hidden"/>
        <button type="button" disabled={!!busy || disabled || !selectedType} onClick={() => fileInputRef.current?.click()} title="Import TXT or CSV into your prompt" className={control + " text-sm text-purple-700 dark:text-purple-300"}><Paperclip size={16} aria-hidden="true"/> Import text</button>
        {advancedMode && !isGeneral && <button type="button" disabled={!canGenerate} onClick={() => handleGenerate(true)} className={control + " text-sm bg-amber-500/10 text-amber-800 dark:text-amber-300"}><Zap size={16} aria-hidden="true"/> Variations</button>}
        {busy ? <button type="button" onClick={() => requestRef.current?.abort()} className={control + " ml-auto bg-gray-200 dark:bg-zinc-700"}><Square size={14} aria-hidden="true"/> Stop waiting</button> :
        <button type="button" onClick={() => handleGenerate()} disabled={!canGenerate} className={control + " ml-auto bg-purple-600 text-white hover:bg-purple-700 font-medium"}><Send size={16} aria-hidden="true"/> {retry ? "Retry" : "Generate"}</button>}
      </div>
      {busy && <p role="status" className="mt-3 text-sm flex items-center gap-2"><span className="w-4 h-4 rounded-full border-2 border-purple-500 border-t-transparent motion-safe:animate-spin" aria-hidden="true"/> {busy === "variations" ? "Generating variations…" : "Waiting for an AI response…"}</p>}
      {notice && <p role="status" className="mt-3 text-sm rounded-lg bg-amber-500/10 p-3">{notice}</p>}
      {variations.length > 0 && <div className="mt-3 grid gap-2" aria-label="Generated variations">
        {variations.map((v,i) => <button key={i} type="button" onClick={() => { onSubmit?.(prompt.trim(), preferences); onResult?.(v, null, variationMeta); setVariations([]); }} className="text-left rounded-xl border border-purple-500/30 p-3 hover:bg-purple-500/10"><span className="block font-semibold text-sm mb-1">Variation {i+1}</span><span className="text-sm whitespace-pre-wrap break-words">{v}</span></button>)}
      </div>}
    </section>
  );
}
