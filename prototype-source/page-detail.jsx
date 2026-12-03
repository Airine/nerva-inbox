/* ===========================================================================
   Nerva Inbox — Message Detail / Conversation  → window
   3 zones: original conversation · Agent context · suggested actions
   =========================================================================== */

// extracted "facts" the Agent surfaces per thread
const FACTS = {
  m1: [["Valuation","$24M post-money"],["Round size","$4.5M"],["Option pool","10% (was 12%)"],["Board","1 investor seat"],["Decision due","Fri, Jun 12"]],
  m2: [["p95 latency","3.2s (norm ~700ms)"],["Options","Ship fix · or roll back"],["Blast radius","Northwind demo 10am"],["On call","Devin"]],
  m3: [["Role","Staff ML"],["Asks","Equity refresh · start date"],["Requested start","Jan 20 (was Jan 6)"],["Status","Verbal yes"]],
  m4: [["Prospect","Cortex Health"],["Fit","Active eval-tooling buyer"],["Need from you","Yes + blurb"]],
  m8: [["Outlet","The Brief"],["Deadline","Thu EOD"],["Sensitivity","Company positioning"]],
};

function ActionRow({ icon:Ico, label, sub, onClick, tone }) {
  return (
    <button onClick={onClick} className="focusable act-row" style={{width:"100%",display:"flex",alignItems:"center",gap:11,
      padding:"10px 12px",borderRadius:"var(--r-sm)",textAlign:"left",transition:"background var(--t-fast)"}}>
      <span style={{color: tone||"var(--text-3)",display:"flex",flex:"none"}}><Ico size={17}/></span>
      <div className="grow" style={{minWidth:0}}>
        <div style={{fontSize:13,fontWeight:500,color:"var(--text)"}}>{label}</div>
        {sub && <div style={{fontSize:11.5,color:"var(--text-3)"}}>{sub}</div>}
      </div>
    </button>
  );
}

function ColHead({ icon:Ico, children, right }) {
  return (
    <div className="row gap-2" style={{padding:"0 2px 12px"}}>
      <Ico size={15} style={{color:"var(--text-3)"}}/>
      <span className="t-eyebrow">{children}</span>
      <span className="grow"></span>
      {right}
    </div>
  );
}

function PageDetail({ app }) {
  const m = DATA.messages.find(x => x.id === app.route.params.id) || DATA.messages[0];
  React.useEffect(() => { app.markRead(m.id); }, [m.id]);
  const state = app.data.msgState[m.id] || {};
  const [summary, sumDone] = useTypewriter(m.summary, 30);
  const facts = FACTS[m.id];
  const linkedTask = DATA.tasks.find(t => t.from === m.id);
  const sent = state.sent;

  const doConfirm = () => { app.confirmSend(m); };
  const doDraft = () => app.nav("draft", { id:m.id });
  const doTask = () => { app.toast({ icon:"agent", title:"Converted to task", body:linkedTask?`Linked to ${linkedTask.id}`:"Added to your task list" }); app.nav("tasks"); };
  const doContinue = () => app.toast({ icon:"agent", title:"Agent will keep handling this", body:"You'll be pinged only if a decision is needed" });

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title={m.subject} sub={(m.from?m.from.name:DATA.sources[m.source].label)+" · "+DATA.sources[m.source].label}>
        <IconBtn icon={I.arrowL} onClick={()=>app.nav("inbox")} title="Back to inbox"/>
        <RiskBadge level={m.risk}/>
        <IconBtn icon={m.star?I.starFill:I.star} title="Star" onClick={()=>app.toast({title:"Starred"})}/>
      </Topbar>

      <div className="grow" style={{display:"flex",minHeight:0,overflowX:"auto"}}>
        {/* ── conversation ── */}
        <div className="scroll" style={{flex:"1 1 320px",minWidth:300,maxWidth:440,borderRight:"1px solid var(--border-soft)",padding:"18px 18px 40px"}}>
          <ColHead icon={I.message} right={<SourceBadge id={m.source}/>}>Original conversation</ColHead>
          <div className="col gap-4">
            {(m.thread||[{who:m.from,when:m.when,text:m.preview||m.summary}]).map((t,i)=>{
              const me = t.who && t.who.id==="maya";
              return (
                <div key={i} className="anim-up" style={{animationDelay:(i*0.06)+"s"}}>
                  <div className="row gap-2" style={{marginBottom:6}}>
                    <Avatar person={t.who} size={24}/>
                    <span style={{fontSize:12.5,fontWeight:550}}>{t.who?(me?"You":t.who.name):"System"}</span>
                    {t.agent && <Badge tone="accent" icon={I.sparkle}>Agent sent</Badge>}
                    <span className="grow"></span>
                    <span className="mono" style={{fontSize:10.5,color:"var(--text-4)"}}>{t.when}</span>
                  </div>
                  <div style={{fontSize:13,lineHeight:1.55,color:"var(--text-2)",padding:"10px 13px",borderRadius:"var(--r-md)",
                    background: me?"var(--accent-dim)":"var(--panel-2)",
                    border:"1px solid "+(me?"var(--accent-line)":"var(--border-soft)"),
                    borderTopLeftRadius: me?"var(--r-md)":4}}>{t.text}</div>
                </div>
              );
            })}
            {m.attachments && (
              <div className="col gap-2">
                {m.attachments.map(a=>(
                  <div key={a} className="row gap-2 card pointer" style={{padding:"9px 11px"}} onClick={()=>app.toast({title:"Opening "+a})}>
                    <I.doc size={16} style={{color:"var(--text-3)"}}/>
                    <span className="grow wrap-ell" style={{fontSize:12.5}}>{a}</span>
                    <I.arrowR size={14} style={{color:"var(--text-4)"}}/>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── agent context ── */}
        <div className="scroll grow" style={{minWidth:340,padding:"18px 22px 40px"}}>
          <ColHead icon={I.sparkle}>Agent context</ColHead>

          <div className="card" style={{padding:16,marginBottom:14,background:"linear-gradient(120deg,var(--accent-dim),transparent 60%)",borderColor:"var(--accent-line)"}}>
            <div className="row gap-2" style={{marginBottom:10}}>
              <AgentMark size={24} glow/>
              <span style={{fontSize:13,fontWeight:600}}>Summary</span>
              {!sumDone && <span className="grow" style={{textAlign:"right"}}><Thinking label="Reading"/></span>}
            </div>
            <div className={"" + (sumDone?"":"caret")} style={{fontSize:14,lineHeight:1.6,color:"var(--text)"}}>{summary}</div>
          </div>

          {facts && (
            <div style={{marginBottom:16}}>
              <div className="t-eyebrow" style={{marginBottom:8}}>Key terms extracted</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                {facts.map(([k,v])=>(
                  <div key={k} className="card" style={{padding:"9px 12px"}}>
                    <div className="t-meta" style={{fontSize:11}}>{k}</div>
                    <div style={{fontSize:13.5,fontWeight:550,marginTop:1}}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{marginBottom:16}}>
            <div className="t-eyebrow" style={{marginBottom:8}}>Why I'm routing it this way</div>
            <AgentNote judgement={m.judgement}/>
          </div>

          {linkedTask && (
            <div>
              <div className="t-eyebrow" style={{marginBottom:8}}>Linked context</div>
              <div className="card pointer" style={{padding:"11px 13px",display:"flex",alignItems:"center",gap:11}} onClick={()=>app.nav("tasks")}>
                <I.task size={18} style={{color:"var(--accent)"}}/>
                <div className="grow"><div style={{fontSize:13,fontWeight:500}}>{linkedTask.id} · {linkedTask.title}</div>
                  <div className="t-meta">Due {linkedTask.due}</div></div>
                <I.arrowR size={15} style={{color:"var(--text-4)"}}/>
              </div>
            </div>
          )}
        </div>

        {/* ── actions ── */}
        <div className="scroll" style={{flex:"none",width:288,borderLeft:"1px solid var(--border-soft)",padding:"18px 16px 40px",background:"var(--bg-sink)"}}>
          <ColHead icon={I.bolt}>Suggested action</ColHead>

          {/* primary suggested action */}
          <div className="card" style={{padding:14,marginBottom:14,borderColor:"var(--accent-line)"}}>
            <div style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.5,marginBottom:11}}>{m.action}</div>
            {m.group==="confirm" ? (
              sent ? (
                <div className="row gap-2" style={{color:"var(--accent)",fontSize:13,fontWeight:550}}><I.check size={16}/>Sent on your behalf</div>
              ) : (
                <div className="col gap-2">
                  <Btn variant="primary" block icon={I.send} onClick={doConfirm}>Confirm & send</Btn>
                  <Btn variant="default" block icon={I.pen} onClick={doDraft}>Review draft first</Btn>
                </div>
              )
            ) : m.group==="decide" ? (
              <div className="col gap-2">
                {m.id==="m1" && <Btn variant="primary" block icon={I.scale} onClick={()=>app.toast({icon:"agent",title:"Side-by-side ready",body:"Inflection vs. Latitude — opening comparison"})}>Compare offers</Btn>}
                {m.id==="m2" && <>
                  <Btn variant="default" block icon={I.undo} onClick={()=>app.toast({icon:"agent",title:"Rolling back to v0.9.1",body:"I'll notify Priya & post a status note"})}>Roll back (safe)</Btn>
                  <Btn variant="danger" block icon={I.bolt} onClick={()=>app.toast({tone:"danger",title:"Shipping cache fix",body:"Higher risk — monitoring p95 closely"})}>Ship the fix</Btn>
                </>}
                <Btn variant="soft" block icon={I.pen} onClick={doDraft}>Ask Agent to draft a reply</Btn>
              </div>
            ) : (
              <Btn variant="soft" block icon={I.pen} onClick={doDraft}>Ask Agent to draft a reply</Btn>
            )}
          </div>

          {/* full menu */}
          <div className="t-eyebrow" style={{margin:"0 0 6px 2px"}}>More actions</div>
          <div className="col">
            <ActionRow icon={I.reply} label="Reply myself" sub="Open the composer" onClick={()=>app.toast({title:"Composer opened"})}/>
            <ActionRow icon={I.sparkle} label="Let Agent continue" sub="Handle autonomously" tone="var(--accent)" onClick={doContinue}/>
            <ActionRow icon={I.task} label="Convert to task" sub={linkedTask?"Linked → "+linkedTask.id:"Track as to-do"} onClick={doTask}/>
            <div className="hr" style={{margin:"6px 0"}}></div>
            <ActionRow icon={I.archive} label="Archive" onClick={()=>app.removeMsg(m,"Archived")}/>
            <ActionRow icon={I.snooze} label="Snooze" sub="Resurface later" onClick={()=>app.removeMsg(m,"Snoozed until tomorrow")}/>
            <ActionRow icon={I.mute} label="Block / mute" tone="var(--risk-high)" onClick={()=>app.toast({tone:"danger",title:"Muted this sender"})}/>
          </div>
        </div>
      </div>
    </div>
  );
}

window.PageDetail = PageDetail;
