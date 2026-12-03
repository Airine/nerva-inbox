/* ===========================================================================
   Nerva Inbox — Onboarding / Connect Sources  → window
   =========================================================================== */

function PageOnboarding({ app }) {
  const [conn, setConn] = React.useState(() => {
    const o = {}; Object.values(DATA.sources).forEach(s=>o[s.id]=s.connected); return o;
  });
  const [level, setLevel] = React.useState(app.automation);
  const order = ["email","telegram","slack","discord","x","calendar","notion","rss","whatsapp","drive","wechat"];
  const count = Object.values(conn).filter(Boolean).length;

  const toggle = (id) => setConn(c=>({ ...c, [id]: !c[id] }));
  const enter = () => { app.setAutomation(level); app.nav("inbox");
    app.toast({ icon:"agent", title:"Welcome to Nerva", body:count+" sources connected · I'll start triaging now" }); };

  return (
    <div style={{height:"100%",display:"flex",overflow:"hidden",position:"relative"}}>
      {/* theme toggle */}
      <div style={{position:"absolute",top:18,right:20,zIndex:5}}>
        <IconBtn icon={app.theme==="dark"?I.sun:I.moon} onClick={app.toggleTheme}/>
      </div>

      {/* ── brand panel ── */}
      <div style={{flex:"1 1 42%",minWidth:0,maxWidth:520,background:"var(--bg-sink)",borderRight:"1px solid var(--border-soft)",
        padding:"54px 48px",display:"flex",flexDirection:"column",justifyContent:"space-between",position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",inset:0,background:"radial-gradient(120% 80% at 0% 0%, var(--accent-dim), transparent 55%)",pointerEvents:"none"}}></div>
        <div style={{position:"relative"}}>
          <Logo size={32}/>
        </div>
        <div style={{position:"relative",maxWidth:400}} className="anim-up">
          <div className="t-eyebrow" style={{color:"var(--accent)",marginBottom:16}}>Agent-native inbox</div>
          <h1 style={{fontSize:34,fontWeight:600,letterSpacing:"-0.03em",lineHeight:1.12,marginBottom:18}}>
            Stop reading messages.<br/>Start making decisions.</h1>
          <p style={{fontSize:15,color:"var(--text-2)",lineHeight:1.6,marginBottom:28}}>
            Traditional messaging makes you chase a stream. Nerva's Agent reads the context first, handles the noise,
            and brings you only what needs a human call.</p>
          <div className="col gap-3">
            {[["Reads & summarizes every channel","Email, chat, social — one inbox"],
              ["Drafts, triages, and acts within your limits","You set how far it can go"],
              ["Everything is logged, explained & reversible","You stay in control"]].map(([t,s])=>(
              <div key={t} className="row gap-3">
                <span style={{width:26,height:26,borderRadius:"50%",background:"var(--accent-dim)",color:"var(--accent)",display:"grid",placeItems:"center",flex:"none"}}><I.check size={15}/></span>
                <div><div style={{fontSize:13.5,fontWeight:550}}>{t}</div><div className="t-meta" style={{fontSize:12}}>{s}</div></div>
              </div>
            ))}
          </div>
        </div>
        <div style={{position:"relative"}} className="row gap-2">
          <Avatar person={DATA.people.maya} size={26}/>
          <span className="t-meta" style={{fontSize:12}}>Setting up for <b style={{color:"var(--text-2)"}}>Maya Chen</b> · Ravel</span>
        </div>
      </div>

      {/* ── setup panel ── */}
      <div className="scroll grow" style={{padding:"48px 0"}}>
        <div style={{maxWidth:600,margin:"0 auto",padding:"0 48px"}}>
          {/* step 1 */}
          <div className="row gap-2" style={{marginBottom:6}}>
            <span className="mono" style={{fontSize:11,color:"var(--accent)",fontWeight:600}}>STEP 1</span>
            <span className="grow" style={{height:1,background:"var(--border-soft)"}}></span>
            <span className="mono" style={{fontSize:11,color:"var(--text-3)"}}>{count} connected</span>
          </div>
          <h2 style={{fontSize:20,fontWeight:600,letterSpacing:"-0.02em",marginBottom:5}}>Connect your sources</h2>
          <p className="t-dim" style={{fontSize:13,marginBottom:18}}>The more your Agent can see, the better it triages. Connect everything — it's read-access until you say otherwise.</p>

          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:36}}>
            {order.map((id,i)=>{
              const s = DATA.sources[id]; const on = conn[id];
              const placeholder = id==="wechat";
              return (
                <button key={id} onClick={()=>!placeholder&&toggle(id)} className="focusable anim-up"
                  style={{animationDelay:(i*0.03)+"s",textAlign:"left",padding:"12px 13px",borderRadius:"var(--r-md)",
                    border:"1px solid "+(on?"var(--accent-line)":"var(--border)"),background:on?"var(--accent-dim)":"var(--card)",
                    cursor:placeholder?"not-allowed":"pointer",opacity:placeholder?0.6:1,transition:"all var(--t-fast)"}}>
                  <div className="row gap-2">
                    <SourceBadge id={id} lg/>
                    <div className="grow" style={{minWidth:0}}>
                      <div className="row gap-1"><span style={{fontSize:13,fontWeight:550}}>{s.label}</span>
                        {placeholder && <span className="badge badge-neutral" style={{height:16,fontSize:9.5}}>soon</span>}</div>
                      <div className="wrap-ell t-meta" style={{fontSize:11}}>{on?s.account:placeholder?"Coming soon":"Not connected"}</div>
                    </div>
                    <span style={{flex:"none",fontSize:12,fontWeight:550,color:on?"var(--accent)":"var(--text-3)"}} className="row gap-1">
                      {on ? <><I.check size={14}/></> : <I.plus size={15}/>}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* step 2 */}
          <div className="row gap-2" style={{marginBottom:6}}>
            <span className="mono" style={{fontSize:11,color:"var(--accent)",fontWeight:600}}>STEP 2</span>
            <span className="grow" style={{height:1,background:"var(--border-soft)"}}></span>
          </div>
          <h2 style={{fontSize:20,fontWeight:600,letterSpacing:"-0.02em",marginBottom:5}}>Set your Agent's autonomy</h2>
          <p className="t-dim" style={{fontSize:13,marginBottom:18}}>How far should the Agent go before checking with you? You can change this anytime, per-contact too.</p>

          <div className="col gap-2" style={{marginBottom:34}}>
            {DATA.automationLevels.map(l=>{
              const on = level===l.id;
              return (
                <button key={l.id} onClick={()=>setLevel(l.id)} className="focusable"
                  style={{textAlign:"left",padding:"13px 15px",borderRadius:"var(--r-md)",display:"flex",gap:12,alignItems:"center",
                    border:"1px solid "+(on?"var(--accent)":"var(--border)"),background:on?"var(--accent-dim)":"var(--card)",transition:"all var(--t-fast)"}}>
                  <span style={{width:17,height:17,borderRadius:"50%",border:"1.5px solid "+(on?"var(--accent)":"var(--border-strong)"),background:on?"var(--accent)":"transparent",display:"grid",placeItems:"center",flex:"none"}}>
                    {on&&<span style={{width:7,height:7,borderRadius:"50%",background:"var(--on-accent)"}}></span>}</span>
                  <div className="grow"><div style={{fontSize:13.5,fontWeight:600,color:on?"var(--accent)":"var(--text)"}}>{l.label}</div>
                    <div style={{fontSize:12,color:"var(--text-2)"}}>{l.desc}</div></div>
                  {l.id==="auto" && <Badge tone="neutral" icon={I.sparkle}>Recommended</Badge>}
                </button>
              );
            })}
          </div>

          <div className="row gap-3" style={{paddingBottom:20}}>
            <Btn variant="primary" size="lg" iconR={I.arrowR} onClick={enter} disabled={count===0} style={{opacity:count?1:0.5}}>
              Enter Nerva Inbox</Btn>
            <span className="t-meta" style={{fontSize:12}}>Your Agent will triage {count} connected source{count!==1?"s":""}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

window.PageOnboarding = PageOnboarding;
