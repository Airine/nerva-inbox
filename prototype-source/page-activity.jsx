/* ===========================================================================
   Nerva Inbox — Agent Activity / Audit Log  → window
   =========================================================================== */

const ACT = {
  read:    { label:"Read",    icon:I.eye,     c:"var(--text-3)" },
  draft:   { label:"Drafted", icon:I.pen,     c:"var(--info)" },
  send:    { label:"Sent",    icon:I.send,    c:"var(--accent)" },
  tool:    { label:"Tool",    icon:I.zap,     c:"var(--accent)" },
  archive: { label:"Archived",icon:I.archive, c:"var(--text-3)" },
};
const APPROVED = {
  auto:    { label:"Auto-approved", c:"var(--accent)", icon:I.sparkle },
  pending: { label:"Awaiting you",  c:"var(--risk-med)", icon:I.clock },
  "n/a":   { label:"No action",     c:"var(--text-4)", icon:I.eye },
};

function AuditRow({ a, app, idx }) {
  const act = ACT[a.action];
  const ap = APPROVED[a.approved];
  const msg = DATA.messages.find(m=>m.id===a.ref);
  return (
    <div className="audit-row anim-up" style={{animationDelay:(idx*0.03)+"s",display:"grid",
      gridTemplateColumns:"58px 28px 1fr auto",gap:14,alignItems:"start",padding:"13px 16px",borderBottom:"1px solid var(--border-soft)"}}>
      <span className="mono" style={{fontSize:11,color:"var(--text-4)",paddingTop:3}}>{a.when}</span>
      <span style={{width:28,height:28,borderRadius:"var(--r-sm)",background:"var(--panel-2)",display:"grid",placeItems:"center",color:act.c,flex:"none"}}>
        <act.icon size={15}/></span>
      <div className="grow" style={{minWidth:0}}>
        <div className="row gap-2" style={{marginBottom:2,flexWrap:"wrap"}}>
          <span style={{fontSize:11,fontWeight:600,color:act.c,fontFamily:"var(--font-mono)",letterSpacing:".02em"}}>{act.label.toUpperCase()}</span>
          <span style={{fontSize:13,fontWeight:500}}>{a.what}</span>
        </div>
        <div style={{fontSize:12,color:"var(--text-3)",lineHeight:1.5}}>{a.detail}</div>
        {msg && <button className="row gap-1" style={{fontSize:11.5,color:"var(--accent)",marginTop:5}} onClick={()=>app.nav("detail",{id:msg.id})}>
          <I.link size={12}/>View source · {msg.subject.length>34?msg.subject.slice(0,34)+"…":msg.subject}</button>}
      </div>
      <div className="col gap-2" style={{alignItems:"flex-end",flex:"none"}}>
        <RiskBadge level={a.risk}/>
        <span className="row gap-1" style={{fontSize:11,color:ap.c,fontWeight:500}}><ap.icon size={12}/>{ap.label}</span>
        <span className="t-meta" style={{fontSize:10.5}}>via {a.tool}</span>
      </div>
    </div>
  );
}

function PageActivity({ app }) {
  const [filter, setFilter] = React.useState(null);
  const list = filter ? DATA.audit.filter(a=>{
    if (filter==="pending") return a.approved==="pending";
    if (filter==="acted") return a.action==="send"||a.action==="tool"||a.action==="archive";
    return true;
  }) : DATA.audit;

  const stats = [
    { k:"Actions today", v:DATA.audit.length },
    { k:"Auto-approved", v:DATA.audit.filter(a=>a.approved==="auto").length },
    { k:"Awaiting you",  v:DATA.audit.filter(a=>a.approved==="pending").length, accent:true },
    { k:"High-risk acts", v:0, sub:"none taken alone" },
  ];

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Activity Log" sub="Every read, draft, send and tool call — transparent, reversible">
        <div className="seg">
          <button className={!filter?"on":""} onClick={()=>setFilter(null)}>All</button>
          <button className={filter==="acted"?"on":""} onClick={()=>setFilter("acted")}>Actions taken</button>
          <button className={filter==="pending"?"on":""} onClick={()=>setFilter("pending")}>Awaiting you</button>
        </div>
        <Btn variant="default" icon={I.doc} onClick={()=>app.toast({title:"Exported audit log",body:"CSV downloaded"})}>Export</Btn>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:860,margin:"0 auto"}}>
          {/* trust banner + stats */}
          <div className="card anim-up" style={{padding:"15px 18px",marginBottom:18,borderColor:"var(--accent-line)",
            background:"linear-gradient(110deg,var(--accent-dim),transparent 65%)"}}>
            <div className="row gap-2" style={{marginBottom:14}}>
              <I.shield size={18} style={{color:"var(--accent)"}}/>
              <span style={{fontSize:13.5,fontWeight:600}}>Nothing happens behind your back.</span>
              <span style={{fontSize:13,color:"var(--text-2)"}}>The Agent never took a high-risk action without your approval. Any send can be undone.</span>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12}}>
              {stats.map(s=>(
                <div key={s.k} style={{padding:"10px 13px",borderRadius:"var(--r-sm)",background:"var(--card)",border:"1px solid var(--border-soft)"}}>
                  <div style={{fontSize:22,fontWeight:650,letterSpacing:"-0.02em",color:s.accent?"var(--accent)":"var(--text)"}}>{s.v}</div>
                  <div className="t-meta" style={{fontSize:11}}>{s.k}</div>
                  {s.sub && <div style={{fontSize:10,color:"var(--accent)",marginTop:1}}>{s.sub}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{overflow:"hidden"}}>
            <div className="row gap-2" style={{padding:"11px 16px",borderBottom:"1px solid var(--border-soft)",background:"var(--panel)"}}>
              <I.list size={15} style={{color:"var(--text-3)"}}/>
              <span className="t-eyebrow">Timeline · today</span>
              <span className="grow"></span>
              <span className="t-meta" style={{fontSize:11}}>{list.length} entries</span>
            </div>
            <div>
              {list.map((a,i)=><AuditRow key={a.id} a={a} app={app} idx={i}/>)}
              {list.length===0 && <div style={{padding:30,textAlign:"center",color:"var(--text-3)",fontSize:13}}>No entries match this filter</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

window.PageActivity = PageActivity;
