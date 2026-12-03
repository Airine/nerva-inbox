/* ===========================================================================
   Nerva Inbox — Service Agent (multi-step run)  → window
   =========================================================================== */

const SVC_OPTIONS = [
  { id:"a", rec:true,  flight:"LH 455 · nonstop", dep:"Wed 6:10 PM SFO", arr:"Thu 2:05 PM FRA", seat:"14C aisle", fare:"No fare difference", note:"Arrives 5h before your dinner · Star Alliance (keeps status)" },
  { id:"b", rec:false, flight:"UA 900 + LH 1118", dep:"Wed 3:40 PM SFO", arr:"Thu 11:40 AM FRA", seat:"9C aisle", fare:"+ $120", note:"1 stop in Munich · earliest arrival" },
  { id:"c", rec:false, flight:"LH 441 · nonstop", dep:"Thu 6:10 PM SFO", arr:"Fri 9:05 AM FRA", seat:"14C aisle", fare:"No fare difference", note:"Conflicts with Thu 7 PM dinner", bad:true },
];

function StepNode({ step, last }) {
  const s = step.state;
  return (
    <div style={{display:"flex",gap:13}}>
      <div className="col" style={{alignItems:"center",flex:"none"}}>
        <span style={{width:24,height:24,borderRadius:"50%",display:"grid",placeItems:"center",flex:"none",
          background: s==="done"?"var(--accent)":s==="active"?"var(--accent-dim)":"var(--panel-2)",
          border:"1px solid "+(s==="pending"?"var(--border)":"var(--accent-line)"),transition:"all var(--t-med)"}}>
          {s==="done" ? <I.check size={13} style={{color:"var(--on-accent)"}}/> :
           s==="active" ? <span className="spinner"></span> :
           <span style={{width:6,height:6,borderRadius:"50%",background:"var(--text-4)"}}></span>}
        </span>
        {!last && <span style={{width:2,flex:1,minHeight:18,background: s==="done"?"var(--accent-line)":"var(--border-soft)",marginTop:2,marginBottom:2}}></span>}
      </div>
      <div className="grow" style={{paddingBottom:18,opacity: s==="pending"?0.5:1,transition:"opacity var(--t-med)"}}>
        <div className="row gap-2" style={{marginBottom:4}}>
          <span style={{fontSize:13,fontWeight:600,color: s==="active"?"var(--accent)":"var(--text)"}}>{step.label}</span>
          {step.at && <span className="mono" style={{fontSize:10.5,color:"var(--text-4)"}}>{step.at}</span>}
          {s==="active" && <span className="grow" style={{textAlign:"right"}}><Thinking label="Working"/></span>}
        </div>
        <div style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.55}}>{step.text}</div>
        {step.agentLine && s!=="pending" && (
          <div className="anim-up" style={{marginTop:8,padding:"9px 12px",borderRadius:"var(--r-md)",background:"var(--accent-dim)",
            border:"1px solid var(--accent-line)",fontSize:12.5,color:"var(--text)",display:"flex",gap:8}}>
            <AgentMark size={18}/><span className="grow">“{step.agentLine}”</span>
          </div>
        )}
      </div>
    </div>
  );
}

function PageService({ app }) {
  const [active, setActive] = React.useState("svc1");
  const [progress, setProgress] = React.useState(3); // index of furthest active step
  const [showOpts, setShowOpts] = React.useState(false);
  const [picked, setPicked] = React.useState(null);
  const [confirmed, setConfirmed] = React.useState(false);

  // auto-advance the active run
  React.useEffect(() => {
    if (active!=="svc1") return;
    let t1, t2;
    t1 = setTimeout(() => { setProgress(4); }, 2600);       // wait → summarize
    t2 = setTimeout(() => { setShowOpts(true); }, 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [active]);

  const steps = DATA.serviceSteps.map((s,i) => {
    let state = "pending";
    if (i < progress) state = "done";
    else if (i === progress) state = showOpts ? "done" : "active";
    if (showOpts && s.id===5) state = "done";
    return { ...s, state };
  });

  const replay = () => { setProgress(3); setShowOpts(false); setPicked(null); setConfirmed(false);
    setTimeout(()=>{ setProgress(4); setTimeout(()=>setShowOpts(true),400); }, 1600); };

  const confirm = () => { setConfirmed(true);
    app.toast({ icon:"agent", title:"Booking confirmed", body:"LH 455 · seat 14C · confirmation to your email" }); };

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Service Agent" sub="Let the Agent handle errands with the outside world — on your behalf">
        <Btn variant="default" icon={I.refresh} onClick={replay}>Replay run</Btn>
        <Btn variant="primary" icon={I.plus} onClick={()=>app.toast({icon:"agent",title:"New request",body:"Describe the errand and the Agent will plan it"})}>New request</Btn>
      </Topbar>

      <div className="grow" style={{display:"flex",minHeight:0,overflowX:"auto"}}>
        {/* task list */}
        <div className="scroll" style={{flex:"none",width:300,borderRight:"1px solid var(--border-soft)",padding:"16px 14px 40px"}}>
          <div className="t-eyebrow" style={{margin:"0 0 10px 2px"}}>Active errands</div>
          <div className="col gap-2">
            {DATA.serviceTasks.map(s=>{
              const Ico = I[s.icon]||I.zap;
              const on = s.id===active;
              return (
                <button key={s.id} onClick={()=>setActive(s.id)} className="focusable" style={{textAlign:"left",
                  padding:"11px 12px",borderRadius:"var(--r-md)",border:"1px solid "+(on?"var(--accent-line)":"var(--border-soft)"),
                  background: on?"var(--accent-dim)":"var(--card)",transition:"all var(--t-fast)"}}>
                  <div className="row gap-2" style={{marginBottom:5}}>
                    <Ico size={16} style={{color: on?"var(--accent)":"var(--text-3)",flex:"none"}}/>
                    <span className="grow wrap-ell" style={{fontSize:12.5,fontWeight:550}}>{s.title}</span>
                  </div>
                  <div className="row gap-2">
                    <span className="badge" style={{
                      background: s.status==="active"?"var(--accent-dim)":s.status==="done"?"var(--risk-low-bg)":"var(--panel-2)",
                      color: s.status==="active"?"var(--accent)":"var(--text-3)"}}>
                      {s.status==="active" && <span className="live-dot" style={{width:6,height:6}}></span>}
                      {s.status==="active"?"Running":s.status==="done"?"Done":"Queued"}</span>
                    <span className="grow"></span>
                    <RiskBadge level={s.risk}/>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* run detail */}
        <div className="scroll grow" style={{minWidth:380,padding:"22px 26px 60px"}}>
          {active==="svc1" ? (
            <div style={{maxWidth:620,margin:"0 auto"}}>
              <div className="row gap-3" style={{marginBottom:6}}>
                <span style={{width:40,height:40,borderRadius:"var(--r-md)",background:"var(--accent-dim)",color:"var(--accent)",display:"grid",placeItems:"center",flex:"none"}}><I.plane size={22}/></span>
                <div className="grow">
                  <h2 className="t-h1" style={{fontSize:18}}>Rebook LH441 — cancelled flight</h2>
                  <div className="t-meta">Goal: protect your Thursday 7 PM Berlin investor dinner</div>
                </div>
                <RiskBadge level="med"/>
              </div>

              <div className="card" style={{padding:"18px 18px 4px",marginTop:16}}>
                <div className="t-eyebrow" style={{marginBottom:16}}>Agent run · live</div>
                {steps.map((s,i)=><StepNode key={s.id} step={s} last={i===steps.length-1 && !showOpts}/>)}

                {/* options reveal */}
                {showOpts && (
                  <div className="anim-up" style={{paddingBottom:14}}>
                    <div className="row gap-2" style={{marginBottom:12}}>
                      <span style={{width:24,height:24,borderRadius:"50%",background:"var(--accent)",display:"grid",placeItems:"center"}}><I.check size={13} style={{color:"var(--on-accent)"}}/></span>
                      <span style={{fontSize:13,fontWeight:600}}>Found 3 options — pick one to book</span>
                    </div>
                    <div className="col gap-2" style={{paddingLeft:37}}>
                      {SVC_OPTIONS.map(o=>(
                        <button key={o.id} disabled={confirmed} onClick={()=>!o.bad&&setPicked(o.id)} className="focusable"
                          style={{textAlign:"left",padding:"12px 14px",borderRadius:"var(--r-md)",cursor:o.bad?"not-allowed":"pointer",
                            opacity:o.bad?0.55:1,
                            border:"1px solid "+(picked===o.id?"var(--accent)":o.rec?"var(--accent-line)":"var(--border)"),
                            background: picked===o.id?"var(--accent-dim)":"var(--panel-2)",transition:"all var(--t-fast)"}}>
                          <div className="row gap-2" style={{marginBottom:6}}>
                            <span style={{fontSize:13,fontWeight:600}}>{o.flight}</span>
                            {o.rec && <Badge tone="accent" icon={I.sparkle}>Recommended</Badge>}
                            {o.bad && <span className="risk risk-high"><span className="dot"></span>Schedule clash</span>}
                            <span className="grow"></span>
                            <span className="row gap-1" style={{flex:"none"}}>
                              <span style={{width:16,height:16,borderRadius:"50%",border:"1.5px solid "+(picked===o.id?"var(--accent)":"var(--border-strong)"),background:picked===o.id?"var(--accent)":"transparent",display:"grid",placeItems:"center"}}>
                                {picked===o.id&&<I.check size={10} style={{color:"var(--on-accent)"}}/>}</span>
                            </span>
                          </div>
                          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:6}}>
                            {[["Depart",o.dep],["Arrive",o.arr],["Seat / fare",o.seat+" · "+o.fare]].map(([k,v])=>(
                              <div key={k}><div className="t-meta" style={{fontSize:10}}>{k}</div><div style={{fontSize:12,fontWeight:500}}>{v}</div></div>
                            ))}
                          </div>
                          <div style={{fontSize:11.5,color:o.bad?"var(--risk-high)":"var(--text-3)"}}>{o.note}</div>
                        </button>
                      ))}
                    </div>

                    {/* confirm gate */}
                    <div style={{paddingLeft:37,marginTop:14}}>
                      <div className="row gap-2" style={{padding:"11px 13px",borderRadius:"var(--r-md)",background:"var(--risk-med-bg)",border:"1px solid color-mix(in oklch,var(--risk-med),transparent 70%)",marginBottom:12}}>
                        <I.lock size={15} style={{color:"var(--risk-med)",flex:"none"}}/>
                        <span style={{fontSize:12,color:"var(--text-2)"}}>This changes a booking and your schedule — I won't confirm anything until you approve.</span>
                      </div>
                      {confirmed ? (
                        <div className="row gap-2" style={{color:"var(--accent)",fontSize:13.5,fontWeight:600}}><I.check size={17}/>Booked LH 455 · confirmation sent to your email</div>
                      ) : (
                        <div className="row gap-2">
                          <Btn variant="primary" icon={I.check} onClick={confirm} disabled={!picked} style={{opacity:picked?1:0.5}}>
                            Approve & book {picked?("option "+picked.toUpperCase()):""}</Btn>
                          <Btn variant="ghost" onClick={()=>app.toast({title:"Asked Agent for more options"})}>Show more</Btn>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{maxWidth:620,margin:"0 auto",display:"grid",placeItems:"center",height:"60%",textAlign:"center"}}>
              <div>
                <AgentMark size={40} glow/>
                <div style={{fontSize:15,fontWeight:600,margin:"14px 0 4px"}}>{DATA.serviceTasks.find(s=>s.id===active).title}</div>
                <div className="t-dim" style={{fontSize:13,maxWidth:360}}>{DATA.serviceTasks.find(s=>s.id===active).desc}</div>
                <Btn variant="soft" style={{marginTop:16}} icon={I.zap} onClick={()=>{setActive("svc1");}}>View the live rebooking run →</Btn>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

window.PageService = PageService;
