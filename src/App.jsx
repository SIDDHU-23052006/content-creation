import { BrowserRouter,Routes,Route,useNavigate } from "react-router-dom";
import { useEffect,useState } from "react";
import ThemeProvider from "./context/ThemeContext";
import { PromptProvider } from "./context/PromptContext";
import { ABProvider } from "./context/ABContext";
import EditorWorkspace from "./pages/EditorWorkspace";
import Loader from "./components/Loader";
import Intro from "./pages/Intro";
import Home from "./pages/Home";
import Sign from "./pages/Sign";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import { bootstrapAuth } from "./services/authService";
import { beginGuestWorkspace,getWorkspaceSession,workspaceStorage } from "./services/workspaceStorage";
import { sampleHistory } from "./utils/dashboardMetrics";

function DemoEntry() {
  const navigate=useNavigate();
  useEffect(()=>{
    beginGuestWorkspace();
    if(!workspaceStorage.getItem("creator_chat_history")) {
      const sample=sampleHistory().map(chat=>({...chat,title:"Sample: "+chat.title,messages:chat.messages.map((m,i)=>({...m,messageId:Date.now()+i,meta:{...m.meta,demoSample:true}}))}));
      workspaceStorage.setItem("creator_chat_history",JSON.stringify(sample));
    }
    navigate("/home",{replace:true});
  },[navigate]);
  return <Loader/>;
}
function AppRoutes() {
  const [session,setSession]=useState(getWorkspaceSession);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let active=true;
    const onChange=()=>{if(active)setSession(getWorkspaceSession())};
    window.addEventListener("workspace-auth-changed",onChange);
    bootstrapAuth().finally(()=>{if(active){onChange();setReady(true)}});
    return()=>{active=false;window.removeEventListener("workspace-auth-changed",onChange)};
  },[]);
  if(!ready)return <Loader/>;
  const active=session.mode!=="anonymous";
  return <Routes key={session.user?.id||"public"}>
    <Route path="/" element={active?<Home/>:<Intro/>}/>
    <Route path="/intro" element={<Intro/>}/>
    <Route path="/demo" element={<DemoEntry/>}/>
    <Route path="/home" element={active?<Home/>:<Sign/>}/>
    <Route path="/history/:chatId" element={active?<Home/>:<Sign/>}/>
    <Route path="/sign" element={<Sign/>}/>
    <Route path="/dashboard" element={active?<Dashboard/>:<Sign/>}/>
    <Route path="/editor" element={active?<EditorWorkspace/>:<Sign/>}/>
    <Route path="/profile" element={active?<Profile/>:<Sign/>}/>
    <Route path="*" element={active?<Home/>:<Intro/>}/>
  </Routes>;
}
export default function App() {
  return <ThemeProvider><PromptProvider><ABProvider><BrowserRouter><AppRoutes/></BrowserRouter></ABProvider></PromptProvider></ThemeProvider>;
}
