import { getWorkspaceSession, setWorkspaceSession, beginGuestWorkspace, removeLegacyPassword } from "./workspaceStorage.js";

export async function requestAuth(path, body) {
  const res=await fetch(path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",headers:body===undefined?{}:{"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(typeof data.error==="string"?data.error:"Account service is temporarily unavailable. Try demo mode or retry later.");
  return data;
}
let bootstrapPromise;
export function bootstrapAuth() {
  if (!bootstrapPromise)bootstrapPromise=(async()=>{
    removeLegacyPassword();
    if (sessionStorage.getItem("ic:demo-active")==="1") {
      beginGuestWorkspace();
      return getWorkspaceSession();
    }
    try {
      const {user}=await requestAuth("/api/auth/me");
      if (user?.id && user?.username) setWorkspaceSession({mode:"account",user});
    } catch {}
    return getWorkspaceSession();
  })();
  return bootstrapPromise;
}
export async function authenticate(form,signup) {
  const {user}=await requestAuth(signup?"/api/auth/signup":"/api/auth/login",form);
  if (!user?.id || !user?.username) throw new Error("Account service did not return a valid session.");
  setWorkspaceSession({mode:"account",user});
  return user;
}
export async function signOut() {
  const current=getWorkspaceSession();
  if(current.mode==="account") {
    // Keep the local session active on network failure; never falsely claim logout.
    await requestAuth("/api/auth/logout",{});
  }
  setWorkspaceSession({mode:"anonymous",user:null});
}
