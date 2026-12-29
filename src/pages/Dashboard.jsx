import { getWorkspaceSession } from "../services/workspaceStorage";
import { motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  TrendingUp,
  TrendingDown,
  Lightbulb,
  Download ,
} from "lucide-react";
import { dashboardMetrics, sampleHistory } from "../utils/dashboardMetrics";
import UsageStats from "../components/analytics/UsageStats";
import { getHistory } from "../utils/historyStorage";
import { useEffect, useMemo, useState } from "react";
import AnimatedMetric, { MetricBar, useAnimatedMetric } from "../components/analytics/AnimatedMetric";
import { downloadDashboardReport } from "../utils/dashboardReports";

export default function Dashboard() {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const [history, setHistory] = useState(() => {
    const stored = getHistory();
    return Array.isArray(stored) ? stored : [];
  });
  const [showSample, setShowSample] = useState(false);
  const [range, setRange] = useState(30);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const refresh = () => {
      const stored = getHistory();
      setHistory(Array.isArray(stored) ? stored : []);
    };
    window.addEventListener("storage", refresh);
    window.addEventListener("database-sync-complete", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("database-sync-complete", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const actual = useMemo(() => dashboardMetrics(history), [history]);
  const demo = getWorkspaceSession().mode === "demo";
  const isSample = demo || (!actual.total && showSample);
  const sample = useMemo(() => sampleHistory(), []);
  const displayedHistory = demo ? history : isSample ? sample : history;
  const metrics = useMemo(() => dashboardMetrics(displayedHistory, new Date(), range), [displayedHistory, range]);
  const { total: totalGenerations, topFormat: mostUsedType, wordsToday, productivity, quality, trend } = metrics;
  const readabilityProgress = useAnimatedMetric(quality?.readability ?? 0);
  const points = trend.map((point, i) => {
    const max = Math.max(...trend.map(p => p.words), 1);
    return { ...point, x: trend.length === 1 ? 350 : 12 + i * 676 / (trend.length - 1), y: 84 - (point.words / max) * 65 };
  });

  const exportReport = async format => {
    setExportError("");
    setExporting(true);
    try { await downloadDashboardReport(format, metrics, isSample); }
    catch { setExportError("Report could not be downloaded. Please try again."); }
    finally { setExporting(false); }
  };

  return (
    <div
      className="min-h-screen text-gray-900 dark:text-white p-4 sm:p-6 md:p-10 bg-cover bg-center relative"
      style={{ backgroundImage: "url('/bg-content.png')" }}
    >
      {/* Overlay */}
      <div className="absolute inset-0 bg-white/80 dark:bg-black/70 backdrop-blur-sm" />

      {/* Content */}
      <div className="relative z-10 max-w-7xl mx-auto space-y-6 md:space-y-10">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 md:gap-0 mb-4">
  <div>
    <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
    <p className="text-sm opacity-70 mt-1">
      Insights from your generated content
    </p>
  </div>

  <div className="flex flex-wrap items-center gap-2 md:gap-4 w-full md:w-auto">

    <button
      onClick={() => navigate("/home")}
      className="px-5 py-2 rounded-xl text-sm font-medium
      bg-gradient-to-r from-purple-500 to-pink-500 text-white
      motion-safe:hover:scale-105 motion-safe:transition shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600"
    >
      + Generate Content
    </button>
  </div>
</div>


        {(!actual.total || demo) && (
          <div className="rounded-2xl border border-purple-500/20 bg-purple-500/10 p-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div>
              <p className="font-semibold text-sm">{isSample ? "Sample analytics preview" : "No generated content in this browser yet"}</p>
              <p className="text-xs opacity-70 mt-1">{isSample ? "Illustrative data only. Your real history is unchanged." : "The dashboard uses content saved in this browser. Preview the graphs with sample data while your history is empty."}</p>
            </div>
            {!demo && <button onClick={() => setShowSample(v => !v)} className="shrink-0 text-sm rounded-lg bg-purple-600 text-white px-4 py-2 hover:bg-purple-700">
              {isSample ? "Show my analytics" : "Preview sample analytics"}
            </button>}
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div role="group" aria-label="Analytics date range" className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-black/5 dark:bg-white/10">
            {[7,30,null].map(days => <button key={days ?? "all"} aria-pressed={range===days}
              onClick={()=>setRange(days)}
              className={`px-4 py-2 rounded-lg text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600 ${range===days ? "bg-purple-600 text-white shadow" : "hover:bg-purple-500/10"}`}>
              {days ? `Last ${days} days` : "All time"}
            </button>)}
          </div>
          <p className="text-xs opacity-70" aria-live="polite">{isSample ? "Sample analytics • " : ""}{metrics.total} generated {metrics.total === 1 ? "response" : "responses"}</p>
        </div>
        {actual.total > 0 && !metrics.total && <p className="text-sm bg-purple-500/10 rounded-xl p-4">No saved generations in this period. Try All time or a wider date range.</p>}
        {/* TOP GRID */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <UsageStats metrics={metrics} />


          {/* INSIGHTS */}
          <div className="bg-white/80 dark:bg-black/60 backdrop-blur-xl border border-black/10 dark:border-white/10 rounded-2xl p-6 shadow-xl motion-safe:transition-all duration-300 motion-safe:hover:-translate-y-1 hover:shadow-2xl">
            <h2 className="text-lg font-semibold mb-4">Insights</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
  <p className="text-xs opacity-60">Total Generations</p>
  <p className="text-xl font-semibold"><AnimatedMetric value={totalGenerations} /></p>
</div>

<div>
  <p className="text-xs opacity-60">Top Format</p>
  <p className="text-xl font-semibold">{mostUsedType}</p>
</div>

<div>
  <p className="text-xs opacity-60">Words Today</p>
  <p className="text-xl font-semibold"><AnimatedMetric value={wordsToday} /></p>
</div>

<div>
  <p className="text-xs opacity-60">Productivity vs yesterday</p>
  <p className="text-xl font-semibold">
    {productivity === "Up" ? (
      <span className="flex items-center gap-1 text-green-500"><TrendingUp size={16} /> Up</span>
    ) : productivity === "Down" ? (
      <span className="flex items-center gap-1 text-red-500"><TrendingDown size={16} /> Down</span>
    ) : <span className="opacity-60">Steady</span>}
  </p>
</div>
</div>
          </div>
        </div>
        
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between mt-8 md:mt-10 mb-4 gap-4 md:gap-0">
  <h2 className="text-xl font-semibold bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
    Content Quality Analysis
  </h2>

  {metrics.total > 0 && (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Download analytics report">
      <Download size={16} aria-hidden="true" />
      {["pdf","csv","json"].map(format=><button key={format} onClick={()=>exportReport(format)} disabled={exporting}
        className="px-3 py-2 rounded-lg text-sm bg-purple-500/10 hover:bg-purple-600 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600 disabled:opacity-50" aria-label={`Download ${format.toUpperCase()} analytics report`}>
        {format.toUpperCase()}
      </button>)}
    </div>
  )}
</div>


{exportError && <p role="alert" className="text-sm text-red-500">{exportError}</p>}
<p className="text-xs text-center opacity-60">
  {isSample ? "Sample content · local heuristic estimates" : "Analysis of your most recent generation in the selected period · local heuristic estimates"}
</p>
{!quality && (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
    {["Readability","Engagement & Sentiment","Keyword Density","Suggestions"].map((label) => (
      <div key={label} className="bg-white/80 dark:bg-black/60 border border-black/10 dark:border-white/10 rounded-2xl p-6 shadow-xl min-h-40">
        <h2 className="text-purple-500 font-semibold mb-4">{label}</h2>
        {label === "Readability" ? <div className="mx-auto h-20 w-20 border-8 border-gray-400/20 rounded-full flex items-center justify-center opacity-70">—</div> :
          <div className="space-y-3"><div className="w-4/5 h-3 rounded-full bg-gray-400/20"/><div className="w-3/5 h-3 rounded-full bg-gray-400/20"/></div>}
        <p className="text-xs opacity-60 mt-3 text-center">Waiting for generated content</p>
      </div>
    ))}
  </div>
)}

{/* ================= ANALYTICS ================= */}
{quality && (
  <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">

    {/* READABILITY */}
    <div className="bg-white/80 dark:bg-black/60 backdrop-blur-xl border border-black/10 dark:border-white/10 rounded-2xl p-6 shadow-xl motion-safe:transition-all duration-300 motion-safe:hover:-translate-y-1 hover:shadow-2xl">
      <h2 className="font-semibold mb-4 bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
        Readability
      </h2>

      <div className="relative w-40 h-40 mx-auto">
        <svg className="w-full h-full rotate-[-90deg]" aria-hidden="true">
          <circle cx="80" cy="80" r="70" stroke="#e5e7eb" strokeWidth="12" fill="none" />
          <circle
            cx="80"
            cy="80"
            r="70"
            stroke="#7c3aed"
            strokeWidth="12"
            fill="none"
            strokeDasharray={440}
            strokeDashoffset={440 - (440 * readabilityProgress) / 100}
            strokeLinecap="round"
            className="motion-safe:transition-all motion-safe:duration-300"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold"><AnimatedMetric value={quality.readability} /></span>
          <span className="text-xs opacity-60">Readability</span>
        </div>
      </div>
    </div>

    {/* ENGAGEMENT & SENTIMENT */}
    <div className="bg-white/80 dark:bg-black/60 backdrop-blur-xl border border-black/10 dark:border-white/10 rounded-2xl p-6 shadow-xl motion-safe:transition-all duration-300 motion-safe:hover:-translate-y-1 hover:shadow-2xl">
      <h2 className="font-semibold mb-4 bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
        Engagement & Sentiment
      </h2>

      <span className={`inline-block px-3 py-1 rounded-full text-xs mb-3
        ${quality.sentiment === "Positive"
          ? "bg-green-500/10 text-green-600"
          : quality.sentiment === "Negative"
          ? "bg-red-500/10 text-red-600"
          : "bg-blue-500/10 text-blue-600"
        }`}>
        {quality.sentiment} Sentiment
      </span>

      <div className="h-3 rounded-full bg-black/10 dark:bg-white/10 mb-6">
        <MetricBar label="Estimated sentiment strength" value={Math.abs(quality.sentiment_score) * 100}
          className={`h-3 rounded-full ${
            quality.sentiment === "Positive"
              ? "bg-green-500"
              : quality.sentiment === "Negative"
              ? "bg-red-500"
              : "bg-blue-500"
          }`}
        />
      </div>

      <div className="text-center">
        <div className="text-3xl font-bold text-purple-600">
          <AnimatedMetric value={quality.engagement} suffix="%" />
        </div>
        <p className="text-xs opacity-60">Estimated engagement potential</p>
      </div>
    </div>

    {/* KEYWORDS */}
    <div className="bg-white/80 dark:bg-black/60 backdrop-blur-xl border border-black/10 dark:border-white/10 rounded-2xl p-6 shadow-xl motion-safe:transition-all duration-300 motion-safe:hover:-translate-y-1 hover:shadow-2xl">
      <h2 className="font-semibold mb-4 bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
        Keyword Density
      </h2>

      {quality.keywords.length === 0 && <p className="text-sm opacity-60">No meaningful keywords found.</p>}
      {quality.keywords.map((k) => (
        <div key={k.keyword} className="mb-3">
          <div className="flex justify-between text-xs mb-1">
            <span>{k.keyword}</span>
            <span>{k.density}%</span>
          </div>
          <div className="h-2 bg-black/10 dark:bg-white/10 rounded-full">
            <MetricBar label={`${k.keyword} density`} value={k.density} className="h-2 bg-purple-500 rounded-full" />
          </div>
        </div>
      ))}
    </div>

    {/* SUGGESTIONS */}
    <div className="bg-white/80 dark:bg-black/60 backdrop-blur-xl border border-black/10 dark:border-white/10 rounded-2xl p-6 shadow-xl motion-safe:transition-all duration-300 motion-safe:hover:-translate-y-1 hover:shadow-2xl">
      <h2 className="font-semibold mb-4 bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
        Suggestions
      </h2>

      {quality.suggestions.length === 0 ? (
  <div className="text-sm opacity-60 text-center py-6">
    No actionable suggestions available for this content.
  </div>
) : (
  <ul className="space-y-3 text-sm">
    {quality.suggestions.map((s, i) => (
      <li key={i}><button type="button" disabled={isSample}
        onClick={() =>
          navigate("/home", {
            state: { improveWith: s.text },
          })
        }
        className="w-full text-left cursor-pointer group flex flex-col gap-2
        bg-purple-500/10 px-4 py-3 rounded-xl
        transition-all duration-300
        hover:bg-purple-500/20 motion-safe:hover:scale-[1.02] focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-600 disabled:cursor-default"
      >
        <div className="flex items-start gap-3">
          <Lightbulb size={18} className="text-purple-500 mt-0.5" />

          <span className="flex-1">{s.text}</span>

          <span
            className={`text-xs px-2 py-0.5 rounded-full font-medium
            ${
              s.severity === "High"
                ? "bg-red-500/20 text-red-600"
                : s.severity === "Medium"
                ? "bg-yellow-500/20 text-yellow-700"
                : "bg-green-500/20 text-green-600"
            }`}
          >
            {s.severity}
          </span>
        </div>

        <p className="text-xs opacity-60 pl-7">
          {s.reason}
        </p>

        <p className="text-[11px] text-purple-600 opacity-0 group-hover:opacity-100 transition">
          {isSample ? "Illustrative suggestion" : "Click to improve content →"}
        </p>
      </button></li>
    ))}
  </ul>
)}


    </div>
  </div>
)}

{/* ================= TREND ================= */}
<div className="mt-8 bg-white/80 dark:bg-black/60 rounded-2xl p-6 border border-black/10 dark:border-white/10 shadow-xl">
  <p className="text-sm font-semibold mb-4">Recent Generation Trend</p>

  {points.length ? (
    <svg viewBox="0 0 700 100" preserveAspectRatio="none" className="w-full h-28 md:h-32" role="img" aria-label="Recent generated word count per session">
      <line x1="12" y1="84" x2="688" y2="84" stroke="currentColor" opacity=".15" strokeWidth="1" />
      {points.length > 1 && <polygon fill="#22c55e" opacity=".09" points={`${points[0].x},84 ${points.map(p=>`${p.x},${p.y}`).join(" ")} ${points[points.length-1].x},84`}/>}
      <motion.polyline key={`trend-${range}-${points.map(p=>p.words).join("-")}`} initial={reducedMotion ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reducedMotion ? 0 : .65 }} fill="none" stroke="#22c55e" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" points={points.map(p=>`${p.x},${p.y}`).join(" ")} />
      {points.map((p,i) => <circle key={i} cx={p.x} cy={p.y} r="3" fill="#22c55e"><title>{`${p.title}: ${p.words} generated words`}</title></circle>)}
    </svg>
  ) : (
    <div className="h-28 flex items-center justify-center border-b border-black/10 dark:border-white/10 text-sm opacity-60">No generated sessions yet</div>
  )}

  <p className="text-xs opacity-60 text-center mt-2">Latest {points.length || "0"} sessions • words generated per session</p>
  {points.length > 0 && <details className="text-xs mt-3"><summary className="cursor-pointer font-medium focus-visible:outline focus-visible:outline-purple-500">View chart data</summary><div className="overflow-x-auto"><table className="w-full text-left mt-2"><thead><tr><th scope="col">Session</th><th scope="col">Date</th><th scope="col">Words</th></tr></thead><tbody>{points.map((p,i)=><tr key={i}><td className="pr-3 py-1 break-words">{p.title}</td><td className="pr-3">{new Date(p.time).toLocaleDateString()}</td><td>{p.words}</td></tr>)}</tbody></table></div></details>}
</div>




        {/* RECENT ACTIVITY */}
        <div className="mt-8 bg-white/90 dark:bg-black/70 border border-black/10 dark:border-white/10 rounded-2xl p-6">
          <h2 className="text-lg font-semibold mb-4 bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-text text-transparent">
  Recent Activity
</h2>


          <div className="space-y-2 text-sm">
            {metrics.recent.map((chat) => (
              <button type="button" disabled={isSample}
  key={chat.chatId}
  onClick={() => (!isSample || demo) && navigate(`/history/${chat.chatId}`)}
  className="w-full text-left cursor-pointer flex gap-3 justify-between items-center px-4 py-3 rounded-xl
  bg-black/5 dark:bg-white/10 hover:bg-purple-500/10
  motion-safe:hover:scale-[1.02] motion-safe:transition-all duration-300 focus-visible:outline focus-visible:outline-purple-600 disabled:cursor-default"
>


                <span className="truncate">{chat.title || "Untitled content"}</span>
                <span className="px-3 py-1 text-xs rounded-full bg-purple-500/10 text-purple-600">
  {chat.type}
</span>

              </button>
            ))}

            {metrics.recent.length === 0 && (
              <p className="opacity-60">No activity yet</p>
            )}
            
          </div>
          
        </div>
        <p className="text-center text-xs opacity-50 mt-10">
  Content analytics · calculated on this device
</p>

      </div>
    </div>
    
  );
}