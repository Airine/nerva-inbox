/* ===========================================================================
   Nerva Inbox — app shell: Sidebar, Topbar, Toasts, Command palette → window
   =========================================================================== */

const NAV = [
  { id:"inbox",   label:"Priority Inbox", icon:I.inbox,   badge:"decide" },
  { id:"tasks",   label:"Tasks",          icon:I.task,    badge:"tasksOpen" },
  { id:"service", label:"Service Agent",  icon:I.zap },
];
const NAV2 = [
  { id:"activity",label:"Activity Log",   icon:I.shield },
  { id:"memory",  label:"Agent Memory",   icon:I.brain },
];

function Logo({ size=26 }) {
  return (
    <div className="row gap-2" style={{userSelect:"none"}}>
      <span style={{width:size,height:size,borderRadius:size*0.32,flex:"none",display:"inline-flex",
        alignItems:"center",justifyContent:"center",position:"relative",
        background:"linear-gradient(150deg, var(--accent) 0%, color-mix(in oklch, var(--accent), #000 18%) 100%)",
        boxShadow:"0 2px 10px -2px var(--accent-line), inset 0 1px 0 rgba(255,255,255,.25)"}}>
        <svg viewBox="0 0 24 24" width={size*0.62} height={size*0.62} fill="none" stroke="var(--on-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 18V6l14 12V6"/>
        </svg>
      </span>
      <span style={{fontWeight:600,fontSize:15.5,letterSpacing:"-0.02em"}}>Nerva</span>
    </div>
  );
}

function Sidebar({ app }) {
  const { route, nav, automation, data } = app;
  const groupCounts = {};
  DATA.groups.forEach(g => groupCounts[g.id] = data.messages.filter(m=>m.group===g.id && !data.removed[m.id]).length);
  const level = DATA.automationLevels.find(l=>l.id===automation);

  return (
    <aside style={{width:248,flex:"none",background:"var(--bg-sink)",borderRight:"1px solid var(--border-soft)",
      display:"flex",flexDirection:"column",height:"100%"}}>
      {/* brand */}
      <div style={{padding:"15px 16px 12px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
        <Logo/>
        <IconBtn icon={I.cmd} sm onClick={()=>app.setPalette(true)} title="Command (⌘K)"/>
      </div>

      {/* agent status pill */}
      <button onClick={()=>nav("memory")} style={{margin:"0 12px 10px",padding:"9px 11px",borderRadius:"var(--r-md)",
        background:"var(--panel)",border:"1px solid var(--border-soft)",display:"flex",alignItems:"center",gap:9,textAlign:"left",
        transition:"border-color var(--t-fast)"}} className="focusable hov-border">
        <AgentMark size={26} glow/>
        <div className="grow" style={{minWidth:0}}>
          <div style={{fontSize:12.5,fontWeight:550,display:"flex",alignItems:"center",gap:6}}>
            Agent active <span className="live-dot"></span>
          </div>
          <div className="wrap-ell" style={{fontSize:11,color:"var(--text-3)"}}>{level.label}</div>
        </div>
        <I.chevR size={14} style={{color:"var(--text-4)"}}/>
      </button>

      <nav className="scroll" style={{flex:1,padding:"4px 10px",overflowX:"hidden"}}>
        {NAV.map(n => (
          <NavItem key={n.id} item={n} active={route.page===n.id} count={n.badge?app.counts[n.badge]:0}
            onClick={()=>nav(n.id)} accent={n.badge==="decide"}/>
        ))}

        {/* inbox sub-buckets */}
        {route.page==="inbox" && (
          <div className="anim-in" style={{margin:"4px 0 8px",paddingLeft:8}}>
            {DATA.groups.map(g => (
              <button key={g.id} onClick={()=>app.setInboxFilter(g.id)}
                className="focusable" style={{width:"100%",display:"flex",alignItems:"center",gap:9,padding:"5px 9px",borderRadius:"var(--r-xs)",
                  textAlign:"left",color: app.inboxFilter===g.id?"var(--text)":"var(--text-3)",
                  background: app.inboxFilter===g.id?"var(--panel-2)":"transparent",fontSize:12.5,transition:"all var(--t-fast)"}}>
                <span className="dot" style={{background: g.accent==="accent"?"var(--accent)":g.accent==="info"?"var(--info)":"var(--text-4)"}}></span>
                <span className="grow wrap-ell">{g.label}</span>
                <span className="mono" style={{fontSize:11,color:"var(--text-4)"}}>{groupCounts[g.id]}</span>
              </button>
            ))}
          </div>
        )}

        <div style={{height:1,background:"var(--border-soft)",margin:"8px 8px"}}></div>
        {NAV2.map(n => (
          <NavItem key={n.id} item={n} active={route.page===n.id} onClick={()=>nav(n.id)}/>
        ))}
      </nav>

      {/* footer */}
      <div style={{padding:"10px 12px",borderTop:"1px solid var(--border-soft)"}}>
        <button onClick={()=>nav("onboarding")} className="focusable" style={{width:"100%",display:"flex",alignItems:"center",gap:9,
          padding:"7px 9px",borderRadius:"var(--r-sm)",color:"var(--text-3)",fontSize:12.5,marginBottom:4}}>
          <I.link size={16}/><span className="grow" style={{textAlign:"left"}}>Connect sources</span>
          <span className="mono" style={{fontSize:10.5,color:"var(--accent)"}}>{Object.values(DATA.sources).filter(s=>s.connected).length}/{Object.keys(DATA.sources).length}</span>
        </button>
        <div style={{display:"flex",alignItems:"center",gap:8,padding:"4px 4px 2px"}}>
          <Avatar person={DATA.people.maya} size={28}/>
          <div className="grow" style={{minWidth:0}}>
            <div className="wrap-ell" style={{fontSize:12.5,fontWeight:500}}>Maya Chen</div>
            <div className="wrap-ell" style={{fontSize:11,color:"var(--text-3)"}}>Ravel · Founder</div>
          </div>
          <IconBtn icon={app.theme==="dark"?I.sun:I.moon} sm onClick={app.toggleTheme} title="Toggle theme"/>
        </div>
      </div>
    </aside>
  );
}

function NavItem({ item, active, count, onClick, accent }) {
  const Ico = item.icon;
  return (
    <button onClick={onClick} className="focusable nav-item" style={{
      width:"100%",display:"flex",alignItems:"center",gap:10,padding:"7px 9px",borderRadius:"var(--r-sm)",
      textAlign:"left",fontSize:13,fontWeight: active?550:450,marginBottom:1,
      color: active?"var(--text)":"var(--text-2)", background: active?"var(--panel-2)":"transparent",
      transition:"all var(--t-fast)"}}>
      <Ico size={17} style={{color: active?"var(--accent)":"var(--text-3)",flex:"none"}}/>
      <span className="grow">{item.label}</span>
      {count>0 && (
        <span className="mono" style={{fontSize:10.5,minWidth:18,height:18,padding:"0 5px",borderRadius:99,display:"inline-flex",
          alignItems:"center",justifyContent:"center",
          background: accent?"var(--accent)":"var(--panel-2)", color: accent?"var(--on-accent)":"var(--text-3)",
          fontWeight:600,boxShadow: accent?"none":"inset 0 0 0 1px var(--border)"}}>{count}</span>
      )}
    </button>
  );
}

// ---- contextual top bar ----
function Topbar({ app, title, sub, children }) {
  return (
    <header style={{height:56,flex:"none",borderBottom:"1px solid var(--border-soft)",display:"flex",alignItems:"center",
      gap:12,padding:"0 20px",background:"color-mix(in oklch, var(--bg), transparent 8%)",backdropFilter:"blur(8px)",position:"relative",zIndex:5}}>
      <div className="grow" style={{minWidth:0}}>
        <div className="row gap-2" style={{minWidth:0}}>
          <h1 className="t-h2 wrap-ell">{title}</h1>
        </div>
        {sub && <div className="wrap-ell" style={{fontSize:12,color:"var(--text-3)",marginTop:1}}>{sub}</div>}
      </div>
      {children}
    </header>
  );
}

// ---- toasts ----
function Toasts({ toasts, dismiss }) {
  return (
    <div style={{position:"fixed",bottom:20,left:"50%",transform:"translateX(-50%)",zIndex:200,
      display:"flex",flexDirection:"column",gap:8,alignItems:"center",pointerEvents:"none"}}>
      {toasts.map(t => (
        <div key={t.id} className="anim-scale" style={{pointerEvents:"auto",display:"flex",alignItems:"center",gap:10,
          padding:"10px 12px 10px 14px",borderRadius:"var(--r-md)",background:"var(--raised)",
          boxShadow:"var(--shadow-pop)",minWidth:280,maxWidth:440}}>
          {t.icon==="agent" ? <AgentMark size={22}/> :
           <span style={{color: t.tone==="danger"?"var(--risk-high)":"var(--accent)",display:"flex"}}>
             {t.tone==="danger"?<I.alert size={18}/>:<I.check size={18}/>}</span>}
          <div className="grow">
            <div style={{fontSize:13,fontWeight:500}}>{t.title}</div>
            {t.body && <div style={{fontSize:12,color:"var(--text-3)",marginTop:1}}>{t.body}</div>}
          </div>
          {t.undo && <button className="btn btn-ghost btn-sm" onClick={()=>{t.undo();dismiss(t.id);}}><I.undo size={13}/>Undo</button>}
          <IconBtn icon={I.plus} sm onClick={()=>dismiss(t.id)} style={{transform:"rotate(45deg)"}}/>
        </div>
      ))}
    </div>
  );
}

// ---- command palette ----
function CommandPalette({ app, onClose }) {
  const [q, setQ] = React.useState("");
  const ref = React.useRef();
  React.useEffect(()=>{ ref.current && ref.current.focus(); },[]);
  const cmds = [
    { label:"Go to Priority Inbox", icon:I.inbox, run:()=>app.nav("inbox") },
    { label:"Go to Tasks", icon:I.task, run:()=>app.nav("tasks") },
    { label:"Go to Service Agent", icon:I.zap, run:()=>app.nav("service") },
    { label:"Go to Activity Log", icon:I.shield, run:()=>app.nav("activity") },
    { label:"Go to Agent Memory", icon:I.brain, run:()=>app.nav("memory") },
    { label:"Connect a new source", icon:I.link, run:()=>app.nav("onboarding") },
    { label:"Toggle light / dark theme", icon:app.theme==="dark"?I.sun:I.moon, run:app.toggleTheme },
    { label:"Ask Agent to draft a reply", icon:I.pen, run:()=>{app.nav("inbox");app.toast({title:"Pick a message for the Agent to draft"});} },
  ];
  const filtered = cmds.filter(c => c.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:300,background:"var(--scrim)",backdropFilter:"blur(2px)",
      display:"flex",alignItems:"flex-start",justifyContent:"center",paddingTop:"14vh"}} className="anim-in">
      <div onClick={e=>e.stopPropagation()} className="anim-scale" style={{width:540,maxWidth:"92vw",background:"var(--raised)",
        borderRadius:"var(--r-lg)",boxShadow:"var(--shadow-lg)",border:"1px solid var(--border)",overflow:"hidden"}}>
        <div className="row gap-3" style={{padding:"14px 16px",borderBottom:"1px solid var(--border-soft)"}}>
          <I.search size={18} style={{color:"var(--text-3)"}}/>
          <input ref={ref} value={q} onChange={e=>setQ(e.target.value)} placeholder="Search commands, messages, people…"
            style={{flex:1,background:"none",border:"none",outline:"none",fontSize:15}}/>
          <kbd>esc</kbd>
        </div>
        <div className="scroll" style={{maxHeight:340,padding:6}}>
          {filtered.map((c,i)=>(
            <button key={i} onClick={()=>{c.run();onClose();}} className="focusable cmd-row" style={{width:"100%",display:"flex",
              alignItems:"center",gap:11,padding:"9px 11px",borderRadius:"var(--r-sm)",textAlign:"left",fontSize:13.5,color:"var(--text)"}}>
              <c.icon size={17} style={{color:"var(--text-3)"}}/>{c.label}
            </button>
          ))}
          {filtered.length===0 && <div style={{padding:20,textAlign:"center",color:"var(--text-3)",fontSize:13}}>No matches</div>}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { Logo, Sidebar, NavItem, Topbar, Toasts, CommandPalette });
