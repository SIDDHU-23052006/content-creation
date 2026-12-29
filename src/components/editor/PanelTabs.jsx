export default function PanelTabs({ tabs, onRestore }) {
  if (!tabs.length) return null;
  return <div className="relative shrink-0 min-h-10 bg-black/80 border-t border-white/10 flex items-center gap-2 px-3 py-2 overflow-x-auto z-20" aria-label="Minimized previews">
    {tabs.map(tab => <button key={tab.id} onClick={() => onRestore(tab)} aria-label={`Restore ${tab.title} preview`} className="shrink-0 px-4 py-1 rounded-md bg-purple-600/30 hover:bg-purple-600/50 text-sm focus-visible:outline-purple-400">{tab.title}</button>)}
  </div>;
}
