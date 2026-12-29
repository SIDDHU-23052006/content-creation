import test from "node:test";
import assert from "node:assert/strict";
function memoryStorage(){let m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size}};}
globalThis.localStorage=memoryStorage();globalThis.sessionStorage=memoryStorage();
const {workspaceStorage,setWorkspaceSession,beginGuestWorkspace,removeLegacyPassword,pendingEntries,applyServerValue,acknowledgeChange,getSyncedRevision,importDraftBackup,getLegacyBackup}=await import("../src/services/workspaceStorage.js");
const account=id=>setWorkspaceSession({mode:"account",user:{id,username:id,email:id+"@example.invalid"}});
test("legacy credentials removed without deleting existing drafts",()=>{
 localStorage.setItem("user",JSON.stringify({username:"Old",email:"old@example.invalid",password:"do-not-retain"}));localStorage.setItem("isLoggedIn","true");
 localStorage.setItem("creator_chat_history",JSON.stringify([{chatId:"l",messages:[]}]));
 removeLegacyPassword();assert.equal(JSON.parse(localStorage.getItem("user")).password,undefined);assert.equal(localStorage.getItem("isLoggedIn"),null);assert.ok(getLegacyBackup().creator_chat_history);assert.equal(workspaceStorage.getItem("creator_chat_history"),null);
});
test("account isolation, pending cache and explicit legacy import",()=>{
 account("first");workspaceStorage.setItem("creator_chat_history",JSON.stringify([{chatId:"first",messages:[]}]));
 assert.equal(pendingEntries("first").length,1);account("second");assert.equal(workspaceStorage.getItem("creator_chat_history"),null);
 account("first");importDraftBackup(getLegacyBackup());assert.equal(JSON.parse(workspaceStorage.getItem("creator_chat_history")).length,2);
 const [key,pending]=pendingEntries("first")[0];applyServerValue("first",key,[{chatId:"remote",messages:[]}],2);
 assert.equal(JSON.parse(workspaceStorage.getItem(key)).length,2);
 acknowledgeChange("first",key,pending.token,3);assert.equal(getSyncedRevision("first",key),3);assert.equal(pendingEntries("first").length,0);
});
test("demo drafts cannot cross into authenticated cache or pending sync",()=>{
 beginGuestWorkspace();workspaceStorage.setItem("creator_chat_history","[]");assert.equal(workspaceStorage.getItem("creator_chat_history"),"[]");
 account("second");assert.equal(workspaceStorage.getItem("creator_chat_history"),null);assert.equal(pendingEntries("second").length,0);
});
