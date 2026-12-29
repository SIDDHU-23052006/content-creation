// Local implementation of the same deterministic metrics in analysis.py.
const STOP_WORDS = new Set(["a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "as", "at", "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "can", "did", "do", "does", "doing", "don", "down", "during", "each", "few", "for", "from", "further", "had", "has", "have", "having", "he", "her", "here", "hers", "him", "his", "how", "i", "if", "in", "into", "is", "it", "its", "just", "me", "more", "most", "my", "myself", "no", "nor", "not", "now", "of", "off", "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out", "over", "own", "s", "same", "she", "should", "so", "some", "such", "t", "than", "that", "the", "their", "them", "then", "there", "these", "they", "this", "those", "through", "to", "too", "under", "until", "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom", "why", "will", "with", "you", "your", "yours"]);
const POSITIVE_WORDS = new Set(["amazing", "awesome", "best", "effective", "excellent", "good", "great", "happy", "innovative", "love", "perfect", "success", "valuable"]);
const NEGATIVE_WORDS = new Set(["awful", "bad", "difficult", "error", "fail", "hard", "hate", "issue", "poor", "terrible", "worst", "wrong"]);
export function analyzeContent(text) {
  const input = typeof text === "string" ? text.trim() : "";
  if (!input) return null;
  const words = input.split(/\s+/);
  const sentences = input.split(/[.!?]+/).filter(s => s.trim());
  const readability = Math.min(100, Math.trunc(sentences.length / Math.max(words.length, 1) * 1000)) || 50;
  const lowerWords = input.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
  const positive = lowerWords.filter(w => POSITIVE_WORDS.has(w)).length;
  const negative = lowerWords.filter(w => NEGATIVE_WORDS.has(w)).length;
  const score = Math.max(-1, Math.min(1, (positive - negative) / Math.max(lowerWords.length, 1) * 10));
  const sentiment = score > 0 ? "Positive" : score < 0 ? "Negative" : "Neutral";
  const valid = lowerWords.filter(w => /^\p{L}+$/u.test(w) && !STOP_WORDS.has(w));
  const frequencies = new Map();
  for (const word of valid) frequencies.set(word, (frequencies.get(word) || 0) + 1);
  const keywords = [...frequencies.entries()].sort((a,b) => b[1]-a[1]).slice(0,5)
    .map(([keyword, n]) => ({ keyword, density: Number((n / Math.max(valid.length, 1) * 100).toFixed(2)) }));
  const engagement = Math.min(100, Math.trunc((Math.abs(score) + 1) * 40 + Math.min(words.length, 300) / 6));
  const suggestions = [];
  if (readability < 60) suggestions.push({ text: "Improve clarity by shortening long sentences", severity: "High", reason: "Long sentences reduce readability and clarity." });
  if (sentiment === "Neutral") suggestions.push({ text: "Add more emotionally engaging words", severity: "Medium", reason: "Word choice shapes the tone of your content." });
  if (engagement < 60) suggestions.push({ text: "Add a stronger opening hook or call to action", severity: "Medium", reason: "A clear opening and purpose may improve reader engagement." });
  if (sentences.length > 4 && !/\n/.test(input)) suggestions.push({ text: "Use subheadings or bullet points for better readability", severity: "Low", reason: "Formatting helps users scan content easily." });
  return { readability, sentiment, sentiment_score: Math.abs(score), keywords, engagement, suggestions };
}
