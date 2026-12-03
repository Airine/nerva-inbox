/* ===========================================================================
   Nerva Inbox — Agent Draft Reply  → window
   =========================================================================== */

function PageDraft({ app }) {
  const m = DATA.messages.find(x => x.id === app.route.params.id) || DATA.messages.find(x=>x.id==="m3");
  const variants = DATA.draftVariants;
  const order = ["short","polite","direct","detailed","decline"];
  const [variant, setVariant] = React.useState("polite");
  const [text, setText] = React.useState(variants.polite.text);
  const [regen, setRegen] = React.useState(false);
  const [sent, setSent] = React.useState(!!(app.data.msgState[m.id]&&app.data.msgState[m.id].sent));
  const [rewrite, setRewrite] = React.useState("");
  const taRef = React.useRef();

  const pick = (v) => {
    if (v===variant) return;
    setVariant(v); setRegen(true);
    setTimeout(() => { setText(variants[v].text); setRegen(false); }, 850);
  };
  const askRewrite = () => {
    if (!rewrite.trim()) return;
    setRegen(true);
    const r = rewrite; setRewrite("");
    setTimeout(() => {
      setText(t => t + (t.endsWith("\n")?"":"\n") + "\n— revised per: “"+r+"”");
      setRegen(false);
    }, 1100);
  };
  const send = () => { setSent(true); app.confirmSend(m); };

  const recipient = m.from ? m.from.name : "the recipient";

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Agent draft reply" sub={"To "+recipient+" · re: "+m.subject}>
        <IconBtn icon={I.arrowL} onClick={()=>app.nav("detail",{id:m.id})} title="Back"/>
        <Badge tone="accent" icon={I.sparkle}>Generated draft</Badge>
      </Topbar>

      <div className="grow" style={{display:"flex",minHeight:0,overflowX:"auto"}}>
        {/* editor */}
        <div className="scroll grow" style={{minWidth:380,padding:"20px 24px 40px"}}>
          <div style={{maxWidth:680,margin:"0 auto"}}>
            {/* tone tabs */}
            <div className="row gap-2" style={{marginBottom:14,flexWrap:"wrap"}}>
              <span className="t-eyebrow" style={{marginRight:4}}>Tone</span>
              {order.map(v=>(
                <button key={v} onClick={()=>pick(v)} className="focusable"
                  style={{height:28,padding:"0 12px",borderRadius:"var(--r-full)",fontSize:12.5,fontWeight:500,
                    border:"1px solid "+(variant===v?"var(--accent-line)":"var(--border)"),
                    background: variant===v?"var(--accent-dim)":"var(--panel-2)",
                    color: variant===v?"var(--accent)":"var(--text-2)",transition:"all var(--t-fast)"}}>
                  {variants[v].label}
                </button>
              ))}
            </div>

            {/* draft card */}
            <div className="card" style={{overflow:"hidden"}}>
              <div className="row gap-2" style={{padding:"11px 14px",borderBottom:"1px solid var(--border-soft)"}}>
                <Avatar person={DATA.people.maya} size={22}/>
                <span style={{fontSize:12.5,fontWeight:550}}>From you · maya@ravel.ai</span>
                <span className="grow"></span>
                {regen ? <Thinking label={"Rewriting in "+variants[variant].label.toLowerCase()+" tone"}/>
                       : <span className="row gap-1" style={{fontSize:11.5,color:"var(--accent)"}}><I.sparkle size={13}/>Draft ready</span>}
              </div>

              {regen ? (
                <div style={{padding:"18px 16px"}} className="col gap-3">
                  <div className="skeleton" style={{height:13,width:"92%"}}></div>
                  <div className="skeleton" style={{height:13,width:"98%"}}></div>
                  <div className="skeleton" style={{height:13,width:"74%"}}></div>
                  <div className="skeleton" style={{height:13,width:"40%"}}></div>
                </div>
              ) : (
                <textarea ref={taRef} value={text} onChange={e=>setText(e.target.value)} disabled={sent}
                  style={{width:"100%",minHeight:230,resize:"vertical",border:"none",outline:"none",background:"none",
                    padding:"16px",fontSize:14,lineHeight:1.65,color:"var(--text)",fontFamily:"var(--font-sans)"}}/>
              )}

              <div className="row gap-2" style={{padding:"11px 14px",borderTop:"1px solid var(--border-soft)",background:"var(--panel)"}}>
                {sent ? (
                  <span className="row gap-2" style={{color:"var(--accent)",fontSize:13,fontWeight:550}}><I.check size={16}/>Sent · logged to Activity</span>
                ) : (
                  <>
                    <Btn variant="primary" icon={I.send} onClick={send}>Confirm & send</Btn>
                    <Btn variant="default" icon={I.refresh} onClick={()=>pick(variant==="polite"?"direct":"polite")}>Regenerate</Btn>
                    <span className="grow"></span>
                    <span className="t-meta" style={{fontSize:11}}>{text.length} chars · ~{Math.max(1,Math.round(text.split(/\s+/).length/200))} min read</span>
                  </>
                )}
              </div>
            </div>

            {/* rewrite instruction */}
            {!sent && (
              <div className="row gap-2 card" style={{marginTop:12,padding:"7px 8px 7px 14px"}}>
                <I.sparkle size={16} style={{color:"var(--accent)",flex:"none"}}/>
                <input value={rewrite} onChange={e=>setRewrite(e.target.value)} onKeyDown={e=>e.key==="Enter"&&askRewrite()}
                  placeholder="Tell the Agent how to revise — e.g. “warmer, mention the team offsite”"
                  style={{flex:1,background:"none",border:"none",outline:"none",fontSize:13}}/>
                <Btn variant="soft" size="sm" iconR={I.arrowR} onClick={askRewrite}>Rewrite</Btn>
              </div>
            )}
          </div>
        </div>

        {/* reasoning rail */}
        <div className="scroll" style={{flex:"none",width:300,borderLeft:"1px solid var(--border-soft)",padding:"20px 18px 40px",background:"var(--bg-sink)"}}>
          <div className="row gap-2" style={{marginBottom:14}}>
            <AgentMark size={24} glow/>
            <span style={{fontSize:13,fontWeight:600}}>Why I wrote this</span>
          </div>

          <Section label="Context I used">
            {[["Their message",m.from?m.from.name+"'s latest reply":"incoming thread"],
              ["Thread history","2 prior exchanges this week"],
              ["Open offer","Staff ML, comp band approved"]].map(([k,v])=>(
              <div key={k} className="row gap-2" style={{padding:"7px 0",borderBottom:"1px solid var(--border-soft)"}}>
                <I.check size={14} style={{color:"var(--accent)",flex:"none",marginTop:2}}/>
                <div><div style={{fontSize:12.5,fontWeight:500}}>{k}</div><div className="t-meta" style={{fontSize:11}}>{v}</div></div>
              </div>
            ))}
          </Section>

          <Section label="Contact relationship">
            <div className="row gap-2 card" style={{padding:"10px 12px"}}>
              <Avatar person={m.from} size={30}/>
              <div className="grow"><div style={{fontSize:12.5,fontWeight:550}}>{m.from?m.from.name:"—"}</div>
                <div className="t-meta" style={{fontSize:11}}>{m.from?m.from.role:""}</div></div>
            </div>
          </Section>

          <Section label="Preferences applied">
            {["Warm but concise tone","Sign personal notes “Maya”","Within approved hiring band"].map(p=>(
              <div key={p} className="row gap-2" style={{padding:"6px 0",fontSize:12.5,color:"var(--text-2)"}}>
                <I.brain size={14} style={{color:"var(--text-3)",flex:"none"}}/>{p}
              </div>
            ))}
            <button className="row gap-1" style={{fontSize:11.5,color:"var(--accent)",marginTop:6}} onClick={()=>app.nav("memory")}>
              Manage in Agent Memory <I.arrowR size={12}/>
            </button>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ label, children }) {
  return <div style={{marginBottom:18}}>
    <div className="t-eyebrow" style={{marginBottom:8}}>{label}</div>
    {children}
  </div>;
}

window.PageDraft = PageDraft;
window.DraftSection = Section;
