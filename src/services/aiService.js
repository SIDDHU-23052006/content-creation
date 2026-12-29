import { workspaceStorage, getWorkspaceSession } from "./workspaceStorage.js";
import { templates } from "../utils/templates";
import { postProcess } from "../utils/postProcessor";
import { validateContent } from "../utils/validator";
import { trackGeneration } from "../utils/usageTracker";
import { detectContentType } from "../utils/bulkProcessor";
import {
  saveChatMessage,
  updateChatTitle,
  createChatIfNotExists,
} from "../utils/historyStorage";

function buildVariationPrompt(basePrompt) {
  return `
Generate THREE DISTINCT VARIATIONS of the following content.

Rules:
- Same topic & intent
- Different structure, phrasing, and creativity
- Equal length
- Clearly separate as:
=== VARIATION A ===
=== VARIATION B ===
=== VARIATION C ===

Content:
${basePrompt}
`;
}

function getFeedback() {
  try {
    return JSON.parse(workspaceStorage.getItem("ai_feedback")) || {};
  } catch {
    return {};
  }
}

/* ================= GET USER PROFILE ================= */
function getProfile() {
  try {
    const stored = workspaceStorage.getItem("userProfile");

    if (!stored) {
      return {
        tone: "Professional",
        industry: "",
        style: "",
        language: "English",
      };
    }

    const parsed = JSON.parse(stored);

    return {
      tone: parsed.tone || "Professional",
      industry: parsed.industry || "",
      style: parsed.style || "",
      language: parsed.language || "English",
    };
  } catch {
    return {
      tone: "Professional",
      industry: "",
      style: "",
      language: "English",
    };
  }
}


/* ================= PROMPT BUILDER ================= */
function buildPrompt(type, data, profile) {
  const template = templates[type];
  if (!template) return data.topic;

  let prompt = template.structure;

  const mergedData = {
  topic: data.topic,
  tone: data.tone || profile.tone || "Professional",
  audience: data.audience || profile.industry || "General audience",
  keywords: data.keywords || "",
  length: data.length || "Medium",
  writingStyle: profile.style || "Neutral",
};


  Object.keys(mergedData).forEach((key) => {
    prompt = prompt.replaceAll(`{{${key}}}`, mergedData[key] || "N/A");
  });

  const personalizationBlock = `
User Preferences:
- Default Tone: ${profile.tone || "Professional"}
- Industry: ${profile.industry || "General"}
- Writing Style: ${profile.style || "Neutral"}

LANGUAGE INSTRUCTION:
The user will always type in English.
You MUST generate the FINAL RESPONSE completely in ${profile.language}.
Do NOT translate line by line.
Do NOT show both languages.
Return ONLY the final content in ${profile.language}.
`;


  return `${template.system}\n${personalizationBlock}\n${prompt}`;
}

export async function fetchGenerationStatus(signal) {
  if (getWorkspaceSession().mode === "demo") return {ready:false,reason:"Demo uses labelled sample drafts. Sign in for live generation.",providers:{openai:{configured:false},gemini:{configured:false},mistral:{configured:false}}};
  try {
    const res = await fetch("/api/generation-status", { signal, cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.ready === "boolean" && data.providers ? data : null;
  } catch {
    return null;
  }
}

async function generateWithFallback(prompt, preferredModel = "openai", signal) {
  if (getWorkspaceSession().mode === "demo") throw new Error("Create a secure account for live AI generation.");
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 65000);
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, model: preferredModel }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || typeof data.content !== "string" || !data.content.trim()) {
      if (res.status === 401 || res.status === 403) throw new Error("Please sign in again to generate content.");
      if (res.status === 429) throw new Error("AI usage limit reached. Please retry later.");
      throw new Error(res.status === 503
        ? "AI generation is currently unavailable. Check provider availability and try again."
        : "AI could not generate content. Your prompt is retained; please retry.");
    }
    if (signal?.aborted) throw new Error("Stopped waiting.");
    if (data.demo === true || data.sample === true) throw new Error("Sample output is not generated AI content.");
    return data;
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error("The AI response timed out. Please retry.");
    if (error instanceof TypeError) throw new Error("Unable to reach the AI service. Please check your connection and retry.");
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export async function generateGeneralBulk({
  lines,
  model,
}) {
  const results = [];

  for (const line of lines) {
    const detectedType = detectContentType(line);

    const res = await generateContent({
      chatId: null,
      type: detectedType,
      topic: line,
      model,
    });

    results.push({
      original: line,
      type: detectedType,
      content: res.content,
    });
  }

  return results;
}

/* ================= GENERATE CONTENT ================= */
export async function generateContent({
  chatId,
  type,
  topic,
  tone = "",
  audience = "",
  keywords = "",
  length = "",
  model,
  selectedTemplate = null,
  variationMode = false,
  lockedVariationHint = "",
  manualPrompt = null,
  signal,
  persist = true,
})

 {

  const startingSession = getWorkspaceSession();
  try {
    const profile = getProfile();
    const feedback = getFeedback();

const feedbackHint =
  feedback[type] === "down"
    ? `
Avoid repeating the previous writing style.
Improve clarity, structure, and engagement.
Use a different tone approach while keeping it professional.
`
    : `
Continue with a similar tone and structure that the user prefers.
`;

    /* ================= ENSURE CHAT EXISTS ================= */




    /* ================= BUILD FINAL PROMPT ================= */
    let basePrompt;

if (selectedTemplate) {
  basePrompt = `
Use the following WRITING TEMPLATE STRICTLY while generating the content.
Follow its structure and placeholders carefully.

TEMPLATE:
${selectedTemplate}

USER INPUT:
${topic}

Preferences:
Tone: ${tone || profile.defaultTone || "Professional"}
Audience: ${audience || profile.industry || "General audience"}
Keywords: ${keywords || "None"}
Length: ${length || "Medium"}
`;
} else {
  basePrompt = buildPrompt(
    type,
    { topic, tone, audience, keywords, length },
    profile
  );
}


let finalPrompt;

// ⭐ If user edited prompt in Prompt Panel → FULL CONTROL
if (manualPrompt && manualPrompt.trim().length > 10) {
  finalPrompt = manualPrompt;
} else {
  finalPrompt = `
${feedbackHint}
${lockedVariationHint}
${basePrompt}
`;
}


if (variationMode) {
  finalPrompt = buildVariationPrompt(finalPrompt);
}

/* ================= FORCE OUTPUT LANGUAGE ================= */
finalPrompt += `

FINAL OUTPUT RULE:
Write the response entirely in ${profile.language}.
Do not include English unless the selected language is English.
`;


    const { content: rawContent, provider, model: actualModel, fallback } = await generateWithFallback(finalPrompt, model, signal);
    if (getWorkspaceSession().mode !== startingSession.mode || getWorkspaceSession().user?.id !== startingSession.user?.id) throw new Error("Workspace changed. Generation was not saved.");
    if (signal?.aborted) throw new Error("Stopped waiting.");
    if (!rawContent.trim()) throw new Error("Empty AI response");

    /* ================= POST PROCESS ================= */
    const content = postProcess(type, rawContent);
    

    const issues = validateContent(type, content);

    const activeChatId = persist ? (chatId || createChatIfNotExists(null, topic)) : null;
    if (persist) {
    saveChatMessage({
      chatId: activeChatId, role: "user", content: topic,
      meta: { type, tone, audience, keywords, length, edited: !!manualPrompt },
    });
    /* ================= SAVE AI MESSAGE ================= */
    saveChatMessage({
      chatId: activeChatId,
      role: "assistant",
      content,
      meta: { provider, model: actualModel, fallback },
    });

    /* ================= UPDATE PROFILE HEATMAP ================= */
trackGeneration(type);

    /* ================= UPDATE CHAT TITLE (ONCE) ================= */
    if (!chatId) {
  updateChatTitle(activeChatId, topic);
}
    }

    return {
      content,
      issues,
      chatId: activeChatId,
      provider,
      model: actualModel,
      fallback,
    };
  } catch (error) {
    if (signal?.aborted) return {
      content: "Stopped waiting. Your prompt is retained.",
      failed: true,
      cancelled: true,
      chatId,
    };

    return {
      content:
        error?.message || "Unable to generate content right now. Please try again.",
      failed: true,
      issues: ["AI generation failed"],
      chatId,
    };
  }
}
