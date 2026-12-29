import { useState } from "react";
import { Link,useNavigate,useSearchParams } from "react-router-dom";
import { Eye,EyeOff,ArrowLeft,ShieldCheck,LockKeyhole,Download } from "lucide-react";
import { authenticate } from "../services/authService";
import { getLegacyBackup,exportDraftBackup } from "../services/workspaceStorage";
const field="mt-1 w-full rounded-xl bg-white/10 border border-white/20 p-3 text-white placeholder:text-gray-400 focus:outline focus:outline-purple-400";
export default function Sign(){
 const navigate=useNavigate();const [params,setParams]=useSearchParams();
 const signup=params.get("mode")==="signup";
 const [form,setForm]=useState({username:"",email:"",password:"",confirmPassword:""});
 const [show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const legacy=Object.keys(getLegacyBackup()).length>0;
 const update=e=>setForm({...form,[e.target.name]:e.target.value});
 const submit=async e=>{
  e.preventDefault();setError("");
  if(signup&&form.password!==form.confirmPassword){setError("The passwords do not match.");return;}
  setBusy(true);
  try{
    const body={email:form.email.trim(),password:form.password,...(signup?{username:form.username.trim()}:{})};
    await authenticate(body,signup);
    navigate("/home",{replace:true});
  }catch(err){setError(err?.message||"Unable to sign in. Please retry.");}finally{setBusy(false);setForm(f=>({...f,password:"",confirmPassword:""}));}
 };
 return <main className="min-h-screen bg-[#0b0b14] text-white p-4 sm:p-8 flex justify-center items-center relative overflow-hidden">
  <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(139,92,246,.22),transparent_65%)] pointer-events-none"/>
  <section className="relative z-10 w-full max-w-md rounded-3xl bg-white/5 border border-white/15 p-6 sm:p-9 shadow-2xl">
    <Link to="/" className="inline-flex items-center gap-2 text-sm text-gray-300 hover:text-white"><ArrowLeft size={16}/>Home</Link>
    <div className="mt-6 flex gap-3 items-center"><div className="p-3 bg-purple-500/20 rounded-xl"><LockKeyhole className="text-purple-300"/></div><div><h1 className="text-2xl font-bold">{signup?"Create a secure account":"Welcome back"}</h1><p className="text-sm text-gray-400">{signup?"Keep your writing across devices.":"Sign in to your Info Creator workspace."}</p></div></div>
    <form onSubmit={submit} className="space-y-4 mt-6">
      {signup&&<label className="block text-sm">Display name<input name="username" required maxLength={80} autoComplete="name" value={form.username} onChange={update} className={field} placeholder="Your name"/></label>}
      <label className="block text-sm">Email address<input name="email" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={update} className={field} placeholder="you@example.com"/></label>
      <label className="block text-sm">Password<div className="relative"><input name="password" type={show?"text":"password"} required minLength={signup?10:1} maxLength={128} autoComplete={signup?"new-password":"current-password"} value={form.password} onChange={update} className={field+" pr-12"} placeholder={signup?"At least 10 characters":"Your password"}/><button type="button" aria-label={show?"Hide password":"Show password"} onClick={()=>setShow(!show)} className="absolute right-3 top-4 text-gray-300">{show?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></label>
      {signup&&<label className="block text-sm">Confirm password<input name="confirmPassword" type={show?"text":"password"} required minLength={10} maxLength={128} autoComplete="new-password" value={form.confirmPassword} onChange={update} className={field}/></label>}
      {error&&<p role="alert" className="rounded-lg bg-red-500/15 border border-red-500/25 p-3 text-sm text-red-200">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-purple-600 to-pink-500 py-3 font-semibold disabled:opacity-60">{busy?"Please wait…":signup?"Create account":"Sign in"}</button>
    </form>
    <p className="mt-3 text-xs text-gray-400 flex items-center gap-1"><ShieldCheck size={15}/> Passwords are verified by the server, not stored in your browser.</p>
    <div className="mt-6 text-center space-y-3 text-sm">
      <button onClick={()=>{setParams(signup?{}:{mode:"signup"});setError("");}} className="text-purple-300 underline">{signup?"Already have an account? Sign in":"New here? Create an account"}</button>
      <Link to="/demo" className="block rounded-xl border border-white/20 py-2 text-gray-200 hover:bg-white/10">Try demo without an account</Link>
    </div>
    {legacy&&<div className="mt-5 rounded-xl border border-purple-400/20 bg-purple-500/10 p-3 text-xs text-gray-300"><p>Old browser-only accounts need a new secure registration. Your existing drafts remain on this device. Back them up now, or recover them after signing in.</p><button onClick={()=>exportDraftBackup({legacy:true})} className="mt-2 underline flex gap-1 items-center"><Download size={14}/>Download existing drafts (no passwords)</button></div>}
  </section>
 </main>;
}
