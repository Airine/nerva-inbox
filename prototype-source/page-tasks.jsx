/* ===========================================================================
   Nerva Inbox — Tasks from Messages  → window
   =========================================================================== */

const TASK_STATUS = [
  { id:"todo",        label:"To do",            dot:"var(--accent)" },
  { id:"in_progress", label:"In progress",      dot:"var(--info)" },
  { id:"waiting",     label:"Waiting on others", dot:"var(--risk-med)" },
  { id:"done",        label:"Done",             dot:"var(--text-4)" },
];
const PRIO = {
  high:{ label:"High", c:"var(--risk-high)", bg:"var(--risk-high-bg)" },
  med: { label:"Med",  c:"var(--risk-med)",  bg:"var(--risk-med-bg)" },
  low: { label:"Low",  c:"var(--text-3)",    bg:"var(--risk-low-bg)" },
};

function TaskCard({ t, app, board }) {
  const status = app.data.taskState[t.id] || t.status;
  const done = status==="done";
  const p = PRIO[t.priority];
  const overdue = /Today|Fri/.test(t.due) && t.priority==="high" && !done;
  const srcMsg = DATA.messages.find(m=>m.id===t.from);

  const cycle = (e) => { e.stopPropagation();
    const cur = status==="done"?"todo":"done";
    app.setTaskStatus(t.id, cur);
    app.toast({ title: cur==="done"?"Task completed":"Reopened", body:t.title });
  };

  return (
    <div className="card pointer msg-card" onClick={()=>srcMsg&&app.nav("detail",{id:srcMsg.id})}
      style={{padding:"13px 15px",borderLeft:"2px solid "+p.c,opacity:done?0.6:1,transition:"opacity var(--t-med),border-color var(--t-fast)"}}>
      <div className="row gap-3" style={{marginBottom:8}}>
        <button onClick={cycle} className="focusable" title="Toggle done" style={{flex:"none",width:19,height:19,borderRadius:6,
          border:"1.5px solid "+(done?"var(--accent)":"var(--border-strong)"),background:done?"var(--accent)":"transparent",
          display:"grid",placeItems:"center",transition:"all var(--t-fast)"}}>
          {done && <I.check size={12} style={{color:"var(--on-accent)"}}/>}
        </button>
        <div className="grow" style={{minWidth:0}}>
          <div className="wrap-ell" style={{fontSize:13.5,fontWeight:550,textDecoration:done?"line-through":"none"}}>{t.title}</div>
          <div className="row gap-2" style={{marginTop:3}}>
            <span className="mono" style={{fontSize:10.5,color:"var(--text-4)"}}>{t.id}</span>
            {srcMsg && <span className="row gap-1" style={{fontSize:11,color:"var(--text-3)"}}>
              <SourceBadge id={t.source}/> from {srcMsg.from?srcMsg.from.short:DATA.sources[t.source].label}</span>}
          </div>
        </div>
        <span className="badge" style={{background:p.bg,color:p.c}}>{p.label}</span>
      </div>

      {/* agent next step */}
      <div className="row gap-2" style={{alignItems:"flex-start",padding:"8px 10px",borderRadius:"var(--r-sm)",background:"var(--panel-2)",marginBottom:8}}>
        <I.sparkle size={14} style={{color:"var(--accent)",flex:"none",marginTop:2}}/>
        <div className="grow" style={{fontSize:12,color:"var(--text-2)"}}><span style={{color:"var(--text-3)",fontWeight:500}}>Next: </span>{t.next}</div>
      </div>

      <div className="row gap-2">
        {t.contact && <span className="row gap-1"><Avatar person={t.contact} size={18}/><span className="t-meta" style={{fontSize:11}}>{t.contact.short}</span></span>}
        <span className="grow"></span>
        <span className="row gap-1" style={{fontSize:11.5,color:overdue?"var(--risk-high)":"var(--text-3)",fontWeight:overdue?600:400}}>
          <I.clock size={13}/>{t.due}</span>
      </div>
    </div>
  );
}

function PageTasks({ app }) {
  const [view, setView] = React.useState("list");
  const [prio, setPrio] = React.useState(null);
  let tasks = DATA.tasks;
  if (prio) tasks = tasks.filter(t=>t.priority===prio);
  const byStatus = (s) => tasks.filter(t => (app.data.taskState[t.id]||t.status)===s);
  const total = DATA.tasks.length;

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Tasks" sub={total+" tasks the Agent extracted from your messages"}>
        <div className="seg">
          <button className={!prio?"on":""} onClick={()=>setPrio(null)}>All</button>
          <button className={prio==="high"?"on":""} onClick={()=>setPrio("high")}>High</button>
          <button className={prio==="med"?"on":""} onClick={()=>setPrio("med")}>Med</button>
        </div>
        <div className="seg">
          <button className={view==="list"?"on":""} onClick={()=>setView("list")}><I.list size={14}/></button>
          <button className={view==="board"?"on":""} onClick={()=>setView("board")}><I.layers size={14}/></button>
        </div>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        {/* banner */}
        <div className="card anim-up" style={{padding:"13px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:13,
          background:"linear-gradient(100deg,var(--accent-dim),transparent 70%)",borderColor:"var(--accent-line)",maxWidth:view==="list"?920:"none"}}>
          <AgentMark size={32} glow/>
          <div className="grow" style={{fontSize:13}}>
            <span style={{fontWeight:550}}>Every task here was lifted from a real message.</span>
            <span style={{color:"var(--text-2)"}}> I pull out commitments, deadlines and asks so nothing slips — each traces back to its source.</span>
          </div>
        </div>

        {view==="list" ? (
          <div style={{maxWidth:920,margin:"0 auto"}}>
            {TASK_STATUS.map(s=>{
              const list = byStatus(s.id); if(!list.length) return null;
              return (
                <section key={s.id} style={{marginBottom:22}}>
                  <div className="row gap-2" style={{marginBottom:10}}>
                    <span className="dot" style={{background:s.dot}}></span>
                    <span style={{fontSize:12.5,fontWeight:600}}>{s.label}</span>
                    <span className="mono" style={{fontSize:11,color:"var(--text-4)"}}>{list.length}</span>
                    <span className="grow" style={{height:1,background:"var(--border-soft)",marginLeft:4}}></span>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:12}}>
                    {list.map(t=><TaskCard key={t.id} t={t} app={app}/>)}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div style={{display:"flex",gap:14,alignItems:"flex-start",minWidth:"min-content"}}>
            {TASK_STATUS.map(s=>{
              const list = byStatus(s.id);
              return (
                <div key={s.id} style={{flex:"1 1 0",minWidth:248}}>
                  <div className="row gap-2" style={{marginBottom:10,padding:"0 2px"}}>
                    <span className="dot" style={{background:s.dot}}></span>
                    <span style={{fontSize:12.5,fontWeight:600}}>{s.label}</span>
                    <span className="mono" style={{fontSize:11,color:"var(--text-4)"}}>{list.length}</span>
                  </div>
                  <div className="col gap-2" style={{background:"var(--bg-sink)",borderRadius:"var(--r-lg)",padding:10,minHeight:120,border:"1px solid var(--border-soft)"}}>
                    {list.map(t=><TaskCard key={t.id} t={t} app={app} board/>)}
                    {!list.length && <div style={{padding:18,textAlign:"center",fontSize:12,color:"var(--text-4)"}}>Nothing here</div>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

Object.assign(window, { TaskCard, PageTasks });
