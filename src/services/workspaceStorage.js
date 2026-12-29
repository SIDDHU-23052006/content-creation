// Account-scoped local cache. Server identity is supplied only after session verification.
let session = { mode: "anonymous", user: null };
const syncKeys = new Set(["creator_chat_history", "userProfile", "ai_feedback", "user_templates", "template_library", "creator-usage"]);
const isDevicePreference = key => key === "theme" || key === "advancedMode";
export const isSyncKey = key => syncKeys.has(key) || /^ai_usage_\d{4}$/.test(key);
const emit = (name, detail) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(name, { detail }));
};
export const getWorkspaceSession = () => session;
const accountPrefix = id => `ic:account:${id}:`;
const prefix = () => session.mode === "account" ? accountPrefix(session.user.id) : "ic:demo:";
const storage = () => session.mode === "account" ? globalThis.localStorage : globalThis.sessionStorage;
const readJSON = (source, key, fallback) => {
  try { return JSON.parse(source.getItem(key)) ?? fallback; } catch { return fallback; }
};
export function setWorkspaceSession(next) {
  session = next;
  if (typeof sessionStorage !== "undefined") {
    if (next.mode === "demo") sessionStorage.setItem("ic:demo-active","1");
    else sessionStorage.removeItem("ic:demo-active");
  }
  emit("workspace-auth-changed", next);
}
export function beginGuestWorkspace() {
  setWorkspaceSession({ mode:"demo", user:{id:"demo",username:"Demo Guest",email:"Sample workspace"} });
}
export function removeLegacyPassword() {
  // Do not delete old draft data; only remove the plaintext fake-login credential.
  try {
    const legacy = readJSON(globalThis.localStorage,"user",null);
    if (legacy?.password !== undefined) {
      globalThis.localStorage.setItem("user", JSON.stringify({username:legacy.username || "", email:legacy.email || ""}));
    }
    globalThis.localStorage.removeItem("isLoggedIn");
  } catch {}
}
function dirtyMap(id) { return readJSON(globalThis.localStorage,accountPrefix(id)+"__dirty",{}); }
function revisionMap(id) { return readJSON(globalThis.localStorage,accountPrefix(id)+"__revisions",{}); }
export function pendingEntries(id) { return Object.entries(dirtyMap(id)).map(([key,entry])=>[key,{...entry,value:globalThis.localStorage.getItem(accountPrefix(id)+key)}]); }
export function getSyncedRevision(id,key) { return Number(revisionMap(id)[key] || 0); }
export function setSyncedRevision(id,key,revision) {
  const revisions=revisionMap(id);revisions[key]=revision;
  globalThis.localStorage.setItem(accountPrefix(id)+"__revisions",JSON.stringify(revisions));
}
export function acknowledgeChange(id,key,token,revision) {
  setSyncedRevision(id,key,revision);
  const dirty=dirtyMap(id);
  if (dirty[key]?.token===token) {
    delete dirty[key];
    globalThis.localStorage.setItem(accountPrefix(id)+"__dirty",JSON.stringify(dirty));
  }
}
export function applyServerValue(id,key,value,revision) {
  if (!isSyncKey(key) || dirtyMap(id)[key]) return;
  const k=accountPrefix(id)+key;
  if (value===null) globalThis.localStorage.removeItem(k);
  else globalThis.localStorage.setItem(k,typeof value==="string" ? value : JSON.stringify(value));
  setSyncedRevision(id,key,revision);
}
function noteChange(key,value) {
  if (session.mode!=="account" || !isSyncKey(key))return;
  const id=session.user.id;
  const dirty=dirtyMap(id);
  // One pending write per key; the cached draft itself remains separate and intact.
  dirty[key]={token:`${Date.now()}-${Math.random().toString(36).slice(2)}`};
  globalThis.localStorage.setItem(accountPrefix(id)+"__dirty",JSON.stringify(dirty));
  emit("workspace-storage-change",{key,id});
}
export const workspaceStorage = {
  getItem(key) {
    if (key==="user") return session.user ? JSON.stringify(session.user) : null;
    if (key==="isLoggedIn") return session.mode!=="anonymous" ? "true" : null;
    if (isDevicePreference(key)) return globalThis.localStorage.getItem(key);
    if (session.mode==="anonymous") return null;
    return storage().getItem(prefix()+key);
  },
  setItem(key,value) {
    if (key==="user" || key==="isLoggedIn") throw new Error("Sign in using the verified account service.");
    if (isDevicePreference(key)) return globalThis.localStorage.setItem(key,String(value));
    if (session.mode==="anonymous") throw new Error("No active workspace");
    const raw=String(value);
    storage().setItem(prefix()+key,raw);
    noteChange(key,raw);
    emit("workspace-local-change",{key});
  },
  removeItem(key) {
    if (key==="user" || key==="isLoggedIn") return;
    if (isDevicePreference(key)) return globalThis.localStorage.removeItem(key);
    if (session.mode==="anonymous") return;
    storage().removeItem(prefix()+key);
    noteChange(key,null);
    emit("workspace-local-change",{key});
  }
};
export function getLegacyBackup() {
  const data={};
  // Only explicitly recover allowed, unscoped draft data. Never include account credentials.
  for (let i=0;i<globalThis.localStorage.length;i++) {
    const key=globalThis.localStorage.key(i);
    if (isSyncKey(key)) data[key]=globalThis.localStorage.getItem(key);
  }
  return data;
}
export function exportDraftBackup({legacy=false}={}) {
  const data=legacy ? getLegacyBackup() : {};
  if (!legacy && session.mode!=="anonymous") {
    const source=storage();const p=prefix();
    for (let i=0;i<source.length;i++) {
      const key=source.key(i);
      if (key?.startsWith(p)&&isSyncKey(key.slice(p.length))) data[key.slice(p.length)]=source.getItem(key);
    }
  }
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:"info-creator-backup",version:1,data},null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="info-creator-drafts-backup.json";a.click();URL.revokeObjectURL(url);
}
export function importDraftBackup(backup) {
  if (session.mode!=="account") throw new Error("Sign in to import a backup.");
  if (!backup || typeof backup!=="object" || Array.isArray(backup)) throw new Error("Invalid backup.");
  const data=backup.format==="info-creator-backup" ? backup.data : backup;
  if (!data || typeof data!=="object" || Array.isArray(data)) throw new Error("Invalid backup.");
  const raw=data.creator_chat_history;
  if (raw!=null) {
    const incoming=typeof raw==="string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(incoming) || incoming.length>1000 || incoming.some(c=>!c || typeof c.chatId!=="string" || !Array.isArray(c.messages) || c.messages.some(m=>!m || !["user","assistant"].includes(m.role) || typeof m.content!=="string"))) throw new Error("Invalid draft history.");
    const current=JSON.parse(workspaceStorage.getItem("creator_chat_history")||"[]");
    // Never silently replace existing drafts. Import only previously unseen chats.
    const ids=new Set(current.map(c=>c.chatId));
    workspaceStorage.setItem("creator_chat_history",JSON.stringify([...incoming.filter(c=>!ids.has(c.chatId)),...current]));
  }
  for(const [key,value] of Object.entries(data)) {
    if (key==="creator_chat_history" || !isSyncKey(key) || value==null || workspaceStorage.getItem(key)!=null)continue;
    workspaceStorage.setItem(key,typeof value==="string" ? value : JSON.stringify(value));
  }
}
