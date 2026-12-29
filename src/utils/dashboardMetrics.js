import { analyzeContent } from "../services/analysisService.js";

export function messageText(message) {
  if (typeof message?.content !== "string") return "";
  if (!message.editedAt) return message.content.trim();
  return message.content.replace(/<\/?(?:p|div|br|li|h[1-6])\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

export function wordCount(text) {
  return (text.match(/\S+/g) || []).length;
}

const timeOf = (value) => {
  const n = new Date(value).getTime();
  return Number.isFinite(n) ? n : 0;
};

export function dashboardMetrics(history, now = new Date(), days = null) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (days) start.setDate(start.getDate() - days + 1);
  const from = days ? start.getTime() : -Infinity;
  const to = now.getTime();
  const inRange = value => {
    const t = timeOf(value);
    return t >= from && t <= to;
  };
  const chats = Array.isArray(history) ? history : [];
  const results = [];
  const trend = [];
  const recent = [];
  for (const chat of chats) {
    let latestType = chat.type || "General";
    let sessionWords = 0;
    let sessionCount = 0;
    let latestTime = 0;
    let sessionType;
    for (const message of Array.isArray(chat.messages) ? chat.messages : []) {
      if (message.role === "user") latestType = message.meta?.type || latestType;
      if (message.role !== "assistant" || message.meta?.failed) continue;
      const text = messageText(message);
      if (!text) continue;
      const date = message.createdAt || message.messageId || chat.createdAt;
      if (!inRange(date)) continue;
      const words = wordCount(text);
      const type = message.meta?.type || latestType;
      results.push({ text, words, type, date });
      sessionWords += words;
      sessionCount++;
      if (timeOf(date) >= latestTime) {
        latestTime = timeOf(date);
        sessionType = type;
      }
    }
    if (sessionCount) {
      const activity = { chatId: chat.chatId, title: chat.title || "Session", words: sessionWords, time: latestTime, type: sessionType, generations: sessionCount };
      trend.push(activity);
      recent.push(activity);
    }
  }
  results.sort((a,b)=>timeOf(b.date)-timeOf(a.date));
  trend.sort((a,b)=>a.time-b.time);
  const byType = Object.create(null);
  for (const result of results) byType[result.type] = (byType[result.type] || 0) + 1;
  const today = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate()-1);
  const sumForDay = day => results.reduce((sum,r)=>sum+(new Date(r.date).toDateString()===day ? r.words : 0),0);
  const wordsToday = sumForDay(today);
  const wordsYesterday = sumForDay(yesterday.toDateString());
  return {
    total: results.length,
    byType,
    topFormat: Object.entries(byType).sort((a,b)=>b[1]-a[1])[0]?.[0] || "—",
    wordsToday,
    trend: trend.slice(-10),
    recent: recent.sort((a,b)=>b.time-a.time).slice(0,5),
    totalWords: results.reduce((sum,r)=>sum+r.words,0),
    range: days ? { days, from: start.toISOString(), to: now.toISOString() } : null,
    productivity: wordsToday > wordsYesterday ? "Up" : wordsToday < wordsYesterday ? "Down" : "Steady",
    quality: results.length ? analyzeContent(results[0].text) : null,
  };
}

export function sampleHistory(now = new Date()) {
  // Clearly labeled synthetic data for inspecting the dashboard without live generation.
  const drafts = [
    ["Blog Intro", "A practical guide to productivity", "Starting a new project can feel difficult. Set a clear goal, break your tasks into small steps, and use a simple daily checklist to track success."],
    ["Email Draft", "Welcome message", "Hello team! Great work on the project. Your feedback has been valuable. Let's keep collaborating and share our progress tomorrow."],
    ["Tweet", "Build in public", "Small steps create strong habits. Share what you learned today and celebrate your progress."],
    ["LinkedIn Post", "Team project", "We built a new software prototype this week. Our team explored a more effective way to manage workflows, learned from user feedback, and improved the design together."],
    ["Ad Copy", "Project demo", "Discover a practical workspace for writing, editing and organizing useful content. Try the demo and explore innovative features that can help your next project."],
    ["Email Draft", "Meeting follow-up", "Thank you for a great discussion. The next steps are clear. I am happy to share a summary and collaborate on an effective plan."],
    ["Blog Intro", "A clear writing habit", "Organize your thoughts, outline a few main ideas, and write a clear first draft. Review your work and refine your message to make it easier for readers to understand."],
    ["Tweet", "Monthly reflection", "A little time to reflect on our progress is always valuable."],
  ];
  return drafts.map(([type,title,content], i) => {
    const date = new Date(now.getTime() - (i < 4 ? i * 3600000 : (i < 6 ? i - 3 : i + 5)*86400000)).toISOString();
    return {chatId: "sample-"+i, title, createdAt: date, messages:[{role:"user",content:title,meta:{type},createdAt:date},{role:"assistant",content,createdAt:date}]};
  });
}
