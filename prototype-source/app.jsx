/* ===========================================================================
   Nerva Inbox — App root: state, routing, theme, toasts → mounts #root
   =========================================================================== */

function Placeholder({ title }) {
  return <div className="col" style={{height:"100%"}}>
    <div className="grow" style={{display:"grid",placeItems:"center",color:"var(--text-3)"}}>{title} — coming up</div>
  </div>;
}

let _tid = 0;

function App() {
  const [theme, setTheme] = React.useState(() => localStorage.getItem("nerva-theme") || "dark");
  const [route, setRoute] = React.useState({ page:"onboarding", params:{} });
  const [inboxFilter, setInboxFilter] = React.useState(null);
  const [palette, setPalette] = React.useState(false);
  const [toasts, setToasts] = React.useState([]);
  const [automation, setAutomation] = React.useState("auto");

  // mutable message/task state
  const [msgState, setMsgState] = React.useState({});
  const [removed, setRemoved] = React.useState({});
  const [taskState, setTaskState] = React.useState({});

  React.useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("nerva-theme", theme);
  }, [theme]);

  // keyboard: ⌘K palette, esc closes
  React.useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="k") { e.preventDefault(); setPalette(p=>!p); }
      if (e.key==="Escape") setPalette(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const dismiss = (id) => setToasts(t => t.filter(x=>x.id!==id));
  const toast = (t) => {
    const id = ++_tid;
    setToasts(list => [...list, { id, ...t }]);
    if (!t.sticky) setTimeout(() => dismiss(id), t.duration||4200);
    return id;
  };

  const nav = (page, params={}) => {
    setRoute({ page, params });
    if (page!=="inbox") setInboxFilter(null);
    const sc = document.querySelector(".main-scroll"); if (sc) sc.scrollTop = 0;
  };

  const toggleTheme = () => setTheme(t => t==="dark"?"light":"dark");

  const markRead = (id) => setMsgState(s => ({ ...s, [id]: { ...s[id], read:true } }));
  const confirmSend = (m) => {
    setMsgState(s => ({ ...s, [m.id]: { ...s[m.id], sent:true, read:true } }));
    toast({ icon:"agent", title:"Reply sent on your behalf", body:`To ${m.from?m.from.name:"recipient"} · logged to Activity`,
      undo:()=>setMsgState(s=>({ ...s, [m.id]:{ ...s[m.id], sent:false } })) });
  };
  const removeMsg = (m, verb) => {
    setRemoved(r => ({ ...r, [m.id]: true }));
    toast({ title:`${verb} · ${m.subject}`, undo:()=>setRemoved(r=>{ const n={...r}; delete n[m.id]; return n; }) });
    if (route.page==="detail") nav("inbox");
  };

  const counts = {
    decide: DATA.messages.filter(m=>m.group==="decide" && !removed[m.id]).length,
    confirm: DATA.messages.filter(m=>m.group==="confirm" && !removed[m.id] && !(msgState[m.id]&&msgState[m.id].sent)).length,
    tasksOpen: DATA.tasks.filter(t=>{ const st=taskState[t.id]||t.status; return st!=="done"; }).length,
  };

  const data = { messages: DATA.messages, msgState, removed, tasks: DATA.tasks, taskState };

  const app = {
    theme, toggleTheme, route, nav, inboxFilter, setInboxFilter, palette, setPalette,
    toast, automation, setAutomation, data, counts,
    markRead, confirmSend, removeMsg,
    setTaskStatus: (id, status) => setTaskState(s=>({ ...s, [id]:status })),
  };

  const Pages = {
    onboarding: window.PageOnboarding,
    inbox: window.PageInbox,
    detail: window.PageDetail,
    draft: window.PageDraft,
    tasks: window.PageTasks,
    service: window.PageService,
    memory: window.PageMemory,
    activity: window.PageActivity,
  };
  const Current = Pages[route.page] || (() => <Placeholder title={route.page}/>);

  const showShell = route.page !== "onboarding";

  return (
    <div style={{display:"flex",height:"100%"}}>
      {showShell && <Sidebar app={app}/>}
      <main className="grow" style={{minWidth:0,display:"flex",flexDirection:"column",height:"100%",position:"relative"}}>
        <div key={route.page+JSON.stringify(route.params)} className="anim-in" style={{height:"100%",display:"flex",flexDirection:"column"}}>
          <Current app={app}/>
        </div>
      </main>
      {palette && <CommandPalette app={app} onClose={()=>setPalette(false)}/>}
      <Toasts toasts={toasts} dismiss={dismiss}/>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App/>);
