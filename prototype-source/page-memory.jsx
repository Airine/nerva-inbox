/* ===========================================================================
   Nerva Inbox — Agent Memory / Preferences  → window
   =========================================================================== */

function MemCard({ icon:Ico, title, sub, children, action }) {
  return (
    <div className="card" style={{padding:"16px 17px"}}>
      <div className="row gap-2" style={{marginBottom:13}}>
        <Ico size={17} style={{color:"var(--text-3)",flex:"none"}}/>
        <div className="grow"><div style={{fontSize:13.5,fontWeight:600}}>{title}</div>
          {sub && <div className="t-meta" style={{fontSize:11}}>{sub}</div>}</div>
        {action}
      </div>
      {children}
    </div>
  );
}

function SrcTag({ source }) {
  const learned = source==="learned";
  return <span className="badge" style={{height:18,fontSize:10,background: learned?"var(--info-dim)":"var(--panel-2)",
    color: learned?"var(--info)":"var(--text-3)",boxShadow:"inset 0 0 0 1px var(--border-soft)"}}>
    {learned?"learned":"you set"}</span>;
}

function MemRow({ children, onDelete }) {
  return (
    <div className="mem-row row gap-2" style={{padding:"9px 0",borderBottom:"1px solid var(--border-soft)"}}>
      <div className="grow" style={{minWidth:0}}>{children}</div>
      {onDelete && <button className="icon-btn sm mem-del" onClick={onDelete} title="Forget this"><I.trash size={14}/></button>}
    </div>
  );
}

function PageMemory({ app }) {
  const M = DATA.memory;
  const [style, setStyle] = React.useState(M.style);
  const [bounds, setBounds] = React.useState(M.boundaries);
  const [sensitive, setSensitive] = React.useState(M.sensitive);
  const [decisions, setDecisions] = React.useState(M.decisions);
  const [tools, setTools] = React.useState(M.tools);

  const toggleTool = (id) => { setTools(ts=>ts.map(t=>t.id===id?{...t,on:!t.on}:t));
    const t=tools.find(x=>x.id===id); app.toast({title:(t.on?"Disabled":"Enabled")+" · "+t.label}); };
  const forget = (setter, list, id) => { setter(list.filter(x=>x.id!==id)); app.toast({title:"Forgotten",body:"The Agent will no longer use this"}); };

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Agent Memory" sub="What your Agent remembers — and the limits you've set">
        <Badge tone="neutral" icon={I.lock}>Private to you</Badge>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:980,margin:"0 auto"}}>
          {/* control banner */}
          <div className="card anim-up" style={{padding:"13px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:13,borderColor:"var(--border)"}}>
            <span style={{width:32,height:32,borderRadius:"var(--r-sm)",background:"var(--panel-2)",display:"grid",placeItems:"center",flex:"none"}}><I.shield size={18} style={{color:"var(--text-2)"}}/></span>
            <div className="grow" style={{fontSize:13}}>
              <span style={{fontWeight:600}}>You're in control.</span>
              <span style={{color:"var(--text-2)"}}> Everything below is editable. Delete a memory and the Agent forgets it immediately; disable a tool and it can't be used.</span>
            </div>
          </div>

          {/* automation level */}
          <div style={{marginBottom:20}}>
            <div className="t-eyebrow" style={{marginBottom:10}}>Automation level — how far the Agent can act</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:10}}>
              {DATA.automationLevels.map(l=>{
                const on = app.automation===l.id;
                return (
                  <button key={l.id} onClick={()=>{app.setAutomation(l.id);app.toast({icon:"agent",title:"Automation set to “"+l.label+"”"});}}
                    className="focusable" style={{textAlign:"left",padding:"13px 14px",borderRadius:"var(--r-md)",
                      border:"1px solid "+(on?"var(--accent)":"var(--border)"),background:on?"var(--accent-dim)":"var(--card)",transition:"all var(--t-fast)"}}>
                    <div className="row gap-2" style={{marginBottom:5}}>
                      <span style={{width:15,height:15,borderRadius:"50%",border:"1.5px solid "+(on?"var(--accent)":"var(--border-strong)"),background:on?"var(--accent)":"transparent",display:"grid",placeItems:"center",flex:"none"}}>
                        {on&&<span style={{width:6,height:6,borderRadius:"50%",background:"var(--on-accent)"}}></span>}</span>
                      <span style={{fontSize:13,fontWeight:600,color:on?"var(--accent)":"var(--text)"}}>{l.label}</span>
                    </div>
                    <div style={{fontSize:11.5,color:"var(--text-2)",lineHeight:1.45,paddingLeft:23}}>{l.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* sections grid */}
          <div style={{columnGap:16,columns:"2 380px"}} className="mem-grid">
            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.message} title="Communication style" sub="How I write on your behalf">
                {style.map(s=>(
                  <MemRow key={s.id} onDelete={()=>forget(setStyle,style,s.id)}>
                    <div className="row gap-2"><span className="grow" style={{fontSize:12.5,color:"var(--text-2)"}}>{s.text}</span><SrcTag source={s.source}/></div>
                  </MemRow>
                ))}
                <button className="row gap-1" style={{fontSize:12,color:"var(--accent)",marginTop:10}} onClick={()=>app.toast({title:"Add a style rule"})}><I.plus size={13}/>Add a rule</button>
              </MemCard>
            </div>

            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.users} title="Important contacts" sub="Always prioritized, never auto-replied">
                {M.contacts.map(c=>(
                  <MemRow key={c.id}>
                    <div className="row gap-2">
                      <Avatar person={c.person} size={26}/>
                      <div className="grow" style={{minWidth:0}}><div style={{fontSize:12.5,fontWeight:550}}>{c.person.name}</div>
                        <div className="t-meta wrap-ell" style={{fontSize:11}}>{c.note}</div></div>
                      <span className="badge badge-accent">{c.tier}</span>
                    </div>
                  </MemRow>
                ))}
              </MemCard>
            </div>

            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.shield} title="Auto-reply boundaries" sub="Hard limits on what I send">
                {bounds.map(b=>(
                  <MemRow key={b.id} onDelete={()=>forget(setBounds,bounds,b.id)}>
                    <div className="row gap-2">
                      {b.kind==="hard" ? <I.lock size={14} style={{color:"var(--risk-high)",flex:"none"}}/> : <I.check size={14} style={{color:"var(--accent)",flex:"none"}}/>}
                      <span className="grow" style={{fontSize:12.5,color:"var(--text-2)"}}>{b.text}</span>
                    </div>
                  </MemRow>
                ))}
              </MemCard>
            </div>

            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.lock} title="Sensitive topics" sub="Always ask — never act alone">
                <div className="row" style={{flexWrap:"wrap",gap:7,marginTop:2}}>
                  {sensitive.map((s,i)=>(
                    <span key={i} className="chip-x row gap-1" style={{height:26,padding:"0 6px 0 11px",borderRadius:"var(--r-full)",
                      background:"var(--panel-2)",border:"1px solid var(--border)",fontSize:12}}>
                      {s}<button className="icon-btn sm" style={{width:18,height:18}} onClick={()=>setSensitive(sensitive.filter((_,j)=>j!==i))}><I.plus size={12} style={{transform:"rotate(45deg)"}}/></button>
                    </span>
                  ))}
                  <button className="row gap-1" style={{height:26,padding:"0 11px",borderRadius:"var(--r-full)",border:"1px dashed var(--border-strong)",fontSize:12,color:"var(--text-3)"}} onClick={()=>app.toast({title:"Add sensitive topic"})}><I.plus size={12}/>Add</button>
                </div>
              </MemCard>
            </div>

            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.clock} title="Work hours" sub="When I act & when I stay quiet"
                action={<button className="btn btn-ghost btn-sm" onClick={()=>app.toast({title:"Edit work hours"})}><I.pen size={13}/>Edit</button>}>
                <div className="row gap-2" style={{padding:"10px 12px",borderRadius:"var(--r-sm)",background:"var(--panel-2)",fontSize:13}}>
                  <I.calendar size={16} style={{color:"var(--accent)"}}/>{M.workHours}
                </div>
              </MemCard>
            </div>

            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.brain} title="Decision preferences" sub="Defaults I apply to judgement calls">
                {decisions.map(d=>(
                  <MemRow key={d.id} onDelete={()=>forget(setDecisions,decisions,d.id)}>
                    <div className="row gap-2"><span className="grow" style={{fontSize:12.5,color:"var(--text-2)"}}>{d.text}</span><SrcTag source={d.source}/></div>
                  </MemRow>
                ))}
              </MemCard>
            </div>

            <div style={{breakInside:"avoid",marginBottom:16}}>
              <MemCard icon={I.zap} title="Allowed tools" sub="What the Agent may use to act">
                {tools.map(t=>(
                  <div key={t.id} className="row gap-2" style={{padding:"9px 0",borderBottom:"1px solid var(--border-soft)"}}>
                    <div className="grow"><div style={{fontSize:12.5,fontWeight:500,color:t.on?"var(--text)":"var(--text-3)"}}>{t.label}</div>
                      <div className="t-meta" style={{fontSize:11}}>{t.scope}</div></div>
                    <Switch on={t.on} onClick={()=>toggleTool(t.id)}/>
                  </div>
                ))}
              </MemCard>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

window.PageMemory = PageMemory;
