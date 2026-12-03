/* ===========================================================================
   Nerva Inbox — Priority Inbox page + MessageCard  → window
   =========================================================================== */

function ActionPill({ group }) {
  const map = {
    decide:  { t:"Needs your decision", c:"var(--accent)",  Ico:I.bolt },
    confirm: { t:"Ready — confirm to send", c:"var(--info)", Ico:I.checks },
    handled: { t:"Agent handled", c:"var(--text-3)", Ico:I.check },
    updates: { t:"For your awareness", c:"var(--text-3)", Ico:I.info },
    later:   { t:"Saved for later", c:"var(--text-3)", Ico:I.clock },
    noise:   { t:"Archived", c:"var(--text-3)", Ico:I.archive },
  };
  const m = map[group]; if(!m) return null;
  return <span className="row gap-1" style={{fontSize:11.5,fontWeight:550,color:m.c,fontFamily:"var(--font-mono)",letterSpacing:".01em"}}><m.Ico size={13}/>{m.t}</span>;
}

function MessageCard({ m, app, idx }) {
  const state = app.data.msgState[m.id] || {};
  const onOpen = () => app.nav("detail", { id:m.id });
  const sender = m.from;
  const isAction = m.group==="decide" || m.group==="confirm";

  const quickConfirm = (e) => {
    e.stopPropagation();
    app.confirmSend(m);
  };
  const quickDecide = (e) => { e.stopPropagation(); onOpen(); };

  return (
    <div onClick={onOpen} className="msg-card focusable pointer" tabIndex={0}
      style={{animationDelay:(idx*0.045)+"s",
        background: state.read?"var(--card)":"var(--card)",
        border:"1px solid "+(isAction?"var(--border)":"var(--border-soft)"),
        borderLeft:"2px solid "+(m.group==="decide"?"var(--accent)":m.group==="confirm"?"var(--info)":"transparent"),
        borderRadius:"var(--r-lg)",padding:"13px 15px",transition:"border-color var(--t-fast),background var(--t-fast),transform var(--t-fast),box-shadow var(--t-fast)"}}>

      {/* head */}
      <div className="row gap-3" style={{marginBottom:9}}>
        <div style={{position:"relative",flex:"none"}}>
          <Avatar person={sender} size={32}/>
          <span style={{position:"absolute",right:-3,bottom:-3,borderRadius:6,background:"var(--card)",padding:1,lineHeight:0}}>
            <SourceBadge id={m.source}/>
          </span>
        </div>
        <div className="grow" style={{minWidth:0}}>
          <div className="row gap-2" style={{minWidth:0}}>
            <span className="wrap-ell" style={{fontSize:13.5,fontWeight:550}}>{sender?sender.name:DATA.sources[m.source].label}</span>
            {m.channel && <span className="mono wrap-ell" style={{fontSize:11,color:"var(--text-3)"}}>{m.channel}</span>}
            {!state.read && m.unread && <span className="dot" style={{background:"var(--accent)"}}></span>}
          </div>
          <div className="wrap-ell" style={{fontSize:11.5,color:"var(--text-3)"}}>{sender?sender.role:"Automated"}</div>
        </div>
        <div className="col" style={{alignItems:"flex-end",gap:5,flex:"none"}}>
          <span className="mono" style={{fontSize:11,color:"var(--text-3)"}}>{m.handledAt?("✓ "+m.handledAt):m.when}</span>
          <RiskBadge level={m.risk}/>
        </div>
      </div>

      {/* subject */}
      <div style={{fontSize:14.5,fontWeight:600,letterSpacing:"-0.01em",marginBottom:7}}>{m.subject}</div>

      {/* agent summary */}
      <div className="row gap-2" style={{alignItems:"flex-start",marginBottom:isAction?11:6}}>
        <AgentMark size={18}/>
        <div className="grow clamp2" style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.5}}>{m.summary}</div>
      </div>

      {/* suggested action / footer */}
      {isAction ? (
        <div style={{borderTop:"1px solid var(--border-soft)",paddingTop:11,display:"flex",alignItems:"center",gap:10}}>
          <div className="grow" style={{minWidth:0}}>
            <ActionPill group={m.group}/>
            <div className="clamp1" style={{fontSize:12,color:"var(--text-2)",marginTop:3}}>{m.action}</div>
          </div>
          {m.group==="confirm" ? (
            state.sent ? <Badge tone="accent" icon={I.check}>Sent</Badge> : (
              <div className="row gap-2" style={{flex:"none"}}>
                <Btn variant="ghost" size="sm" onClick={(e)=>{e.stopPropagation();onOpen();}}>Edit</Btn>
                <Btn variant="primary" size="sm" icon={I.send} onClick={quickConfirm}>Confirm</Btn>
              </div>
            )
          ) : (
            <Btn variant="soft" size="sm" iconR={I.arrowR} onClick={quickDecide} style={{flex:"none"}}>Decide</Btn>
          )}
        </div>
      ) : (
        <div className="row gap-2" style={{marginTop:2}}>
          <ActionPill group={m.group}/>
          <span className="grow"></span>
          {m.tags && m.tags.slice(0,2).map(t=><span key={t} className="badge badge-neutral">{t}</span>)}
        </div>
      )}
    </div>
  );
}

function TriageBanner({ app }) {
  const [done,setDone] = React.useState(false);
  React.useEffect(()=>{ const t=setTimeout(()=>setDone(true),1700); return ()=>clearTimeout(t); },[]);
  const total = app.data.messages.length;
  const handled = app.data.messages.filter(m=>m.group==="handled"||m.group==="noise").length;
  return (
    <div className="card anim-up" style={{padding:"14px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:14,
      background:"linear-gradient(100deg, var(--accent-dim), transparent 70%)",borderColor:"var(--accent-line)"}}>
      <AgentMark size={36} glow/>
      <div className="grow">
        {!done ? <Thinking label="Triaging your overnight inbox"/> : (
          <div className="anim-in">
            <div style={{fontSize:13.5,fontWeight:550}}>I triaged {total} threads since 6 AM.</div>
            <div style={{fontSize:12.5,color:"var(--text-2)",marginTop:2}}>
              Handled {handled} on my own · drafted {app.data.messages.filter(m=>m.group==="confirm").length} replies for your OK ·
              <span style={{color:"var(--accent)",fontWeight:550}}> {app.counts.decide} need your decision</span>.
            </div>
          </div>
        )}
      </div>
      <div className="row gap-2" style={{flex:"none"}}>
        <div className="mono" style={{fontSize:11,color:"var(--text-3)",textAlign:"right"}}>
          <div style={{color:"var(--text-2)",fontWeight:600,fontSize:16}}>{Math.round(handled/total*100)}%</div>
          auto-handled
        </div>
      </div>
    </div>
  );
}

function PageInbox({ app }) {
  const filter = app.inboxFilter;
  const visibleGroups = filter ? DATA.groups.filter(g=>g.id===filter) : DATA.groups;
  const msgs = (gid) => app.data.messages.filter(m=>m.group===gid && !app.data.removed[m.id]);

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Priority Inbox" sub="Tuesday, June 7 · Agent handling your noise, surfacing your decisions">
        <div className="seg" style={{flex:"none"}}>
          <button className={!filter?"on":""} onClick={()=>app.setInboxFilter(null)}>All</button>
          <button className={filter==="decide"?"on":""} onClick={()=>app.setInboxFilter("decide")}>Decisions</button>
          <button className={filter==="confirm"?"on":""} onClick={()=>app.setInboxFilter("confirm")}>To confirm</button>
        </div>
        <IconBtn icon={I.search} onClick={()=>app.setPalette(true)}/>
        <Btn variant="primary" icon={I.pen} onClick={()=>app.toast({title:"Compose",body:"New message composer would open here"})}>Compose</Btn>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:760,margin:"0 auto"}}>
          {!filter && <TriageBanner app={app}/>}

          {visibleGroups.map(g => {
            const list = msgs(g.id);
            if (list.length===0) return null;
            return (
              <section key={g.id} style={{marginBottom:26}}>
                <div className="row gap-2" style={{marginBottom:10,position:"sticky",top:-1,paddingBottom:2}}>
                  <span className="dot" style={{background: g.accent==="accent"?"var(--accent)":g.accent==="info"?"var(--info)":"var(--text-4)"}}></span>
                  <span style={{fontSize:12.5,fontWeight:600,letterSpacing:"-0.01em"}}>{g.label}</span>
                  <span className="mono" style={{fontSize:11,color:"var(--text-4)"}}>{list.length}</span>
                  <span className="grow" style={{height:1,background:"var(--border-soft)",marginLeft:4}}></span>
                  <span className="t-meta" style={{fontSize:11}}>{g.hint}</span>
                </div>
                <div className="col gap-3 stagger">
                  {list.map((m,i)=><MessageCard key={m.id} m={m} app={app} idx={i}/>)}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { MessageCard, PageInbox });
