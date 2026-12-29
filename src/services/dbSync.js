import { getWorkspaceSession, pendingEntries, getSyncedRevision, acknowledgeChange, applyServerValue, setWorkspaceSession } from "./workspaceStorage.js";
let state="local", timer=null, busy=false, initialized=false, currentId=null;
const listeners=new Set();
function setState(next){state=next;for(const fn of listeners)fn(next)}
export const getSyncState=()=>state;
export function subscribeSync(fn){listeners.add(fn);return()=>listeners.delete(fn)}
function accountId(){const s=getWorkspaceSession();return s.mode==="account"?s.user.id:null}
function expired(){setState("offline");setWorkspaceSession({mode:"anonymous",user:null})}
async function sendPending(id) {
  for(const [key,entry] of pendingEntries(id)) {
    if(accountId()!==id)return;
    const value=entry.value;
    let payload=value;
    try{payload=JSON.parse(value)}catch{}
    const r=await fetch("/api/db/save",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({key,value:payload,expected_revision:getSyncedRevision(id,key)}),signal:AbortSignal.timeout(15000)});
    if(r.status===401){expired();return;}
    if(r.status===409){setState("conflict");return;}
    if(!r.ok)throw new Error("Cloud save unavailable");
    const b=await r.json();
    if(!Number.isInteger(b.revision))throw new Error("Missing server revision");
    acknowledgeChange(id,key,entry.token,b.revision);
  }
  if(accountId()===id)setState(pendingEntries(id).length?"pending":"synced");
}
export async function syncWorkspace({pull=true}={}) {
  const id=accountId();
  if(!id){setState("local");return;}
  if(busy){scheduleSync();return;}
  busy=true;setState("syncing");
  try {
    if(pull){
      const res=await fetch("/api/db/load",{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(15000)});
      if(res.status===401){expired();return;}
      if(!res.ok)throw new Error("Cloud sync unavailable");
      const b=await res.json();
      if(accountId()!==id)return;
      for(const [key,value] of Object.entries(b.data||{})) applyServerValue(id,key,value,Number(b.revisions?.[key]||0));
      window.dispatchEvent(new Event("database-sync-complete"));
    }
    await sendPending(id);
  }catch{if(accountId()===id)setState("offline")}
  finally{busy=false}
}
function scheduleSync(){
  clearTimeout(timer);
  if(!accountId())return;
  setState("pending");
  timer=setTimeout(()=>syncWorkspace({pull:false}),800);
}
export function initDatabaseSync(){
  if(initialized)return;initialized=true;
  window.addEventListener("workspace-storage-change",scheduleSync);
  window.addEventListener("online",()=>syncWorkspace());
  window.addEventListener("focus",()=>{if(accountId())syncWorkspace()});
  window.addEventListener("workspace-auth-changed",()=>{
    const id=accountId();
    if(id!==currentId){clearTimeout(timer);currentId=id;if(id)syncWorkspace();else setState("local")}
  });
}
