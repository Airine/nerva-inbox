/* ===========================================================================
   Nerva Inbox — icons + primitives  →  window
   =========================================================================== */
const I = {}; // icon registry

// stroke icon factory
function S(path, opts) {
  opts = opts || {};
  return function Icon(p) {
    const { size, ...rest } = p || {};
    return (
      <svg viewBox="0 0 24 24" width={size||18} height={size||18} fill={opts.fill?"currentColor":"none"}
           stroke={opts.fill?"none":"currentColor"} strokeWidth={opts.sw||1.6} strokeLinecap="round"
           strokeLinejoin="round" {...rest}>{path}</svg>
    );
  };
}

// ---- UI icons (stroke) ----
I.inbox    = S(<><path d="M3 13h4l1.5 3h7L17 13h4"/><path d="M3 13l2.5-8h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></>);
I.bolt     = S(<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>);
I.message  = S(<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.5A8 8 0 1 1 21 12z"/>);
I.pen      = S(<><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/></>);
I.check    = S(<path d="M4 12.5 9 17.5 20 6.5"/>);
I.checks   = S(<><path d="M2 13l4 4 8-9"/><path d="M11 17l1 1 9-10"/></>);
I.task     = S(<><rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M8 11l2.5 2.5L16 8"/><path d="M8 16h6"/></>);
I.zap      = S(<><circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4"/></>);
I.brain    = S(<><path d="M9 4.5A2.5 2.5 0 0 0 6.5 7 2.5 2.5 0 0 0 5 12a2.5 2.5 0 0 0 1.5 4.5A2.5 2.5 0 0 0 9 19.5 2.5 2.5 0 0 0 12 17V6.5A2.5 2.5 0 0 0 9 4.5z"/><path d="M15 4.5A2.5 2.5 0 0 1 17.5 7 2.5 2.5 0 0 1 19 12a2.5 2.5 0 0 1-1.5 4.5A2.5 2.5 0 0 1 15 19.5 2.5 2.5 0 0 1 12 17"/></>);
I.shield   = S(<><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></>);
I.settings = S(<><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1A1.6 1.6 0 0 0 7 19.4l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 13.6H3a2 2 0 0 1 0-4h.1A1.6 1.6 0 0 0 4.6 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 10 4.6V4a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8z"/></>);
I.search   = S(<><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></>);
I.plus     = S(<path d="M12 5v14M5 12h14"/>);
I.chevR    = S(<path d="m9 6 6 6-6 6"/>);
I.chevD    = S(<path d="m6 9 6 6 6-6"/>);
I.chevL    = S(<path d="m15 6-6 6 6 6"/>);
I.arrowR   = S(<path d="M5 12h14M13 6l6 6-6 6"/>);
I.arrowL   = S(<path d="M19 12H5M11 18l-6-6 6-6"/>);
I.reply    = S(<path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 5 5v1"/>);
I.archive  = S(<><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/></>);
I.clock    = S(<><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></>);
I.snooze   = S(<><circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M9 3.5h4l-4 4h4"/></>);
I.mute     = S(<><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m17 9 4 6M21 9l-4 6"/></>);
I.flag     = S(<path d="M5 21V4h12l-2 4 2 4H5"/>);
I.star     = S(<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 17l-5.3 2.6 1-5.8L3.5 9.7l5.9-.9z"/>);
I.starFill = S(<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 17l-5.3 2.6 1-5.8L3.5 9.7l5.9-.9z"/>, {fill:true});
I.dots     = S(<><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/></>);
I.sun      = S(<><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/></>);
I.moon     = S(<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>);
I.cmd      = S(<path d="M9 6a2.5 2.5 0 1 0-2.5 2.5H17.5A2.5 2.5 0 1 0 15 6v12a2.5 2.5 0 1 0 2.5-2.5H6.5A2.5 2.5 0 1 0 9 18z"/>);
I.link     = S(<><path d="M10 13a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7L11 6"/><path d="M14 11a4 4 0 0 0-5.7 0l-3 3a4 4 0 1 0 5.7 5.7L13 18"/></>);
I.send     = S(<path d="M4 12 20 5l-6 15-3-7z"/>);
I.refresh  = S(<><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 4v4h-4"/></>);
I.user     = S(<><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></>);
I.users    = S(<><circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><path d="M16 5.5a3 3 0 0 1 0 5.5M21 19a6 6 0 0 0-4-5.6"/></>);
I.lock     = S(<><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>);
I.eye      = S(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></>);
I.trash    = S(<><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/></>);
I.calendar = S(<><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 3v3M16 3v3"/></>);
I.doc      = S(<><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9 13h6M9 16h6"/></>);
I.sparkle  = S(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z" fill="currentColor" stroke="none"/>);
I.plane    = S(<path d="M21 16v-2l-8-5V3.5A1.5 1.5 0 0 0 11.5 2 1.5 1.5 0 0 0 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="currentColor" stroke="none"/>);
I.utensils = S(<><path d="M5 3v7a2 2 0 0 0 4 0V3M7 10v11M16 3c-1.5 0-3 1.5-3 5s1.5 4 3 4v9"/></>);
I.scale    = S(<><path d="M12 4v16M7 20h10M5 8l-2.5 6a3 3 0 0 0 5 0L5 8zM19 8l-2.5 6a3 3 0 0 0 5 0L19 8zM5 8h14"/></>);
I.box      = S(<><path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></>);
I.phone    = S(<path d="M5 4h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>);
I.dollar   = S(<><path d="M12 3v18"/><path d="M16 7.5C16 6 14.5 5 12 5S8 6 8 8s2 2.5 4 3 4 1.5 4 3.5-1.5 3-4 3-4-1-4-2.5"/></>);
I.alert    = S(<><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></>);
I.info     = S(<><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></>);
I.filter   = S(<path d="M3 5h18l-7 8v6l-4 2v-8z"/>);
I.undo     = S(<path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2"/>);
I.layers   = S(<><path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5M3 18l9 5 9-5"/></>);
I.list     = S(<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>);
I.book     = S(<path d="M4 4h13a3 3 0 0 1 3 3v13H7a3 3 0 0 0-3 3z"/>);

// ---- source brand icons ----
const Brand = {
  mail:     S(<><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></>),
  telegram: () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M21.9 4.3 18.6 19c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.3-.1-.5-.6-.2L6.2 13 1.4 11.5c-1-.3-1-1 .2-1.5l19-7.3c.9-.3 1.6.2 1.3 1.6z"/></svg>,
  slack:    () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M6 14a2 2 0 1 1-2-2h2zm1 0a2 2 0 0 1 4 0v5a2 2 0 1 1-4 0zM10 6a2 2 0 1 1 2-2v2zm0 1a2 2 0 0 1 0 4H5a2 2 0 1 1 0-4zM18 10a2 2 0 1 1 2 2h-2zm-1 0a2 2 0 0 1-4 0V5a2 2 0 1 1 4 0zM14 18a2 2 0 1 1-2 2v-2zm0-1a2 2 0 0 1 0-4h5a2 2 0 1 1 0 4z"/></svg>,
  discord:  () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M19.5 5.5A16 16 0 0 0 15.6 4l-.3.5a12 12 0 0 1 3.4 1.7 11 11 0 0 0-9.4 0A12 12 0 0 1 12.7 4.5L12.4 4a16 16 0 0 0-3.9 1.5C5.5 9 4.7 12.4 5 15.8A16 16 0 0 0 9.8 18l.6-1.4a8 8 0 0 1-1.2-.6l.3-.2a8.6 8.6 0 0 0 7.4 0l.3.2a8 8 0 0 1-1.2.6l.6 1.4a16 16 0 0 0 4.8-2.2c.4-3.9-.6-7.3-1.9-10.3zM9.7 14c-.7 0-1.3-.7-1.3-1.5S9 11 9.7 11s1.3.7 1.3 1.5S10.4 14 9.7 14zm4.6 0c-.7 0-1.3-.7-1.3-1.5s.6-1.5 1.3-1.5 1.3.7 1.3 1.5-.6 1.5-1.3 1.5z"/></svg>,
  x:        () => <svg viewBox="0 0 24 24" width="13" height="13"><path fill="currentColor" d="M17.5 3h3l-6.6 7.5L21.7 21h-5.9l-4.6-6-5.3 6H3l7-8L2.8 3h6l4.2 5.5zm-1 16h1.6L8 4.7H6.3z"/></svg>,
  whatsapp: () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.6 4.7-1.2A10 10 0 1 0 12 2zm5.3 13.9c-.2.6-1.3 1.2-1.8 1.2s-1.5.2-4-1.5-3.5-3.9-3.6-4.1-.7-1-.7-1.8.4-1.2.6-1.4.3-.2.5-.2h.5c.2 0 .4 0 .5.4l.7 1.7c.1.2.1.4 0 .5l-.4.5c-.1.2-.3.3-.1.6s.6 1 1.3 1.6c.9.8 1.6 1 1.8 1.1s.4.1.5-.1l.6-.7c.2-.2.3-.2.5-.1l1.6.8c.2.1.4.2.4.3s0 .7-.1 1z"/></svg>,
  calendar: S(<><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 3v3M16 3v3"/></>),
  notion:   () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M5 4.5 16 3.7c1.3-.1 1.7 0 2.5.6l2 1.4c.5.4.7.5.7 1V19c0 .8-.3 1.3-1.3 1.4l-12 .7c-.8 0-1.2-.1-1.6-.7l-2-2.6c-.4-.6-.6-1-.6-1.6V6c0-.7.3-1.3 1.3-1.5zm.7 1.7c-.2 0-.1.2 0 .3l1.2.9c.3.2.5.2 1 .1l11-.7c.2 0 0-.2-.1-.3l-1-.7c-.2-.2-.5-.4-1.1-.3zM7 8.7v10.5c0 .5.3.5 .8.5l11-.6c.4 0 .5-.2.5-.6V8c0-.4-.2-.5-.6-.5l-11 .6c-.4 0-.7.2-.7.6zm9.5.9c0 .3 0 .5-.4.5l-.5.1v6.6c-.4.2-.8.4-1.2.4-.5 0-.7-.2-1.1-.6l-3-4.6v4.5l1 .2s0 .5-.7.5l-2 .1c0-.3 0-.5.4-.5l.5-.1V11l-.7-.1c0-.3.2-.6.7-.6l2-.1 3 4.5v-4l-.8-.1c0-.3.2-.5.7-.5z"/></svg>,
  drive:    () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M8.5 3 2 14.5 5.2 20l6.5-11.5zm7 0H9l6.5 11.5H22zM6 15l-3 5h13l3-5z"/></svg>,
  rss:      S(<><circle cx="6" cy="18" r="1.6" fill="currentColor" stroke="none"/><path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/></>),
  wechat:   () => <svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M9 4C5 4 2 6.7 2 10c0 1.8 1 3.4 2.6 4.5L4 17l2.7-1.4c.5.1 1 .2 1.6.2-.2-.6-.3-1.2-.3-1.8 0-3.2 3-5.7 6.8-5.7h.6C14.7 5.8 12.1 4 9 4zm-2.4 3.7a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zm4.8 0a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zM15 9.5c-3.3 0-6 2.2-6 5s2.7 5 6 5c.6 0 1.2-.1 1.8-.3L20 20.5l-.6-2c1.3-.9 2.1-2.3 2.1-3.8 0-2.8-2.7-5-6-5zm-2 3a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6zm4 0a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"/></svg>,
};

// ============================ PRIMITIVES ============================

function Avatar({ person, size=28, sq }) {
  if (!person) return (
    <span className={"avatar"+(sq?" sq":"")} style={{width:size,height:size,background:"var(--panel-2)",color:"var(--text-3)",boxShadow:"inset 0 0 0 1px var(--border)"}}>
      <I.zap size={size*0.5}/>
    </span>
  );
  return (
    <span className={"avatar"+(sq?" sq":"")} style={{width:size,height:size,background:person.color,fontSize:size*0.4}}
          title={person.name}>{person.initials}</span>
  );
}

function SourceBadge({ id, lg }) {
  const s = DATA.sources[id]; if (!s) return null;
  const Ico = Brand[s.icon] || I.message;
  return (
    <span className={"src"+(lg?" src-lg":"")} title={s.label}
      style={{ background: s.color+"1f", color: s.color }}>
      <Ico/>
    </span>
  );
}

function RiskBadge({ level }) {
  const map = { low:"Low risk", med:"Medium risk", high:"High risk" };
  return <span className={"risk risk-"+level}><span className="dot"></span>{map[level]}</span>;
}

function Badge({ tone="neutral", icon:Ico, children }) {
  return <span className={"badge badge-"+tone}>{Ico && <Ico/>}{children}</span>;
}

function Btn({ variant="default", size, block, icon:Ico, iconR:IcoR, children, ...rest }) {
  const cls = ["btn","btn-"+variant];
  if (size==="sm") cls.push("btn-sm"); if (size==="lg") cls.push("btn-lg");
  if (block) cls.push("btn-block");
  return <button className={cls.join(" ")} {...rest}>{Ico&&<Ico/>}{children}{IcoR&&<IcoR/>}</button>;
}

function IconBtn({ icon:Ico, sm, ...rest }) {
  return <button className={"icon-btn focusable"+(sm?" sm":"")} {...rest}><Ico/></button>;
}

function Switch({ on, onClick }) {
  return <button className={"switch focusable"+(on?" on":"")} onClick={onClick} role="switch" aria-checked={on}></button>;
}

// agent avatar mark (the Nerva diamond)
function AgentMark({ size=22, glow }) {
  return (
    <span style={{width:size,height:size,borderRadius:size*0.3,display:"inline-flex",alignItems:"center",justifyContent:"center",
      background:"var(--accent-dim)",color:"var(--accent)",flex:"none",
      boxShadow: glow?"0 0 0 1px var(--accent-line), 0 0 18px -4px var(--accent)":"inset 0 0 0 1px var(--accent-line)"}}>
      <I.sparkle size={size*0.62}/>
    </span>
  );
}

// thinking indicator
function Thinking({ label="Agent is thinking" }) {
  return <span className="thinking"><span className="track"></span>{label}…</span>;
}

// Agent reasoning block — the recurring "why" affordance
function AgentNote({ judgement, compact }) {
  return (
    <div style={{display:"flex",gap:10,padding:compact?"10px 12px":"12px 14px",background:"var(--accent-dim)",
      border:"1px solid var(--accent-line)",borderRadius:"var(--r-md)"}}>
      <AgentMark size={20}/>
      <div className="grow">
        <div className="t-eyebrow" style={{color:"var(--accent)",marginBottom:3}}>Agent reasoning</div>
        <div style={{fontSize:13,color:"var(--text)",lineHeight:1.5}}>{judgement}</div>
      </div>
    </div>
  );
}

// typewriter hook
function useTypewriter(text, speed=14, go=true) {
  const [out, setOut] = React.useState(go ? "" : text);
  const [done, setDone] = React.useState(!go);
  React.useEffect(() => {
    if (!go) { setOut(text); setDone(true); return; }
    setOut(""); setDone(false);
    let i = 0; const id = setInterval(() => {
      i += Math.max(1, Math.round(speed/8));
      setOut(text.slice(0, i));
      if (i >= text.length) { clearInterval(id); setDone(true); }
    }, 16);
    return () => clearInterval(id);
  }, [text, go]);
  return [out, done];
}

Object.assign(window, {
  I, Brand, Avatar, SourceBadge, RiskBadge, Badge, Btn, IconBtn, Switch,
  AgentMark, Thinking, AgentNote, useTypewriter,
});
