import { useEffect,useState } from "react";
import { useNavigate } from "react-router-dom";
import { Cloud, CloudOff, ShieldCheck, Download, Upload, LogIn } from "lucide-react";
import { getWorkspaceSession, getLegacyBackup, exportDraftBackup, importDraftBackup } from "../services/workspaceStorage";
import { getSyncState,subscribeSync,syncWorkspace } from "../services/dbSync";
export default function WorkspaceStatus(){
  const navigate=useNavigate();const session=getWorkspaceSession();
  const [sync,setSync]=useState(getSyncState);const [notice,setNotice]=useState("");
  useEffect(()=>subscribeSync(setSync),[]);
  const legacy=session.mode==="account"&&Object.keys(getLegacyBackup()).length>0;
  if(session.mode==="demo")return <div role="status" className="mx-3 mt-2 px-3 py-2 flex flex-wrap gap-2 items-center justify-between rounded-xl border border-purple-400/30 bg-purple-500/10 text-xs text-gray-800 dark:text-gray-100"><span><strong>Demo workspace</strong> • Sample drafts only. Live AI requires a secure account.</span><button onClick={()=>navigate("/sign?mode=signup")} className="font-semibold underline inline-flex items-center gap-1"><LogIn size={14}/>Create account</button></div>;
  if(session.mode!=="account")return null;
  const label={local:"Local workspace",syncing:"Syncing drafts…",pending:"Changes saved locally",synced:"Cloud synced",offline:"Cloud unavailable · saved locally",conflict:"Sync conflict · both copies preserved locally/server"}[sync]||"Local workspace";
  return <details className="mx-3 mt-2 rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/40 p-2 text-xs text-gray-800 dark:text-gray-200"><summary className="cursor-pointer flex items-center gap-2"><span className="inline-flex gap-1 items-center"><ShieldCheck size={15}/> {session.user.username}</span><span className="ml-auto inline-flex gap-1 items-center">{sync==="synced"?<Cloud size={14}/>:<CloudOff size={14}/>} {label}</span></summary>
    <div className="pt-3 flex flex-wrap gap-3"><button onClick={()=>syncWorkspace()} className="underline">Retry sync</button><button onClick={()=>exportDraftBackup()} className="underline flex items-center gap-1"><Download size={14}/>Download backup</button>
    {legacy&&<button onClick={()=>{if(window.confirm("Import previously saved drafts from this browser into your current account? Existing draft IDs will be preserved.")){try{importDraftBackup(getLegacyBackup());setNotice("Previous drafts imported. Reload the conversation to view them.")}catch{setNotice("Could not import your previous drafts. Download a backup instead.")}}}} className="underline">Recover old local drafts</button>}
    <label className="underline cursor-pointer flex items-center gap-1"><Upload size={14}/>Import backup<input type="file" className="sr-only" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>5*1024*1024)throw Error();importDraftBackup(JSON.parse(await file.text()));setNotice("Backup imported. Existing draft IDs were preserved.")}catch{setNotice("Invalid or oversized backup. Please choose a valid Info Creator backup.")}e.target.value=""}}/></label></div>
    {notice&&<p role="status" className="mt-2">{notice}</p>}
  </details>
}
