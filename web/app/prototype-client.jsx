"use client";

import { useRouter } from "next/navigation";

import React from "react";

/* Nerva Inbox prototype data, migrated from Agent Inbox.zip. */
// ----- people -----------------------------------------------------------
  const P = {
    maya:   { id:"owner",  name:"Owner",            short:"You",          color:"#10a37f", initials:"OW", role:"Personal workspace" },
    ana:    { id:"ana",    name:"Investor contact", short:"Investor",     color:"#6366f1", initials:"IC", role:"External stakeholder" },
    devin:  { id:"devin",  name:"Devin Park",       short:"Devin",        color:"#0ea5e9", initials:"DP", role:"Workspace teammate" },
    priya:  { id:"priya",  name:"Priya Nair",       short:"Priya",        color:"#f59e0b", initials:"PN", role:"Head of Eng, Customer Success" },
    lena:   { id:"lena",   name:"Partner contact",  short:"Partner",      color:"#8b5cf6", initials:"PC", role:"External partner" },
    raj:    { id:"raj",    name:"Customer contact", short:"Customer",     color:"#14b8a6", initials:"CC", role:"Customer stakeholder" },
    sergei: { id:"sergei", name:"Vendor contact",   short:"Vendor",       color:"#ef4444", initials:"VC", role:"Vendor account owner" },
    mia:    { id:"mia",    name:"Mia Donovan",      short:"Mia",          color:"#d97706", initials:"MD", role:"Design teammate" },
    finn:   { id:"finn",   name:"Press contact",    short:"Press",        color:"#3b82f6", initials:"PR", role:"Reporter" },
    group1: { id:"group1", name:"Workspace founders", short:"Founders",   color:"#64748b", initials:"WF", role:"3 members", group:true },
    group2: { id:"group2", name:"External stakeholders", short:"Stakeholders", color:"#475569", initials:"ES", role:"6 members", group:true },
  };
  const people = P;

  // ----- sources ----------------------------------------------------------
  const sources = {
    wechat: { id:"wechat", label:"WeChat",      icon:"wechat",   color:"#09b83e", connected:false, account:"Coming soon", comingSoon:true },
    lark:   { id:"lark",   label:"Feishu/Lark", icon:"message",  color:"#3370ff", connected:false, account:"Not configured" },
    rss:    { id:"rss",    label:"RSS",         icon:"rss",      color:"#f26522", connected:false, account:"Not configured" },
    email:  { id:"email",  label:"Email",       icon:"mail",     color:"#ea4335", connected:false, account:"Forwarding not configured" },
  };

  // ----- inbox groups ------------------------------------------------------
  const groups = [
    { id:"decide",  label:"Needs your decision",        hint:"Review the source and choose the next step", accent:"accent" },
    { id:"confirm", label:"Waiting for your confirmation", hint:"Review before drafting or acting", accent:"info" },
    { id:"updates", label:"Calendar impact",             hint:"Schedule context and upcoming commitments", accent:"low" },
    { id:"later",   label:"Read later",                  hint:"Low urgency, saved for downtime", accent:"low" },
    { id:"handled", label:"Recently handled",            hint:"Completed decisions with an audit trail", accent:"low" },
  ];

  // ----- messages ----------------------------------------------------------
  const messages = [];

  // ----- tasks -------------------------------------------------------------
  const tasks = [];

  // ----- memory / preferences ---------------------------------------------
  const automationLevels = [
    { id:"read",   label:"Read only",            desc:"Summarize & triage. Never drafts or sends." },
    { id:"draft",  label:"Draft only",           desc:"Prepares replies for your review. Sends nothing." },
    { id:"ask",    label:"Ask before action",    desc:"Can act, but pauses for your OK each time." },
    { id:"auto",   label:"Auto-handle low-risk", desc:"Acts on low-risk items; asks on med/high." },
  ];

  // ----- audit log ---------------------------------------------------------
  const audit = [];

  // counts derived for nav
  const counts = {
    decide: messages.filter(m=>m.group==="decide").length,
    confirm: messages.filter(m=>m.group==="confirm").length,
    tasksOpen: tasks.filter(t=>t.status!=="done").length,
  };
const DATA = { people, sources, groups, messages, tasks, automationLevels, audit, counts };

const EMPTY_MESSAGE = {
  id: "loading",
  group: "updates",
  source: "email",
  from: null,
  when: "",
  unread: false,
  star: false,
  subject: "Loading item",
  summary: "Nerva is loading this item from the API.",
  judgement: "No separate model justification is stored for this item. Source content is available for your review; routing labels are not evidence of a model decision.",
  action: "Refresh the inbox if this stays visible.",
  risk: "low",
  tags: []
};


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
  level = level === "medium" ? "med" : level;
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

function MarkdownText({ text }) {
  const lines = String(text || "").split(/\r?\n/);
  const nodes = [];
  let list = [];
  const renderInline = (value, keyPrefix) => {
    const source = String(value || "");
    const linkStyle = {color:"var(--accent)",textDecoration:"underline",textUnderlineOffset:3,fontWeight:550,overflowWrap:"anywhere"};
    const colonLinkPattern = /^([^:\n][^:\n]{1,90}):\s*((?:https?:\/\/|mailto:)\S+)$/;
    const colonLink = colonLinkPattern.exec(source.trim());
    if (colonLink && !/^https?$/i.test(colonLink[1])) {
      return (
        <a
          key={`${keyPrefix}-colon-link`}
          href={colonLink[2]}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          style={linkStyle}
        >
          {colonLink[1]}
        </a>
      );
    }
    const parts = [];
    const linkPattern = /\[([^\]]+)]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)|(https?:\/\/[^\s<]+)/g;
    let lastIndex = 0;
    let match;
    while ((match = linkPattern.exec(source))) {
      if (match.index > lastIndex) parts.push(source.slice(lastIndex, match.index));
      const label = match[1] || match[3];
      const href = match[2] || match[3];
      parts.push(
        <a
          key={`${keyPrefix}-link-${match.index}`}
          href={href}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          style={linkStyle}
        >
          {label}
        </a>
      );
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < source.length) parts.push(source.slice(lastIndex));
    return parts.length ? parts : source;
  };
  const flushList = () => {
    if (!list.length) return;
    const items = list;
    list = [];
    nodes.push(
      <ul key={`ul-${nodes.length}`} style={{margin:"6px 0 10px 18px",padding:0}}>
        {items.map((item, index)=><li key={index} style={{marginBottom:4}}>{renderInline(item, `li-${nodes.length}-${index}`)}</li>)}
      </ul>
    );
  };
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) { flushList(); return; }
    if (trimmed.startsWith("## ")) {
      flushList();
      nodes.push(<h3 key={index} style={{fontSize:13.5,fontWeight:700,margin:"12px 0 6px",color:"var(--text)"}}>{renderInline(trimmed.slice(3), `h3-${index}`)}</h3>);
      return;
    }
    if (trimmed.startsWith("# ")) {
      flushList();
      nodes.push(<h2 key={index} style={{fontSize:15,fontWeight:700,margin:"12px 0 7px",color:"var(--text)"}}>{renderInline(trimmed.slice(2), `h2-${index}`)}</h2>);
      return;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      list.push(trimmed.replace(/^[-*]\s+/, ""));
      return;
    }
    flushList();
    nodes.push(<p key={index} style={{margin:"0 0 8px"}}>{renderInline(trimmed, `p-${index}`)}</p>);
  });
  flushList();
  return <div className="markdown-text" style={{fontSize:14,lineHeight:1.62,color:"var(--text)"}}>{nodes}</div>;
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



/* ===========================================================================
   Nerva Inbox — app shell: Sidebar, Topbar, Toasts, Command palette → window
   =========================================================================== */

const NAV = [
  { id:"inbox",   label:"Priority Inbox", icon:I.inbox,   badge:"decide" },
  { id:"tasks",   label:"Tasks",          icon:I.task,    badge:"tasksOpen" },
  { id:"calendar",label:"Calendar",       icon:I.calendar },
  { id:"service", label:"Service Agent",  icon:I.zap },
];
const NAV2 = [
  { id:"activity",label:"Activity Log",   icon:I.shield },
  { id:"memory",  label:"Agent Memory",   icon:I.brain },
];

function Logo({ size=26, wordmark=true }) {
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
      {wordmark && <span className="logo-wordmark" style={{fontWeight:600,fontSize:15.5,letterSpacing:"-0.02em"}}>Nerva</span>}
    </div>
  );
}

function Sidebar({ app }) {
  const { route, nav, data } = app;
  const groupCounts = {};
  DATA.groups.forEach(g => groupCounts[g.id] = data.messages.filter(m=>m.group===g.id && !data.removed[m.id]).length);

  return (
    <aside className="app-sidebar" style={{width:248,flex:"none",background:"var(--bg-sink)",borderRight:"1px solid var(--border-soft)",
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
            Private release candidate
          </div>
          <div className="wrap-ell" style={{fontSize:11,color:"var(--text-3)"}}>Review and draft on request</div>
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
          <span className="mono" style={{fontSize:10.5,color:"var(--accent)"}}>{app.connectorCounts.connected}/{app.connectorCounts.total}</span>
        </button>
        <div style={{display:"flex",alignItems:"center",gap:8,padding:"4px 4px 2px"}}>
          <Avatar person={DATA.people.maya} size={28}/>
          <div className="grow" style={{minWidth:0}}>
            <div className="wrap-ell" style={{fontSize:12.5,fontWeight:500}}>Owner</div>
            <div className="wrap-ell" style={{fontSize:11,color:"var(--text-3)"}}>Personal workspace</div>
          </div>
          <IconBtn icon={app.theme==="dark"?I.sun:I.moon} sm onClick={app.toggleTheme} title="Toggle theme"/>
        </div>
      </div>
    </aside>
  );
}

function MobileNav({ app }) {
  const items = [...NAV, ...NAV2];
  return (
    <nav className="mobile-nav" aria-label="Primary navigation">
      {items.map(item => {
        const Ico = item.icon;
        const active = app.route.page === item.id;
        const count = item.badge ? app.counts[item.badge] : 0;
        return (
          <button key={item.id} className={active ? "is-active" : ""} onClick={() => app.nav(item.id)}>
            <Ico size={18}/>
            <span>{item.label.replace("Priority ", "").replace("Agent ", "")}</span>
            {count > 0 && <b>{count}</b>}
          </button>
        );
      })}
    </nav>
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
    <header className="topbar" style={{height:56,flex:"none",borderBottom:"1px solid var(--border-soft)",display:"flex",alignItems:"center",
      gap:12,padding:"0 20px",background:"color-mix(in oklch, var(--bg), transparent 8%)",backdropFilter:"blur(8px)",position:"relative",zIndex:5}}>
      <div className="grow" style={{minWidth:0}}>
        <div className="row gap-2" style={{minWidth:0}}>
          <h1 className="t-h2 wrap-ell">{title}</h1>
        </div>
        {sub && <div className="wrap-ell" style={{fontSize:12,color:"var(--text-3)",marginTop:1}}>{sub}</div>}
      </div>
      {children && <div className="topbar-actions">{children}</div>}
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
    { label:"Go to Calendar", icon:I.calendar, run:()=>app.nav("calendar") },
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



/* ===========================================================================
   Nerva Inbox — Onboarding / Connect Sources  → window
   =========================================================================== */

function PageOnboarding({ app }) {
  const [conn, setConn] = React.useState(() => {
    const o = {}; Object.values(DATA.sources).forEach(s=>o[s.id]=s.connected); return o;
  });
  const [statuses, setStatuses] = React.useState({});
  const [setup, setSetup] = React.useState({});
  const [testResults, setTestResults] = React.useState({});
  const [wechatConfig, setWechatConfig] = React.useState({
    finderToken: "",
    regionId: "440000",
    deviceType: "ipad",
    proxyIp: ""
  });
  const [larkConfig, setLarkConfig] = React.useState({ cliPath:"lark-cli", profile:"", chatId:"" });
  const [rssConfig, setRssConfig] = React.useState({ feedUrl:"" });
  const [emailConfig, setEmailConfig] = React.useState({
    account:"",
    mode:"forwarding",
    imapHost:"",
    imapPort:"993",
    imapUser:"",
    imapPassword:"",
    imapSecure:true,
    smtpHost:"",
    smtpPort:"587",
    smtpUser:"",
    smtpPassword:"",
    smtpFrom:"",
    smtpSecure:false,
    smtpStartTls:true,
    larkMailMailbox:"",
    fixtureUrl:""
  });
  const [emailMode, setEmailMode] = React.useState("forwarding");
  const [busy, setBusy] = React.useState({});
  const [introCollapsed, setIntroCollapsed] = React.useState(false);
  const [introAutoCollapsed, setIntroAutoCollapsed] = React.useState(false);
  const [selectedSource, setSelectedSource] = React.useState("email");
  const [showDiagnostics, setShowDiagnostics] = React.useState(false);
  const [setupNotice, setSetupNotice] = React.useState(null);
  const [pendingSyncAuthAction, setPendingSyncAuthAction] = React.useState(null);
  const [pendingSyncAuthStatus, setPendingSyncAuthStatus] = React.useState("needed");
  const [connectorLoadError, setConnectorLoadError] = React.useState("");
  const order = ["email","lark","rss","wechat"];
  const count = Object.values(conn).filter(Boolean).length;
  const introCompact = introCollapsed || introAutoCollapsed;
  const wechatRegionOptions = [
    { label:"广东", value:"440000" },
    { label:"上海", value:"310000" },
    { label:"江苏", value:"320000" },
    { label:"浙江", value:"330000" },
    { label:"北京", value:"110000" },
    { label:"四川", value:"510000" },
  ];

  React.useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const sync = () => setIntroAutoCollapsed(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const sourceCopy = {
    email: {
      title:"Start with Email",
      promise:"Turn important emails into decisions, drafts, and follow-up tasks.",
      permission:"Recommended path is forwarding-first: Nerva receives a copy, dedupes it, and creates inbox items.",
      action:"Create forwarding address",
      ready:"Email forwarding is ready",
      needs:"Create a Nerva forwarding address, then send one verification/test email."
    },
    lark: {
      title:"Bring in Feishu/Lark",
      promise:"Let Nerva catch messages, threads, and calendar context from your workspace.",
      permission:"Runs through your local lark-cli bridge; schedule changes require approval.",
      action:"Use local lark-cli",
      ready:"Feishu/Lark is ready",
      needs:"Install and authenticate lark-cli on this machine."
    },
    rss: {
      title:"Add reading sources",
      promise:"Collect high-signal articles without letting feeds become your inbox.",
      permission:"Read-only polling. Nerva can save, summarize, and dedupe items.",
      action:"Add RSS feed",
      ready:"RSS is ready",
      needs:"Paste one or more feed URLs."
    },
    wechat: {
      title:"WeChat",
      promise:"WeChat will return after local proxy and WTAPI session handling are stable.",
      permission:"Planned as approval-gated sending only.",
      action:"Coming soon",
      ready:"Coming soon",
      needs:"Paused while Email, Feishu/Lark, and RSS are hardened."
    }
  };

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      const nextConn = {};
      const nextStatuses = {};
      const accounts = await fetch("/api/connectors").then(readApiResponse).catch(error=>{
        if (!cancelled) setConnectorLoadError(error.message || "Connector status unavailable.");
        return [];
      });
      if (Array.isArray(accounts)) accounts.forEach(a => { nextConn[a.id] = a.status === "connected"; });
      await Promise.all(order.map(async id => {
        const status = await fetch(`/api/connectors/${id}/status`).then(readApiResponse).catch(()=>null);
        if (status) nextStatuses[id] = status;
      }));
      if (cancelled) return;
      setConn(c=>({ ...c, ...nextConn }));
      setStatuses(nextStatuses);
      const rssFeeds = nextStatuses.rss?.configSummary?.feeds || nextStatuses.rss?.setup?.feeds || [];
      if (rssFeeds.length) {
        setRssConfig(c=>({ ...c, feedUrl:rssFeeds.map(feed => feed.url).join(" ") }));
      }
      const larkSummary = nextStatuses.lark?.configSummary;
      if (larkSummary) {
        setLarkConfig(c=>({
          ...c,
          cliPath:larkSummary.cliPath || c.cliPath,
          profile:larkSummary.profile || "",
          chatId:larkSummary.chatId || ""
        }));
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const setBusyFor = (id, on) => setBusy(b=>({ ...b, [id]: on }));
  const updateWechatConfig = (key, value) => setWechatConfig(c=>({ ...c, [key]: value }));
  const updateLarkConfig = (key, value) => setLarkConfig(c=>({ ...c, [key]: value }));
  const updateRssConfig = (key, value) => setRssConfig(c=>({ ...c, [key]: value }));
  const updateEmailConfig = (key, value) => setEmailConfig(c=>({ ...c, [key]: value }));
  const normalizedEmailInput = () => String(emailConfig.account || "").trim().toLowerCase();
  const isValidEmailInput = () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmailInput());
  const copyToClipboard = async (text) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error("clipboard api unavailable");
      }
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    app.toast({ title:"Forwarding address copied", body:text });
  };
  const isGmailAccount = (value=emailConfig.account) => /@gmail\.com$/i.test(String(value || "").trim());
  const gmailPreset = (base=emailConfig) => {
    const account = String(base.account || "").trim();
    return {
      ...base,
      account,
      imapHost:"imap.gmail.com",
      imapPort:"993",
      imapUser:base.imapUser || account,
      imapSecure:true,
      smtpHost:"smtp.gmail.com",
      smtpPort:"587",
      smtpUser:base.smtpUser || account,
      smtpFrom:base.smtpFrom || account,
      smtpSecure:false,
      smtpStartTls:true
    };
  };
  const applyGmailPreset = () => {
    setEmailConfig(c=>gmailPreset(c));
    setSetupNotice({
      source:"email",
      tone:"info",
      title:"Gmail settings applied",
      body:"Nerva filled Gmail IMAP/SMTP hosts and ports. Add a Gmail app password to finish connecting."
    });
  };
  const updateGmailAppPassword = (value) => {
    setEmailConfig(c=>({ ...c, imapPassword:value, smtpPassword:value }));
  };
  const refreshStatus = async (id) => {
    const status = await fetch(`/api/connectors/${id}/status`).then(r=>r.json()).catch(()=>null);
    if (status) setStatuses(s=>({ ...s, [id]: status }));
    return status;
  };
  const connectSource = async (id) => {
    setBusyFor(id, true);
    try {
      setSetupNotice(null);
      if (id === "email" && emailMode === "forwarding" && !isValidEmailInput()) {
        setSetupNotice({
          source:"email",
          tone:"warning",
          title:"Enter your mailbox first",
          body:"Nerva creates a private forwarding address only after you enter the mailbox you want to forward from."
        });
        return;
      }
      const endpoint =
        id === "email" && emailMode === "forwarding"
          ? "/api/connectors/email/forwarding-address"
          : `/api/connectors/${id}/connect`;
      const payload =
        id === "lark" ? larkConfig :
        id === "rss" ? { feeds:rssConfig.feedUrl.split(/\s+/).filter(Boolean).map(url=>({ url })) } :
        id === "email" && emailMode === "forwarding" ? { sourceAddress: emailConfig.account } :
        id === "email" && emailMode === "lark_mail" ? { mode:"lark_mail", cliPath:larkConfig.cliPath, mailbox:emailConfig.larkMailMailbox } :
        id === "email" ? { ...emailConfig, mode:"imap_smtp", imapPort:Number(emailConfig.imapPort), smtpPort:Number(emailConfig.smtpPort) } :
        null;
      const init = payload
        ? { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify(payload) }
        : { method:"POST" };
      const result = await fetch(endpoint, init).then(r=>r.json()).catch(()=>null);
      if (result) {
        setSetup(s=>({ ...s, [id]: result }));
        if (result.availability === "coming_soon") {
          app.toast({ icon:"agent", title:`${DATA.sources[id].label} coming soon`, body:result.reason || "Prioritizing Email, Feishu/Lark, and RSS first" });
        } else {
          app.toast({ icon:"agent", title:`${DATA.sources[id].label} setup ready`, body:result.nextAction });
        }
      } else {
        app.toast({ title:`${DATA.sources[id].label} setup failed`, body:"No response from connector API" });
      }
      const status = await refreshStatus(id);
      if (id === "rss") {
        const feeds = status?.configSummary?.feeds || result?.feeds || [];
        setSetupNotice({
          source:"rss",
          tone:"success",
          title:"RSS feed saved",
          body:feeds.length ? `Nerva will poll ${feeds[0].title || feeds[0].url}. Use Sync now to pull the latest item.` : "Add at least one feed URL before syncing."
        });
      }
      if (id === "email") {
        const blocked = readinessRows(status?.readiness).filter(item => item.status === "blocked");
        const alias = result?.forwardingAlias || status?.setup?.forwardingAlias || status?.configSummary?.forwardingAlias;
        if (emailMode === "forwarding" && alias) {
          setSetupNotice({
            source:"email",
            tone:status?.configSummary?.verificationStatus === "verified" ? "success" : "info",
            title:status?.configSummary?.verificationStatus === "verified" ? "Forwarding active" : "Forwarding address created",
            body:`Forward mail from ${emailConfig.account || "your mailbox"} to ${alias}. Nerva will mark this active after the first verification or test email.`
          });
        } else if (blocked.length === 0) {
          setSetupNotice({
            source:"email",
            tone:"success",
            title:emailMode === "lark_mail" ? "Feishu Mail adapter is ready" : "Email fallback is ready",
            body:"You can run Diagnostics to test reachability, or sync when you are ready."
          });
        } else {
          setSetupNotice({
            source:"email",
            tone:"warning",
            title:"Email needs a little more setup",
            body:blocked.map(item => item.label).join(" and ")+" need attention."
          });
        }
      }
    } finally {
      setBusyFor(id, false);
    }
  };
  const testSource = async (id) => {
    setBusyFor(id, true);
    const result = await fetch(`/api/connectors/${id}/test`, { method:"POST" }).then(r=>r.json()).catch(()=>null);
    if (result) {
      setTestResults(t=>({ ...t, [id]: result }));
      app.toast({ title:`${DATA.sources[id].label} test`, body:result.message });
    }
    setBusyFor(id, false);
  };
  const authorizeLarkScope = async (scopeOrAction, successBody) => {
    const authAction = typeof scopeOrAction === "string" ? { scopeKind:scopeOrAction } : (scopeOrAction || {});
    const scopeKind = authAction.scopeKind || "calendar_write";
    setBusyFor("lark", true);
    const authWindow = window.open("about:blank", "_blank");
    if (authWindow) {
      authWindow.opener = null;
      authWindow.document.title = "Feishu authorization";
      authWindow.document.body.style.fontFamily = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
      authWindow.document.body.style.padding = "24px";
      authWindow.document.body.textContent = "Preparing Feishu/Lark authorization...";
    }
    const response = await fetch(authAction.endpoint || "/api/connectors/lark/auth", {
      method:authAction.method || "POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify(authAction.body || { scopeKind })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (result?.verificationUrl) {
      if (authWindow) authWindow.location.href = result.verificationUrl;
      else window.open(result.verificationUrl, "_blank", "noopener,noreferrer");
      app.toast({ icon:"agent", title:"Feishu authorization opened", body:successBody || "Complete the browser approval, then run Diagnostics again." });
    } else {
      if (authWindow) authWindow.close();
      app.toast({ title:"Feishu authorization failed", body:result?.error || "Could not start lark-cli auth login" });
    }
    await refreshStatus("lark");
    if (scopeKind === "mail_read") await refreshStatus("email");
    setBusyFor("lark", false);
    return result;
  };
  const authorizeLarkImRead = () => authorizeLarkScope(statuses.lark?.readiness?.im?.authAction || { scopeKind:"im_read" }, "Complete the browser approval, then sync Feishu/Lark again.");
  const authorizeLarkImSend = () => authorizeLarkScope(statuses.lark?.readiness?.imSend?.authAction || { scopeKind:"im_send" }, "Complete the browser approval, then retry the Feishu/Lark send.");
  const authorizeLarkCalendarWrite = () => authorizeLarkScope(statuses.lark?.readiness?.calendarWrite?.authAction || { scopeKind:"calendar_write" }, "Complete the browser approval, then run Diagnostics again.");
  const authorizeLarkCalendarRead = () => authorizeLarkScope(statuses.lark?.readiness?.calendar?.authAction || { scopeKind:"calendar_read" }, "Complete the browser approval, then sync Calendar again.");
  const authorizeLarkMailRead = () => authorizeLarkScope(statuses.email?.readiness?.larkMail?.authAction || { scopeKind:"mail_read" }, "Complete the browser approval, then run Email Diagnostics again.");
  const refreshConnectorAuthorizationStatus = async (id) => {
    setBusyFor(id, true);
    const status = await fetch(`/api/connectors/${id}/status`).then(r=>r.ok ? r.json() : null).catch(()=>null);
    if (status) setStatuses(s=>({ ...s, [id]: status }));
    const larkAuthSession = status?.authSession;
    const isMailAuth = id === "email" && larkAuthSession?.scope === "mail:mail.read";
    app.toast({
      icon:"agent",
      title:larkAuthSession?.status === "completed" ? "Feishu authorization completed" : larkAuthSession?.status === "failed" ? "Feishu authorization failed" : "Authorization pending",
      body:larkAuthSession?.status === "completed"
        ? (isMailAuth ? "Run Email Diagnostics again to confirm Feishu Mail readiness." : "Run Diagnostics or Sync Calendar again to confirm Calendar write readiness.")
        : larkAuthSession?.error || "Complete the Feishu browser approval, then refresh again."
    });
    setBusyFor(id, false);
  };
  const syncSource = async (id, options) => {
    setBusyFor(id, true);
    const init = { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify({ ...options, strict:true }) };
    const response = await fetch(`/api/connectors/${id}/sync`, init).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (result) {
      const failed = response && !response.ok;
      if (failed && result?.authAction?.provider === "lark") {
        setPendingSyncAuthAction(result.authAction);
        setPendingSyncAuthStatus("needed");
        app.toast({
          tone:"danger",
          title:`${DATA.sources[id].label} sync needs authorization`,
          body:"Use the authorization button in this setup view, then run Sync again."
        });
        await refreshStatus(id);
        setBusyFor(id, false);
        return;
      }
      app.toast({
        icon:"agent",
        title:failed ? `${DATA.sources[id].label} sync failed` : `${DATA.sources[id].label} synced`,
        body:failed ? (result.error || "Connector sync failed") : `${result.run.itemCount} item · ${result.cursor}`
      });
      if (!failed) await app.refreshInbox?.();
    }
    await refreshStatus(id);
    setBusyFor(id, false);
  };
  const authorizePendingSync = async () => {
    if (!pendingSyncAuthAction) return;
    setPendingSyncAuthStatus("opening");
    const result = await authorizeLarkScope(pendingSyncAuthAction, "Complete approval in Feishu, then run Sync again.");
    setPendingSyncAuthStatus(result?.verificationUrl ? "pending" : "failed");
  };
  React.useEffect(() => {
    if (!pendingSyncAuthAction || pendingSyncAuthStatus !== "pending") return undefined;
    let cancelled = false;
    const poll = async () => {
      const status = await refreshStatus("lark");
      if (cancelled) return;
      setPendingSyncAuthStatus(status?.authSession?.status || "pending");
    };
    const timer = window.setInterval(poll, 3000);
    poll();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [pendingSyncAuthAction, pendingSyncAuthStatus]);
  React.useEffect(() => {
    const larkTopAuthSession = statuses.lark?.authSession;
    if (larkTopAuthSession?.status !== "pending") return undefined;
    let cancelled = false;
    const poll = async () => {
      const status = await fetch("/api/connectors/lark/status").then(r=>r.ok ? r.json() : null).catch(()=>null);
      if (cancelled || !status) return;
      setStatuses(s=>({ ...s, lark: status }));
    };
    const timer = window.setInterval(poll, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [statuses.lark?.authSession?.sessionId, statuses.lark?.authSession?.status]);
  const enter = () => { app.nav("inbox"); };
  const connectorDetail = (id, status, setupInfo, testInfo) => {
    const statusSetup = status?.setup || {};
    const effectiveSetup = setupInfo || statusSetup;
    if (id === "wechat") {
      return "Coming soon · paused while Email, Feishu/Lark, and RSS are hardened";
    }
    if (id === "lark") {
      const installed = testInfo?.bridge ? (testInfo.bridge.cliInstalled ? "CLI found" : "CLI missing") : "CLI not tested";
      const check = testInfo?.bridge?.capabilityCheck || effectiveSetup.capabilityCheck || "lark-cli --version";
      const caps = testInfo?.bridge?.capabilities;
      const capSummary = caps
        ? [
            `IM ${caps.imRead?.ok ? "OK" : "needs auth"}`,
            `Cal read ${caps.calendarRead?.ok ? "OK" : "needs scope"}`,
            `Cal write ${caps.calendarCreateDryRun?.ok ? "OK" : "needs scope"}`
          ].join(" · ")
        : check;
      return `Local bridge required · ${installed} · ${capSummary}`;
    }
    if (id === "rss") {
      const summary = status?.configSummary || {};
      const feeds = summary.feeds || statusSetup.feeds || [];
      const feed = feeds[0];
      const last = summary.lastItem?.title ? ` · latest: ${summary.lastItem.title}` : "";
      return `${summary.feedCount || feeds.length || 0} feed${(summary.feedCount || feeds.length) === 1 ? "" : "s"} · ${feed?.title || feed?.url || "not configured"}${last}`;
    }
    if (id === "email") {
      const summary = status?.configSummary || {};
      if (summary.mode === "lark_mail") return `Feishu Mail via lark-cli · ${summary.larkMailCliPath || "lark-cli"}`;
      if (summary.mode === "imap_smtp") return "Advanced fallback · generic IMAP/SMTP";
      return summary.forwardingAlias
        ? `Forwarding-first · ${summary.verificationStatus || "waiting_forward"} · ${summary.forwardingAlias}`
        : "Forwarding-first · create a Nerva address";
    }
    return "";
  };
  const readinessRows = (readiness) => Object.entries(readiness || {}).map(([key, item]) => ({
    key,
    label: item.label || key,
    status: item.status || "unknown",
    optional: Boolean(item.optional),
    reason: item.reason,
    command: item.command,
    missing: item.missing,
    remediation: item.remediation,
    authAction: item.authAction
  }));
  const isComingSoonSource = (id) => {
    const s = DATA.sources[id];
    const status = statuses[id];
    const setupInfo = setup[id];
    return id==="wechat" && (s.comingSoon || status?.status === "coming_soon" || setupInfo?.availability === "coming_soon");
  };
  const sourceReady = (id) => {
    if (isComingSoonSource(id)) return false;
    if (id === "email" && emailMode === "forwarding") {
      const summary = statuses.email?.configSummary || {};
      const setupInfo = setup.email || {};
      const sourceAddress = String(setupInfo.sourceAddress || summary.sourceAddress || "").trim().toLowerCase();
      const currentInput = normalizedEmailInput();
      return Boolean(currentInput && sourceAddress === currentInput && (setupInfo.forwardingAlias || summary.forwardingAlias) && (summary.verificationStatus || setupInfo.verificationStatus) === "verified");
    }
    const readiness = readinessRows(statuses[id]?.readiness);
    if (!readiness.length) return Boolean(conn[id]);
    return Boolean(conn[id]) && readiness.every(item => item.optional || item.status === "ready");
  };
  const sourceNeeds = (id) => readinessRows(statuses[id]?.readiness).some(item => item.status === "blocked");
  const sourceNeedsSetup = (id) => {
    if (id === "email" && emailMode === "forwarding") return !sourceReady(id);
    return sourceNeeds(id);
  };
  const larkReadReady = () => {
    const readiness = statuses.lark?.readiness || {};
    return readiness.im?.status === "ready" && readiness.calendar?.status === "ready";
  };
  const sourceStatusLabel = (id) => {
    if (isComingSoonSource(id)) return "Coming soon";
    if (id === "lark" && larkReadReady() && !sourceReady(id)) return "Read ready";
    if (sourceReady(id)) return "Ready";
    if (sourceNeedsSetup(id)) return "Needs setup";
    return conn[id] ? "Connected" : "Not connected";
  };
  const sourceStatusTone = (id) => {
    if (isComingSoonSource(id)) return "neutral";
    if (id === "lark" && larkReadReady()) return "accent";
    if (sourceReady(id)) return "accent";
    return "neutral";
  };
  const sourceAccountLabel = (id) => {
    if (id === "lark") {
      const summary = statuses.lark?.configSummary || {};
      if (summary.chatId) return `Local CLI · ${summary.cliPath || "lark-cli"} · ${summary.chatId}`;
      if (summary.profile) return `Local CLI · ${summary.cliPath || "lark-cli"} · profile ${summary.profile}`;
      if (summary.cliPath) return `Local CLI · ${summary.cliPath}`;
    }
    if (id === "rss") {
      const summary = statuses.rss?.configSummary || {};
      const feeds = summary.feeds || statuses.rss?.setup?.feeds || setup.rss?.feeds || [];
      if (summary.lastItem?.title) return `Latest · ${summary.lastItem.title}`;
      if (feeds.length) return `${summary.feedCount || feeds.length} feed · ${feeds[0].title || feeds[0].url}`;
    }
    return DATA.sources[id].account;
  };
  const selectedCopy = sourceCopy[selectedSource];
  const emailSummary = statuses.email?.configSummary || {};
  const emailLarkMailReadiness = statuses.email?.readiness?.larkMail || null;
  const emailLarkMailCommand = emailLarkMailReadiness ? emailLarkMailReadiness.command : `${emailSummary.larkMailCliPath || larkConfig.cliPath || "lark-cli"} mail --help`;
  const bridgeStatus = app.data.bridgeStatus;
  const bridgeLocalAutomation = bridgeStatus?.capabilities?.localAutomation || null;
  const localAutomationMode = bridgeLocalAutomation?.mode || "not_configured";
  const localAutomationWorker = bridgeLocalAutomation?.worker || {};
  const localAutomationQueue = bridgeLocalAutomation?.queue || {};
  const localAutomationBlockedCheck = bridgeLocalAutomation?.preflight?.checks?.find?.(check => check.status !== "ready" && check.id !== "allow_send");
  const localAutomationSendDisabledCheck = bridgeLocalAutomation?.preflight?.checks?.find?.(check => check.status !== "ready" && check.id === "allow_send");
  const localAutomationReason = localAutomationMode === "ready"
    ? localAutomationWorker.online
      ? `Local bridge worker is polling. Queue: ${localAutomationQueue.queuedCount || 0} queued, ${localAutomationQueue.runningCount || 0} running.`
      : "Local desktop automation is configured, but the local bridge worker is not polling. Run npm run bridge:local."
    : localAutomationBlockedCheck
      ? `${localAutomationBlockedCheck.label}: ${localAutomationBlockedCheck.remediation || "Not ready."}`
      : localAutomationSendDisabledCheck && localAutomationWorker.online
        ? "Local bridge can check target conversations. Real desktop sends are disabled until NERVA_LOCAL_RPA_ALLOW_SEND=1 is set."
      : localAutomationMode === "disabled"
        ? "Local desktop automation command is configured, but real desktop sends are disabled."
        : "Local desktop automation executor is not configured.";
  const larkSummary = statuses.lark?.configSummary || {};
  const larkImReadBlocked = statuses.lark?.readiness?.im?.status === "blocked";
  const larkImSendBlocked = statuses.lark?.readiness?.imSend?.status === "blocked";
  const larkCalendarReadBlocked = statuses.lark?.readiness?.calendar?.status === "blocked";
  const larkCalendarWriteBlocked = statuses.lark?.readiness?.calendarWrite?.status === "blocked";
  const larkLocalAutomation = bridgeLocalAutomation
    ? { ...statuses.lark?.readiness?.localAutomation, status: localAutomationMode === "ready" ? "ready" : "blocked", command: bridgeLocalAutomation.command, reason: localAutomationReason }
    : statuses.lark?.readiness?.localAutomation || null;
  const wechatLocalAutomation = bridgeLocalAutomation
    ? { ...statuses.wechat?.readiness?.localAutomation, status: localAutomationMode === "ready" ? "ready" : "blocked", command: bridgeLocalAutomation.command, reason: localAutomationReason }
    : statuses.wechat?.readiness?.localAutomation || null;
  const larkTopAuthSession = statuses.lark?.authSession;
  const larkConnectorNeedsAuth = larkImReadBlocked || larkImSendBlocked || larkCalendarReadBlocked || larkCalendarWriteBlocked;
  const larkPrimaryAuth = larkImReadBlocked
    ? { title:"IM read permission is missing", body:"Message sync needs Feishu approval. Nerva opens the Feishu authorization page and keeps waiting locally through lark-cli.", onClick:authorizeLarkImRead }
    : larkImSendBlocked
      ? { title:"IM send permission is missing", body:"Message replies need Feishu approval. Nerva opens the Feishu authorization page and keeps waiting locally through lark-cli.", onClick:authorizeLarkImSend }
    : larkCalendarReadBlocked
      ? { title:"Calendar read permission is missing", body:"Calendar agenda sync needs Feishu approval. Nerva opens the Feishu authorization page and keeps waiting locally through lark-cli.", onClick:authorizeLarkCalendarRead }
      : { title:"Calendar write permission is missing", body:"Reading is available, but creating or updating calendar events needs Feishu approval. Nerva opens the Feishu authorization page and keeps waiting locally through lark-cli.", onClick:authorizeLarkCalendarWrite };
  const rssSummary = statuses.rss?.configSummary || {};
  const rssFeeds = rssSummary.feeds || statuses.rss?.setup?.feeds || setup.rss?.feeds || [];
  const emailSourceAddress = String(setup.email?.sourceAddress || emailSummary.sourceAddress || "").trim().toLowerCase();
  const emailInputMatchesSetup = Boolean(normalizedEmailInput() && emailSourceAddress === normalizedEmailInput());
  const forwardingAlias = emailInputMatchesSetup ? (setup.email?.forwardingAlias || emailSummary.forwardingAlias) : "";
  const emailVerification = emailInputMatchesSetup ? (emailSummary.verificationStatus || setup.email?.verificationStatus || "not_started") : "not_started";
  const localAutomationLabel = (item) => {
    if (!item) return "Not checked";
    if (item.status !== "ready") return item.reason?.includes("disabled") ? "Disabled" : "Not configured";
    return localAutomationWorker.online ? "Worker online" : "Worker offline";
  };
  const localAutomationTone = (item) => {
    if (!item || item.status !== "ready") return "neutral";
    return "accent";
  };
  const qrImageSrc = (value) => {
    if (!value) return "";
    const malformedUrlData = value.match(/^data:image\/[^;]+;base64,(https?:\/\/.+)$/i);
    if (malformedUrlData) return malformedUrlData[1];
    return value.startsWith("data:image/") || /^https?:\/\//i.test(value) || value.startsWith("//") ? value : `data:image/png;base64,${value}`;
  };

  return (
    <div className="onboarding-root">
      {/* ── brand panel ── */}
      <div className={"onboarding-brand "+(introCompact?"is-collapsed":"")}>
        <div style={{position:"absolute",inset:0,background:"radial-gradient(120% 80% at 0% 0%, var(--accent-dim), transparent 55%)",pointerEvents:"none"}}></div>
        <div style={{position:"relative",display:"flex",justifyContent:introCompact?"center":"flex-start"}}>
          <Logo size={32} wordmark={!introCompact}/>
        </div>
        {!introAutoCollapsed && (
          <button aria-label={introCollapsed?"Expand intro panel":"Collapse intro panel"} onClick={()=>setIntroCollapsed(v=>!v)}
            className="icon-btn focusable sm onboarding-toggle"
            style={introCollapsed
              ? {position:"relative",zIndex:2}
              : {position:"absolute",top:16,right:14,zIndex:2}}>
            {introCollapsed ? <I.chevR/> : <I.chevL/>}
          </button>
        )}
        {!introCompact && (
          <>
          <div style={{position:"relative",maxWidth:400}} className="anim-up onboarding-intro-copy">
            <div className="t-eyebrow" style={{color:"var(--accent)",marginBottom:16}}>Agent-native inbox</div>
            <h1 style={{fontSize:34,fontWeight:600,letterSpacing:"-0.03em",lineHeight:1.12,marginBottom:18}}>
              Stop reading messages.<br/>Start making decisions.</h1>
            <p style={{fontSize:15,color:"var(--text-2)",lineHeight:1.6,marginBottom:28}}>
              Collect copied emails and feed items in one private inbox. Review their source, request a draft,
              or turn a message into a task.</p>
            <div className="col gap-3">
              {[["Forwarded email and configured RSS feeds","Other connectors require separate acceptance"],
                ["Drafts generated when requested","Review the text and send it in the original app"],
                ["Inbox tasks, snooze, and recorded activity","Undo restores inbox state, not external actions"]].map(([t,s])=>(
                <div key={t} className="row gap-3">
                  <span style={{width:26,height:26,borderRadius:"50%",background:"var(--accent-dim)",color:"var(--accent)",display:"grid",placeItems:"center",flex:"none"}}><I.check size={15}/></span>
                  <div><div style={{fontSize:13.5,fontWeight:550}}>{t}</div><div className="t-meta" style={{fontSize:12}}>{s}</div></div>
                </div>
              ))}
            </div>
          </div>
          <div style={{position:"relative"}} className="row gap-2 onboarding-profile-row">
            <Avatar person={DATA.people.maya} size={26}/>
            <span className="t-meta" style={{fontSize:12}}>Setting up your personal workspace</span>
          </div>
          </>
        )}
        {introCompact && <div style={{position:"relative",display:"grid",placeItems:"center",marginTop:8}}><Avatar person={DATA.people.maya} size={34}/></div>}
      </div>

      {/* ── setup panel ── */}
      <div className="scroll grow onboarding-scroll">
        <div className="onboarding-shell" style={{"--onboarding-max":introCompact?"1180px":"1040px"}}>
          <AccessUnlock app={app}/>
          {/* step 1 */}
          <div className="row gap-2" style={{marginBottom:8}}>
            <span className="mono" style={{fontSize:11,color:"var(--accent)",fontWeight:600}}>STEP 1</span>
            <span className="grow" style={{height:1,background:"var(--border-soft)"}}></span>
            <span className="mono" style={{fontSize:11,color:"var(--text-3)"}}>{count} connected</span>
            <IconBtn icon={app.theme==="dark"?I.sun:I.moon} onClick={app.toggleTheme} sm title="Toggle theme"/>
          </div>
          <h2 style={{fontSize:24,fontWeight:650,letterSpacing:"-0.02em",marginBottom:7}}>Bring Nerva your first signal</h2>
          <p className="t-dim" style={{fontSize:14,marginBottom:20,lineHeight:1.55}}>
            Start with the places where decisions already happen. Nerva reads first, drafts when useful, and asks before anything sensitive leaves your account.
          </p>

          <div className="onboarding-source-grid">
            {order.map((id,i)=>{
              const s = DATA.sources[id];
              const copy = sourceCopy[id];
              const selected = selectedSource === id;
              const isBusy = busy[id];
              const isComingSoon = isComingSoonSource(id);
              const ready = sourceReady(id);
              return (
                <button key={id} onClick={()=>{ setSelectedSource(id); setShowDiagnostics(false); }} className="focusable anim-up"
                  style={{animationDelay:(i*0.03)+"s",textAlign:"left",padding:"15px",borderRadius:"var(--r-md)",
                    border:"1px solid "+(selected?"var(--accent-line)":ready?"var(--border-soft)":"var(--border)"),
                    background:selected?"var(--accent-dim)":ready?"var(--card)":"var(--panel)",
                    boxShadow:selected?"var(--shadow-sm)":"none",transition:"all var(--t-fast)",opacity:isComingSoon?0.72:1}}>
                  <div className="row gap-2" style={{marginBottom:11}}>
                    <SourceBadge id={id} lg/>
                    <div className="grow" style={{minWidth:0}}>
                      <div className="row gap-2">
                        <span style={{fontSize:14,fontWeight:650}}>{copy.title}</span>
                        <Badge tone={sourceStatusTone(id)} icon={ready?I.check:isComingSoon?I.clock:I.plus}>{sourceStatusLabel(id)}</Badge>
                      </div>
                      <div className="wrap-ell t-meta" style={{marginTop:2}}>{ready || (id === "lark" && larkReadReady()) ? sourceAccountLabel(id) : copy.needs}</div>
                    </div>
                  </div>
                  <p style={{fontSize:13,color:"var(--text-2)",lineHeight:1.45,minHeight:38,marginBottom:12}}>{copy.promise}</p>
                  <div className="row gap-2" style={{fontSize:11.5,color:"var(--text-3)"}}>
                    <I.shield size={14}/>
                    <span className="clamp1">{copy.permission}</span>
                  </div>
                  <div className="row gap-2" style={{marginTop:13}}>
                    <span className={"btn btn-sm "+(selected?"btn-soft":"btn-default")} style={{pointerEvents:"none"}}>
                      {isBusy ? "Working..." : isComingSoon ? "Planned" : ready ? "Review setup" : copy.action}
                    </span>
                    {selected && <span className="t-meta" style={{fontSize:11}}>selected</span>}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="card anim-up" style={{padding:18,marginBottom:34}}>
            <div className="row gap-3" style={{alignItems:"flex-start",marginBottom:16}}>
              <SourceBadge id={selectedSource} lg/>
              <div className="grow">
                <div className="row gap-2" style={{marginBottom:3}}>
                  <h3 style={{fontSize:17,fontWeight:650,letterSpacing:"-0.015em"}}>{DATA.sources[selectedSource].label}</h3>
                  <Badge tone={sourceStatusTone(selectedSource)} icon={sourceReady(selectedSource)?I.check:isComingSoonSource(selectedSource)?I.clock:I.plus}>{sourceStatusLabel(selectedSource)}</Badge>
                </div>
                <p className="t-2" style={{fontSize:13,lineHeight:1.5}}>{selectedCopy.permission}</p>
              </div>
            </div>

            {selectedSource==="email" && (
              <div className="col gap-3">
                <div className="row gap-2" style={{padding:4,border:"1px solid var(--border-soft)",borderRadius:"var(--r-sm)",background:"var(--panel)"}}>
                  {[
                    ["forwarding","Forward to Nerva"],
                    ["lark_mail","Feishu Mail"],
                    ["imap_smtp","Advanced"]
                  ].map(([mode,label])=>(
                    <button key={mode} className={"btn btn-sm "+(emailMode===mode?"btn-soft":"btn-ghost")} onClick={()=>setEmailMode(mode)} style={{flex:1,justifyContent:"center"}}>
                      {label}
                    </button>
                  ))}
                </div>

                {emailMode==="forwarding" && (
                  <>
                    <label className="col gap-1" style={{fontSize:12,color:"var(--text-2)"}}>
                      Your mailbox
                      <input aria-label="Email account" value={emailConfig.account} onChange={e=>updateEmailConfig("account",e.target.value)}
                        placeholder="you@gmail.com"
                        style={{minWidth:0,height:38,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 11px",fontSize:14}}/>
                    </label>

                    <div style={{padding:"14px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                      <div className="row gap-2" style={{marginBottom:7}}>
                        <div style={{fontSize:14,fontWeight:650}}>Forward emails to Nerva</div>
                        <Badge tone={emailVerification==="verified"?"accent":"neutral"} icon={emailVerification==="verified"?I.check:I.clock}>
                          {emailVerification==="verified" ? "Active" : forwardingAlias ? "Waiting for test" : "Not started"}
                        </Badge>
                      </div>
                      <div className="t-meta" style={{lineHeight:1.5,marginBottom:12}}>
                        Nerva gives this mailbox a private address. Add it as a Gmail forwarding address, or create a Gmail filter that forwards only important mail.
                      </div>
                      {forwardingAlias ? (
                        <div className="row gap-2" style={{padding:"10px 12px",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",background:"var(--card)",marginBottom:12}}>
                          <span className="mono wrap-ell grow" style={{fontSize:13,color:"var(--accent)"}}>{forwardingAlias}</span>
                          <button className="btn btn-default btn-sm" onClick={()=>copyToClipboard(forwardingAlias)}>
                            <I.link size={13}/>Copy
                          </button>
                        </div>
                      ) : (
                        <div className="t-meta" style={{marginBottom:12}}>Click “Create forwarding address” below to generate a private Nerva address.</div>
                      )}
                      <div className="email-forwarding-steps">
                        {[
                          ["1","Add forwarding address","Gmail Settings → Forwarding and POP/IMAP → Add a forwarding address."],
                          ["2","Confirm with Nerva alias","Paste the Nerva address. Gmail will send a verification email."],
                          ["3","Forward a test mail","After Nerva receives it, this card changes to Forwarding active."]
                        ].map(([n,title,body])=>(
                          <div key={n} style={{padding:"10px",borderRadius:"var(--r-sm)",border:"1px solid var(--border-soft)",background:"var(--raised)"}}>
                            <div className="mono" style={{fontSize:11,color:"var(--accent)",marginBottom:5}}>STEP {n}</div>
                            <div style={{fontSize:12.5,fontWeight:650,marginBottom:4}}>{title}</div>
                            <div className="t-meta" style={{fontSize:11.5,lineHeight:1.4}}>{body}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {emailMode==="lark_mail" && (
                  <div style={{padding:"14px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                    <div className="row gap-2" style={{marginBottom:5}}>
                      <div style={{fontSize:14,fontWeight:650}}>Use Feishu Mail via lark-cli</div>
                      <Badge tone={emailLarkMailReadiness?.status === "ready" ? "accent" : emailLarkMailReadiness?.status === "blocked" ? "danger" : "neutral"} icon={emailLarkMailReadiness?.status === "ready" ? I.check : I.clock}>
                        {emailLarkMailReadiness?.status === "ready" ? "Ready" : emailLarkMailReadiness?.status === "blocked" ? "Needs auth" : "Not tested"}
                      </Badge>
                    </div>
                    <div className="t-meta" style={{lineHeight:1.5,marginBottom:12}}>
                      This path uses your authenticated local bridge. Nerva checks `lark-cli mail --help`, then syncs mail with `lark-cli mail +triage --format json`.
                    </div>
                    <input aria-label="lark-cli mail path" value={larkConfig.cliPath} onChange={e=>updateLarkConfig("cliPath",e.target.value)}
                      placeholder="lark-cli"
                      style={{minWidth:0,width:"100%",height:36,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--card)",color:"var(--text)",padding:"0 10px",fontSize:13}}/>
                    <input aria-label="Feishu Mail mailbox" value={emailConfig.larkMailMailbox} onChange={e=>updateEmailConfig("larkMailMailbox",e.target.value)}
                      placeholder="Mailbox, optional. Defaults to me"
                      style={{minWidth:0,width:"100%",height:36,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--card)",color:"var(--text)",padding:"0 10px",fontSize:13,marginTop:8}}/>
                    <div style={{marginTop:10,display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
                      <div style={{padding:"9px 10px",borderRadius:"var(--r-sm)",background:"var(--card)",border:"1px solid var(--border-soft)"}}>
                        <div className="t-meta" style={{fontSize:11}}>Feishu Mail status</div>
                        <div style={{fontSize:12.5,fontWeight:650,marginTop:2}}>
                          {emailLarkMailReadiness?.label || "Feishu Mail via lark-cli"}
                        </div>
                      </div>
                      <div style={{padding:"9px 10px",borderRadius:"var(--r-sm)",background:"var(--card)",border:"1px solid var(--border-soft)"}}>
                        <div className="t-meta" style={{fontSize:11}}>CLI path</div>
                        <div className="mono wrap-ell" style={{fontSize:12,marginTop:2}}>
                          {emailSummary.larkMailCliPath || larkConfig.cliPath || "lark-cli"}
                        </div>
                      </div>
                      <div style={{padding:"9px 10px",borderRadius:"var(--r-sm)",background:"var(--card)",border:"1px solid var(--border-soft)"}}>
                        <div className="t-meta" style={{fontSize:11}}>Mailbox</div>
                        <div className="mono wrap-ell" style={{fontSize:12,marginTop:2}}>
                          {emailSummary.larkMailMailbox || emailConfig.larkMailMailbox || "me"}
                        </div>
                      </div>
                    </div>
                    <div className="mono wrap-ell" style={{marginTop:8,fontSize:11.5,color:"var(--text-3)"}}>
                      {emailLarkMailCommand}
                    </div>
                    {emailLarkMailReadiness?.reason && (
                      <div className="t-meta" style={{marginTop:8,lineHeight:1.45,color:"#b45309"}}>
                        {emailLarkMailReadiness.reason}
                      </div>
                    )}
                    {emailLarkMailReadiness?.status === "blocked" && (
                      <button className="btn btn-default btn-sm" style={{marginTop:9}} disabled={busy.lark} onClick={authorizeLarkMailRead}>
                        Authorize Feishu Mail
                      </button>
                    )}
                  </div>
                )}

                {emailMode==="imap_smtp" && (
                  <div style={{padding:"12px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                    <div style={{fontSize:13,fontWeight:650,marginBottom:4}}>Advanced IMAP/SMTP fallback</div>
                    <div className="t-meta" style={{lineHeight:1.45}}>Use this only when forwarding is not possible. Gmail users usually need an app password for this path.</div>
                  </div>
                )}

                {setupNotice?.source === "email" && (
                  <div style={{display:"flex",gap:9,alignItems:"flex-start",padding:"10px 12px",borderRadius:"var(--r-sm)",
                    border:"1px solid "+(setupNotice.tone==="success"?"var(--accent-line)":setupNotice.tone==="warning"?"rgba(245,158,11,.28)":"var(--border-soft)"),
                    background:setupNotice.tone==="success"?"var(--accent-dim)":setupNotice.tone==="warning"?"rgba(245,158,11,.10)":"var(--panel)"}}>
                    {setupNotice.tone==="success" ? <I.check size={16} style={{color:"var(--accent)",flex:"none",marginTop:1}}/> : <I.info size={16} style={{color:setupNotice.tone==="warning"?"#b45309":"var(--text-3)",flex:"none",marginTop:1}}/>}
                    <div>
                      <div style={{fontSize:13,fontWeight:650,marginBottom:2}}>{setupNotice.title}</div>
                      <div className="t-meta" style={{lineHeight:1.45,color:setupNotice.tone==="warning"?"#b45309":"var(--text-3)"}}>{setupNotice.body}</div>
                    </div>
                  </div>
                )}
                <details open={emailMode==="imap_smtp"} style={{border:"1px solid var(--border-soft)",borderRadius:"var(--r-sm)",padding:"10px 12px"}}>
                  <summary className="row gap-2" style={{cursor:"pointer",fontSize:13,fontWeight:600}}>
                    <I.settings size={14}/>Advanced IMAP / SMTP settings
                  </summary>
                  <label className="col gap-1" style={{fontSize:12,color:"var(--text-2)",marginTop:12}}>
                    Optional test fixture
                    <input aria-label="Email fixture URL" value={emailConfig.fixtureUrl} onChange={e=>updateEmailConfig("fixtureUrl",e.target.value)}
                      placeholder="https://example.com/messages.json"
                      style={{minWidth:0,height:34,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:13}}/>
                  </label>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 90px",gap:9,marginTop:12}}>
                    <input aria-label="IMAP host" value={emailConfig.imapHost} onChange={e=>updateEmailConfig("imapHost",e.target.value)}
                      placeholder="IMAP host, e.g. imap.gmail.com"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="IMAP port" value={emailConfig.imapPort} onChange={e=>updateEmailConfig("imapPort",e.target.value)}
                      placeholder="993"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="IMAP user" value={emailConfig.imapUser} onChange={e=>updateEmailConfig("imapUser",e.target.value)}
                      placeholder="IMAP user"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="IMAP password" value={emailConfig.imapPassword} onChange={e=>updateEmailConfig("imapPassword",e.target.value)}
                      placeholder="Password" type="password"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="SMTP host" value={emailConfig.smtpHost} onChange={e=>updateEmailConfig("smtpHost",e.target.value)}
                      placeholder="SMTP host, e.g. smtp.gmail.com"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="SMTP port" value={emailConfig.smtpPort} onChange={e=>updateEmailConfig("smtpPort",e.target.value)}
                      placeholder="587"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="SMTP user" value={emailConfig.smtpUser} onChange={e=>updateEmailConfig("smtpUser",e.target.value)}
                      placeholder="SMTP user"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="SMTP password" value={emailConfig.smtpPassword} onChange={e=>updateEmailConfig("smtpPassword",e.target.value)}
                      placeholder="Password" type="password"
                      style={{minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <input aria-label="SMTP from" value={emailConfig.smtpFrom} onChange={e=>updateEmailConfig("smtpFrom",e.target.value)}
                      placeholder="From address"
                      style={{gridColumn:"1 / -1",minWidth:0,height:32,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:12}}/>
                    <div className="row gap-3" style={{gridColumn:"1 / -1",fontSize:11.5,color:"var(--text-2)",minHeight:28}}>
                      <label className="row gap-1"><input type="checkbox" checked={emailConfig.imapSecure} onChange={e=>updateEmailConfig("imapSecure",e.target.checked)}/> IMAP TLS</label>
                      <label className="row gap-1"><input type="checkbox" checked={emailConfig.smtpSecure} onChange={e=>updateEmailConfig("smtpSecure",e.target.checked)}/> SMTP TLS</label>
                      <label className="row gap-1"><input type="checkbox" checked={emailConfig.smtpStartTls} onChange={e=>updateEmailConfig("smtpStartTls",e.target.checked)}/> SMTP STARTTLS</label>
                    </div>
                  </div>
                </details>
              </div>
            )}

            {selectedSource==="lark" && (
              <div className="col gap-3">
                <div style={{padding:"11px 12px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                  <div style={{fontSize:13,fontWeight:600,marginBottom:3}}>Runs from this machine</div>
                  <div className="t-meta" style={{lineHeight:1.45}}>Nerva asks the local bridge to run your authenticated lark-cli. No inbound port is required.</div>
                </div>
                <div style={{padding:"10px 12px",borderRadius:"var(--r-sm)",background:"var(--accent-dim)",border:"1px solid var(--accent-line)"}}>
                  <div className="row gap-2" style={{marginBottom:4}}>
                    <div style={{fontSize:13,fontWeight:650}}>Current bridge command</div>
                    <Badge tone={sourceReady("lark") || larkReadReady() ? "accent" : "neutral"} icon={sourceReady("lark") || larkReadReady() ? I.check : I.clock}>
                      {sourceReady("lark") ? "Ready" : larkReadReady() ? "Write scope needed" : "Needs test"}
                    </Badge>
                  </div>
                  <div className="mono wrap-ell" style={{fontSize:11.5,color:"var(--text-2)"}}>
                    {larkSummary.cliPath || larkConfig.cliPath || "lark-cli"}
                    {larkSummary.profile ? ` --profile ${larkSummary.profile}` : ""}
                  </div>
                  {larkSummary.chatId && <div className="t-meta wrap-ell" style={{marginTop:4}}>Chat sync target: {larkSummary.chatId}</div>}
                </div>
                <div style={{padding:"10px 12px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                  <div className="row gap-2" style={{marginBottom:4}}>
                    <div style={{fontSize:13,fontWeight:650}}>Local app fallback</div>
                    <Badge tone={localAutomationTone(larkLocalAutomation)} icon={larkLocalAutomation?.status === "ready" ? I.check : I.clock}>
                      {localAutomationLabel(larkLocalAutomation)}
                    </Badge>
                  </div>
                  <div className="t-meta" style={{lineHeight:1.45}}>
                    {larkLocalAutomation?.reason || "Nerva can fall back to local desktop automation for Feishu/Lark targets blocked by OpenAPI."}
                  </div>
                  {larkLocalAutomation?.command && <div className="mono wrap-ell" style={{fontSize:11.5,color:"var(--text-2)",marginTop:5}}>{larkLocalAutomation.command}</div>}
                </div>
                {larkConnectorNeedsAuth && (
                  <div style={{display:"flex",gap:10,alignItems:"flex-start",padding:"11px 12px",borderRadius:"var(--r-sm)",background:"rgba(245,158,11,.10)",border:"1px solid rgba(245,158,11,.28)"}}>
                    <I.alert size={17} style={{flex:"none",marginTop:1,color:"#b45309"}}/>
                    <div style={{minWidth:0,flex:1}}>
                      <div style={{fontSize:13,fontWeight:650,marginBottom:3,color:"#92400e"}}>{larkPrimaryAuth.title}</div>
                      <div className="t-meta" style={{lineHeight:1.45,color:"#b45309"}}>
                        {larkPrimaryAuth.body}
                      </div>
                      <button className="btn btn-default btn-sm" style={{marginTop:9}} disabled={busy.lark} onClick={larkPrimaryAuth.onClick}>
                        Authorize in Feishu
                      </button>
                    </div>
                  </div>
                )}
                {larkTopAuthSession && (
                  <div style={{display:"flex",gap:10,alignItems:"flex-start",padding:"10px 12px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                    <I.clock size={17} style={{flex:"none",marginTop:1,color:larkTopAuthSession.status==="completed"?"var(--accent)":larkTopAuthSession.status==="failed"?"var(--risk-high)":"#b45309"}}/>
                    <div style={{minWidth:0,flex:1}}>
                      <div className="row gap-2" style={{marginBottom:3}}>
                        <div style={{fontSize:13,fontWeight:650}}>Feishu authorization status</div>
                        <Badge tone={larkTopAuthSession.status==="completed"?"accent":larkTopAuthSession.status==="failed"?"danger":"neutral"} icon={larkTopAuthSession.status==="completed"?I.check:I.clock}>
                          {larkTopAuthSession.status === "completed" ? "Completed" : larkTopAuthSession.status === "failed" ? "Failed" : "Pending"}
                        </Badge>
                      </div>
                      <div className="t-meta" style={{lineHeight:1.45}}>
                        {larkTopAuthSession.status === "completed"
                          ? "Authorization finished. Run Test or Sync again to refresh readiness."
                          : larkTopAuthSession.status === "failed"
                            ? larkTopAuthSession.error || "Authorization failed. Start Feishu authorization again."
                            : "Complete the Feishu browser approval; Nerva is watching for the local lark-cli result."}
                      </div>
                      {larkTopAuthSession?.verificationUrl && larkTopAuthSession?.status === "pending" && (
                        <a href={larkTopAuthSession.verificationUrl} target="_blank" rel="noreferrer" style={{display:"inline-flex",marginTop:5,color:"var(--accent)",fontSize:12.5,fontWeight:650}}>Open authorization page</a>
                      )}
                    </div>
                  </div>
                )}
                <div style={{display:"grid",gridTemplateColumns:"1fr 120px",gap:10}}>
                  <input aria-label="lark-cli path" value={larkConfig.cliPath} onChange={e=>updateLarkConfig("cliPath",e.target.value)}
                    placeholder="lark-cli"
                    style={{minWidth:0,height:34,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:13}}/>
                  <input aria-label="Lark profile" value={larkConfig.profile} onChange={e=>updateLarkConfig("profile",e.target.value)}
                    placeholder="profile"
                    style={{minWidth:0,height:34,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:13}}/>
                  <input aria-label="Lark chat ID" value={larkConfig.chatId} onChange={e=>updateLarkConfig("chatId",e.target.value)}
                    placeholder="Optional chat id for a specific workspace thread"
                    style={{gridColumn:"1 / -1",minWidth:0,height:34,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:13}}/>
                </div>
              </div>
            )}

            {selectedSource==="rss" && (
              <div className="col gap-3">
                <div style={{padding:"12px",borderRadius:"var(--r-sm)",border:"1px solid var(--border-soft)",background:"var(--panel)"}}>
                  <div className="row gap-2" style={{marginBottom:5}}>
                    <div style={{fontSize:13,fontWeight:650}}>Configured feed</div>
                    <Badge tone={rssFeeds.length ? "accent" : "neutral"} icon={rssFeeds.length ? I.check : I.plus}>
                      {rssFeeds.length ? `${rssFeeds.length} feed` : "Not configured"}
                    </Badge>
                  </div>
                  <div className="t-meta wrap-ell" style={{lineHeight:1.45}}>
                    {rssFeeds[0]?.title || "No feed title yet"}{rssFeeds[0]?.url ? ` · ${rssFeeds[0].url}` : ""}
                  </div>
                  {rssSummary.lastItem?.title && (
                    <div className="t-meta wrap-ell" style={{lineHeight:1.45,marginTop:5}}>
                      Latest item: <span style={{color:"var(--text-2)"}}>{rssSummary.lastItem.title}</span>
                    </div>
                  )}
                </div>
                <label className="col gap-1" style={{fontSize:12,color:"var(--text-2)"}}>
                  Feed URL
                  <input aria-label="RSS feed URL" value={rssConfig.feedUrl} onChange={e=>updateRssConfig("feedUrl",e.target.value)}
                    placeholder="http://x.imwsl.com/rss.xml"
                    style={{minWidth:0,width:"100%",height:34,borderRadius:"var(--r-sm)",border:"1px solid var(--border)",background:"var(--panel)",color:"var(--text)",padding:"0 10px",fontSize:13}}/>
                </label>
                <div className="t-meta">Paste multiple feeds separated by spaces. RSS stays read-only in V1.</div>
                {setupNotice?.source === "rss" && (
                  <div style={{display:"flex",gap:9,alignItems:"flex-start",padding:"10px 12px",borderRadius:"var(--r-sm)",
                    border:"1px solid var(--accent-line)",background:"var(--accent-dim)"}}>
                    <I.check size={16} style={{color:"var(--accent)",flex:"none",marginTop:1}}/>
                    <div>
                      <div style={{fontSize:13,fontWeight:650,marginBottom:2}}>{setupNotice.title}</div>
                      <div className="t-meta" style={{lineHeight:1.45}}>{setupNotice.body}</div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedSource==="wechat" && (
              <div className="col gap-3">
                <div style={{display:"flex",gap:10,alignItems:"flex-start",padding:"12px",borderRadius:"var(--r-sm)",border:"1px solid var(--border-soft)",background:"var(--panel)"}}>
                  <I.clock size={17} style={{flex:"none",marginTop:1,color:"var(--text-3)"}}/>
                  <div>
                    <div style={{fontSize:13,fontWeight:650,marginBottom:3}}>WeChat is intentionally paused</div>
                    <div className="t-meta" style={{lineHeight:1.45}}>The managed WTAPI/ChuAPI path is paused; V1 fallback work is moving through local desktop automation so WeChat can use the signed-in client when provider APIs are incomplete.</div>
                  </div>
                </div>
                <div style={{padding:"10px 12px",borderRadius:"var(--r-sm)",background:"var(--panel)",border:"1px solid var(--border-soft)"}}>
                  <div className="row gap-2" style={{marginBottom:4}}>
                    <div style={{fontSize:13,fontWeight:650}}>Local WeChat fallback</div>
                    <Badge tone={localAutomationTone(wechatLocalAutomation)} icon={wechatLocalAutomation?.status === "ready" ? I.check : I.clock}>
                      {localAutomationLabel(wechatLocalAutomation)}
                    </Badge>
                  </div>
                  <div className="t-meta" style={{lineHeight:1.45}}>
                    {wechatLocalAutomation?.reason || "Nerva will use local desktop automation for approval-gated WeChat sends when this connector is re-enabled."}
                  </div>
                  {wechatLocalAutomation?.command && <div className="mono wrap-ell" style={{fontSize:11.5,color:"var(--text-2)",marginTop:5}}>{wechatLocalAutomation.command}</div>}
                </div>
              </div>
            )}

            <div className="row gap-2" style={{marginTop:16}}>
              <button className="btn btn-primary" disabled={busy[selectedSource] || isComingSoonSource(selectedSource)} onClick={()=>connectSource(selectedSource)}>
                {busy[selectedSource] ? "Working..." :
                  isComingSoonSource(selectedSource) ? "Coming soon" :
                  selectedSource==="email" && emailMode==="forwarding" ? (forwardingAlias ? "Refresh forwarding setup" : "Create forwarding address") :
                  selectedSource==="email" && emailMode==="lark_mail" ? "Use lark-cli mail" :
                  selectedSource==="email" && emailMode==="imap_smtp" ? "Save advanced settings" :
                  sourceReady(selectedSource) ? "Save setup" : selectedCopy.action}
              </button>
              <button className="btn btn-ghost" onClick={()=>setShowDiagnostics(v=>!v)}>
                <I.settings size={14}/>{showDiagnostics ? "Hide diagnostics" : "Diagnostics"}
              </button>
              {selectedSource==="rss" && (
                <button className="btn btn-soft" disabled={busy.rss} onClick={()=>syncSource("rss")}>
                  <I.refresh size={14}/>Sync now
                </button>
              )}
              {selectedSource==="lark" && larkConnectorNeedsAuth && (
                <button className="btn btn-soft" disabled={busy.lark} onClick={larkPrimaryAuth.onClick}>
                  Authorize in Feishu
                </button>
              )}
              <span className="t-meta" style={{fontSize:12}}>
                {selectedSource === "lark" && larkReadReady() && !sourceReady("lark")
                  ? "Feishu/Lark reading is ready; Calendar create/update needs OAuth scope before writes."
                  : sourceReady(selectedSource) ? selectedCopy.ready : selectedCopy.needs}
              </span>
            </div>

            {selectedSource==="lark" && pendingSyncAuthAction && (
              <div style={{display:"flex",gap:10,alignItems:"flex-start",padding:"12px",borderRadius:"var(--r-sm)",border:"1px solid rgba(245,158,11,.28)",background:"rgba(245,158,11,.10)",marginTop:14}}>
                <I.info size={17} style={{flex:"none",marginTop:1,color:"#b45309"}}/>
                <div style={{minWidth:0,flex:1}}>
                  <div style={{fontSize:13,fontWeight:650,color:"#92400e",marginBottom:3}}>Sync authorization needed</div>
                  <div className="t-meta" style={{lineHeight:1.45,color:"#92400e"}}>
                    {pendingSyncAuthStatus === "pending"
                      ? "Complete approval in Feishu, then run Sync again."
                      : pendingSyncAuthStatus === "failed"
                        ? "Authorization failed. Open Feishu authorization again."
                        : pendingSyncAuthStatus === "opening"
                          ? "Opening Feishu authorization..."
                          : "Nerva could not sync because Feishu scope is missing."}
                  </div>
                  <div className="row gap-1" style={{marginTop:9}}>
                    <button className="btn btn-default btn-sm" disabled={busy.lark || pendingSyncAuthStatus === "opening"} onClick={authorizePendingSync}>
                      {pendingSyncAuthStatus === "opening" ? "Opening..." : "Authorize sync in Feishu"}
                    </button>
                    <button className="btn btn-ghost btn-sm" disabled={busy.lark} onClick={()=>{ setPendingSyncAuthAction(null); setPendingSyncAuthStatus("needed"); }}>
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showDiagnostics && (() => {
              const id = selectedSource;
              const status = statuses[id];
              const setupInfo = setup[id];
              const testInfo = testResults[id];
              const detail = connectorDetail(id, status, setupInfo, testInfo);
              const readiness = readinessRows(status?.readiness);
              const recentRuns = Array.isArray(status?.recentRuns) ? status.recentRuns.slice(0, 3) : [];
              const isBusy = busy[id];
              const isComingSoon = isComingSoonSource(id);
              const larkImReadBlocked = id === "lark" && status?.readiness?.im?.status === "blocked";
              const larkImSendBlocked = id === "lark" && status?.readiness?.imSend?.status === "blocked";
              const larkCalendarReadBlocked = id === "lark" && status?.readiness?.calendar?.status === "blocked";
              const larkCalendarWriteBlocked = id === "lark" && status?.readiness?.calendarWrite?.status === "blocked";
              const larkAuthSession = status?.authSession;
              return (
                <div style={{marginTop:16,paddingTop:14,borderTop:"1px solid var(--border-soft)"}}>
                  <div className="row gap-2" style={{marginBottom:10}}>
                    <span className="t-eyebrow">Diagnostics</span>
                    <span className="grow" style={{height:1,background:"var(--border-soft)"}}></span>
                    <span className="mono" style={{fontSize:11,color:"var(--text-3)"}}>{status?.cursor || "no cursor"}</span>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10,fontSize:11.5,color:"var(--text-2)"}}>
                    <div>Status: <span className="mono">{status?.status || "unknown"}</span></div>
                    <div>Last sync: <span className="mono">{status?.lastSyncStatus || "idle"}</span></div>
                    <div>Setup: <span className="mono">{(setupInfo || status?.setup)?.setupType || "not loaded"}</span></div>
                    <div className="wrap-ell">Detail: {detail || "No details yet"}</div>
                  </div>
                  {readiness.length > 0 && (
                    <div style={{display:"grid",gap:7,marginBottom:12}}>
                      {readiness.map(item => {
                        const ready = item.status === "ready";
                        const blocked = item.status === "blocked";
                        const hint = item.missing?.length ? `Missing ${item.missing.join(", ")}` : item.reason;
                        return (
                          <div key={item.key} style={{display:"grid",gridTemplateColumns:"auto 1fr",gap:8,alignItems:"start",fontSize:11,lineHeight:1.35}}>
                            <span className="mono" style={{height:19,padding:"2px 7px",borderRadius:999,border:"1px solid var(--border)",color:ready?"var(--accent)":blocked?"#b45309":"var(--text-3)",background:ready?"var(--accent-dim)":blocked?"rgba(245,158,11,.10)":"var(--panel)"}}>
                              {ready ? "ready" : blocked ? "blocked" : "unknown"}
                            </span>
                            <div style={{minWidth:0}}>
                              <div className="wrap-ell" style={{fontWeight:600,color:"var(--text)"}}>{item.label}</div>
                              {hint && <div className="wrap-ell t-meta">{hint}</div>}
                              {item.remediation && <div className="wrap-ell" style={{color:blocked?"#b45309":"var(--text-3)",marginTop:1}}>{item.remediation}</div>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {recentRuns.length > 0 && (
                    <div style={{display:"grid",gap:6,marginBottom:12}}>
                      <div className="t-eyebrow" style={{fontSize:10.5}}>Recent connector runs</div>
                      {recentRuns.map(run => (
                        <div key={run.id} style={{display:"grid",gridTemplateColumns:"auto 1fr auto",gap:8,alignItems:"center",fontSize:11,lineHeight:1.35,padding:"7px 8px",border:"1px solid var(--border-soft)",borderRadius:8,background:"var(--panel)"}}>
                          <span className="mono" style={{height:19,padding:"2px 7px",borderRadius:999,border:"1px solid var(--border)",color:run.status==="failed"?"var(--risk-high)":run.status==="succeeded"?"var(--accent)":"var(--text-3)",background:run.status==="failed"?"rgba(239,68,68,.08)":run.status==="succeeded"?"var(--accent-dim)":"var(--card)"}}>
                            {run.status}
                          </span>
                          <div style={{minWidth:0}}>
                            <div className="wrap-ell" style={{fontWeight:600,color:"var(--text)"}}>{run.id}</div>
                            <div className="wrap-ell t-meta">
                              <span className="mono">{run.cursorBefore || "none"}</span> {"->"} <span className="mono">{run.cursorAfter || "none"}</span>
                              {run.error ? ` · ${run.error}` : ""}
                            </div>
                          </div>
                          <span className="mono" style={{fontSize:11,color:"var(--text-2)"}}>{run.itemCount ?? 0} item{run.itemCount===1?"":"s"}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {larkAuthSession && (
                    <div style={{display:"grid",gridTemplateColumns:"auto 1fr",gap:8,alignItems:"start",padding:"9px 10px",border:"1px solid var(--border-soft)",borderRadius:8,background:"var(--panel)",marginBottom:12,fontSize:11.5,lineHeight:1.4}}>
                      <span className="mono" style={{height:20,padding:"2px 7px",borderRadius:999,border:"1px solid var(--border)",color:larkAuthSession.status==="completed"?"var(--accent)":larkAuthSession.status==="failed"?"var(--risk-high)":"#b45309",background:larkAuthSession.status==="completed"?"var(--accent-dim)":larkAuthSession.status==="failed"?"rgba(239,68,68,.08)":"rgba(245,158,11,.10)"}}>
                        {larkAuthSession.status}
                      </span>
                      <div style={{minWidth:0}}>
                        <div style={{fontWeight:650,color:"var(--text)"}}>
                          {larkAuthSession.status === "completed" ? "Authorization completed" : larkAuthSession.status === "failed" ? "Authorization failed" : "Authorization pending"}
                        </div>
                        <div className="wrap-ell t-meta">
                          {larkAuthSession.status === "pending"
                            ? "Feishu is waiting for browser approval; refresh after completing it."
                            : larkAuthSession.error || "Re-run Diagnostics to re-check Calendar write readiness."}
                        </div>
                        {larkAuthSession.verificationUrl && larkAuthSession.status === "pending" && (
                          <a href={larkAuthSession.verificationUrl} target="_blank" rel="noreferrer" style={{display:"inline-flex",marginTop:4,color:"var(--accent)",fontWeight:650}}>Open authorization page</a>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="row gap-1">
                    <button className="btn btn-default btn-sm" disabled={isBusy || isComingSoon} onClick={()=>testSource(id)}>Run test</button>
                    <button className="btn btn-soft btn-sm" disabled={isBusy || isComingSoon} onClick={()=>syncSource(id)}>Sync now</button>
                    {larkImReadBlocked && <button className="btn btn-default btn-sm" disabled={isBusy || isComingSoon} onClick={authorizeLarkImRead}>Authorize IM read</button>}
                    {!larkImReadBlocked && larkImSendBlocked && <button className="btn btn-default btn-sm" disabled={isBusy || isComingSoon} onClick={authorizeLarkImSend}>Authorize IM send</button>}
                    {!larkImReadBlocked && !larkImSendBlocked && larkCalendarReadBlocked && <button className="btn btn-default btn-sm" disabled={isBusy || isComingSoon} onClick={authorizeLarkCalendarRead}>Authorize Calendar read</button>}
                    {!larkImReadBlocked && !larkImSendBlocked && !larkCalendarReadBlocked && larkCalendarWriteBlocked && <button className="btn btn-default btn-sm" disabled={isBusy || isComingSoon} onClick={authorizeLarkCalendarWrite}>Authorize Calendar write</button>}
                    {larkAuthSession && <button className="btn btn-ghost btn-sm" disabled={isBusy || isComingSoon} onClick={()=>refreshConnectorAuthorizationStatus(id)}>Refresh authorization status</button>}
                    {id==="lark" && <button className="btn btn-ghost btn-sm" disabled={isBusy || isComingSoon} onClick={()=>syncSource(id, { kind:"calendar", strict:true })}>Sync Calendar</button>}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* step 2 */}
          <div className="row gap-2" style={{marginBottom:6}}>
            <span className="mono" style={{fontSize:11,color:"var(--accent)",fontWeight:600}}>STEP 2</span>
            <span className="grow" style={{height:1,background:"var(--border-soft)"}}></span>
          </div>
          <h2 style={{fontSize:20,fontWeight:600,letterSpacing:"-0.02em",marginBottom:5}}>Review release controls</h2>
          <p className="t-dim" style={{fontSize:13,marginBottom:18}}>Autonomy presets are not configurable here. Server-side release controls govern external actions; this screen does not grant permission to send.</p>

          <div className="col gap-2" style={{marginBottom:34}}>
            {DATA.automationLevels.map(l=>{
              const on = false;
              return (
                <button key={l.id} disabled title="Preset configuration is not available in this release" className="focusable"
                  style={{textAlign:"left",padding:"13px 15px",borderRadius:"var(--r-md)",display:"flex",gap:12,alignItems:"center",
                    border:"1px solid "+(on?"var(--accent)":"var(--border)"),background:on?"var(--accent-dim)":"var(--card)",transition:"all var(--t-fast)"}}>
                  <span style={{width:17,height:17,borderRadius:"50%",border:"1.5px solid "+(on?"var(--accent)":"var(--border-strong)"),background:on?"var(--accent)":"transparent",display:"grid",placeItems:"center",flex:"none"}}>
                    {on&&<span style={{width:7,height:7,borderRadius:"50%",background:"var(--on-accent)"}}></span>}</span>
                  <div className="grow"><div style={{fontSize:13.5,fontWeight:600,color:on?"var(--accent)":"var(--text)"}}>{l.label}</div>
                    <div style={{fontSize:12,color:"var(--text-2)"}}>{l.desc}</div></div>
                </button>
              );
            })}
          </div>

          <div className="row gap-3" style={{paddingBottom:20}}>
            <Btn variant="primary" size="lg" iconR={I.arrowR} onClick={enter}>
              Enter Nerva Inbox</Btn>
            <span className="t-meta" style={{fontSize:12}}>{connectorLoadError || `${count} connector${count!==1?"s":""} reported connected. Review status before syncing.`}</span>
          </div>
        </div>
      </div>
    </div>
  );
}



/* ===========================================================================
   Nerva Inbox — Priority Inbox page + MessageCard  → window
   =========================================================================== */

function ActionPill({ group }) {
  const map = {
    decide:  { t:"Needs your decision", c:"var(--accent)",  Ico:I.bolt },
    confirm: { t:"Review message", c:"var(--info)", Ico:I.checks },
    handled: { t:"Handled", c:"var(--text-3)", Ico:I.check },
    updates: { t:"For your awareness", c:"var(--text-3)", Ico:I.info },
    later:   { t:"Saved for later", c:"var(--text-3)", Ico:I.clock },
    noise:   { t:"Archived", c:"var(--text-3)", Ico:I.archive },
  };
  const m = map[group]; if(!m) return null;
  return <span className="row gap-1" style={{fontSize:11.5,fontWeight:550,color:m.c,fontFamily:"var(--font-mono)",letterSpacing:".01em"}}><m.Ico size={13}/>{m.t}</span>;
}

function larkMessageSectionId(m) {
  const context = m.connectorContext || {};
  if (context.senderType && context.senderType !== "user") return "system";
  if (context.chatType === "p2p") return "direct";
  if (context.chatType === "group") return "group";
  return "group";
}

function larkDecisionSections(list) {
  const larkItems = list.filter(m => m.source === "lark");
  if (!larkItems.length) return null;
  const others = list.filter(m => m.source !== "lark");
  const sections = [
    { id:"direct", label:"Direct messages", hint:"One-to-one asks and replies", items:[] },
    { id:"group", label:"Group chats", hint:"Workspace threads and group context", items:[] },
    { id:"system", label:"Bots / system", hint:"Bot or system notices that survived filtering", items:[] }
  ];
  larkItems.forEach(item => {
    const section = sections.find(s => s.id === larkMessageSectionId(item)) || sections[1];
    section.items.push(item);
  });
  return { sections: sections.filter(section => section.items.length), others };
}

function messageSenderLabel(message) {
  return message.connectorContext?.sender || message.from?.name || DATA.sources[message.source]?.label || "Source message";
}

function MessageCard({ m, app, idx }) {
  const state = app.data.msgState[m.id] || {};
  const onOpen = () => app.nav("detail", { id:m.id });
  const sender = m.from;
  const isAction = m.group==="decide" || m.group==="confirm";
  const quickConfirm = (e) => {
    e.stopPropagation();
    app.nav(m.source === "rss" || m.connectorContext?.eventId ? "detail" : "draft", { id:m.id });
  };
  const quickDecide = (e) => { e.stopPropagation(); onOpen(); };
  const quickIgnore = (e) => {
    e.stopPropagation();
    app.ignoreMsg(m);
  };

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
            <span className="wrap-ell" style={{fontSize:13.5,fontWeight:550}}>{messageSenderLabel(m)}</span>
            {m.channel && <span className="mono wrap-ell" style={{fontSize:11,color:"var(--text-3)"}}>{m.channel}</span>}
            {!state.read && m.unread && <span className="dot" style={{background:"var(--accent)"}}></span>}
          </div>
          <div className="wrap-ell" style={{fontSize:11.5,color:"var(--text-3)"}}>{sender?.role || DATA.sources[m.source]?.label || "Source message"}</div>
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
                <Btn variant="primary" size="sm" icon={I.pen} onClick={quickConfirm}>Review</Btn>
              </div>
            )
          ) : (
            <div className="row gap-2" style={{flex:"none"}}>
              <Btn variant="ghost" size="sm" onClick={quickIgnore}>Ignore / read</Btn>
              <Btn variant="soft" size="sm" iconR={I.arrowR} onClick={quickDecide}>Decide</Btn>
            </div>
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
  const total = app.data.messages.length;
  const rssCount = app.data.messages.filter(m=>m.source==="rss").length;
  return (
    <div className="card anim-up" style={{padding:"14px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:14,
      background:"linear-gradient(100deg, var(--accent-dim), transparent 70%)",borderColor:"var(--accent-line)"}}>
      <AgentMark size={36} glow/>
      <div className="grow">
        {app.data.inboxLoading && !total ? <Thinking label="Loading live inbox"/> : (
          <div className="anim-in">
            <div style={{fontSize:13.5,fontWeight:550}}>Live connector summary</div>
            <div style={{fontSize:12.5,color:"var(--text-2)",marginTop:2}}>
              {total} live inbox items · {rssCount} from RSS ·
              <span style={{color:"var(--accent)",fontWeight:550}}> {app.counts.decide} need your decision</span>.
            </div>
          </div>
        )}
      </div>
      <div className="row gap-2" style={{flex:"none"}}>
        <div className="mono" style={{fontSize:11,color:"var(--text-3)",textAlign:"right"}}>
          <div style={{color:"var(--text-2)",fontWeight:600,fontSize:16}}>{app.counts.tasksOpen}</div>
          open tasks
        </div>
      </div>
    </div>
  );
}

function PageInbox({ app }) {
  const filter = app.inboxFilter;
  const [collapsedSections, setCollapsedSections] = React.useState({});
  const visibleGroups = filter ? DATA.groups.filter(g=>g.id===filter) : DATA.groups;
  const msgs = (gid) => app.data.messages.filter(m=>m.group===gid && !app.data.removed[m.id]);
  const hasMessages = visibleGroups.some(g => msgs(g.id).length > 0);
  const nextSyncLabel = formatNextAutoSync(app.autoSyncStatus);
  const isCollapsed = (id) => Boolean(collapsedSections[id]);
  const toggleCollapsed = (id) => setCollapsedSections(state => ({ ...state, [id]: !state[id] }));

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Priority Inbox" sub="Live connector state · RSS items come from configured feeds">
        <div className="seg" style={{flex:"none"}}>
          <button className={!filter?"on":""} onClick={()=>app.setInboxFilter(null)}>All</button>
          <button className={filter==="decide"?"on":""} onClick={()=>app.setInboxFilter("decide")}>Decisions</button>
          <button className={filter==="confirm"?"on":""} onClick={()=>app.setInboxFilter("confirm")}>To confirm</button>
        </div>
        <IconBtn icon={I.search} onClick={()=>app.setPalette(true)}/>
        <IconBtn icon={I.refresh} onClick={app.refreshInbox} title="Refresh inbox"/>
        <div className="col" style={{alignItems:"flex-end",gap:2}}>
          <Btn variant="default" icon={I.refresh} onClick={app.syncConnectedSources}>Sync connected sources</Btn>
          <span className="t-meta" style={{fontSize:10.5}}>Next sync: {nextSyncLabel}</span>
        </div>
        <Btn variant="default" icon={I.pen} disabled title="New messages are not supported. Open an inbox item to draft a reply.">Compose unavailable</Btn>
      </Topbar>

      <div className="inbox-scroll scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:760,margin:"0 auto"}}>
          {!filter && <TriageBanner app={app}/>}

          {app.data.loadErrors?.inbox && <div role="alert" className="card" style={{padding:14,marginBottom:14,color:"var(--risk-high)"}}>Inbox could not be loaded. {app.data.loadErrors.inbox} <button className="link" onClick={app.refreshInbox}>Retry</button>{" · "}<button className="link" onClick={()=>app.nav("onboarding")}>Unlock workspace</button></div>}

          {app.data.inboxLoading && !hasMessages ? (
            <div className="card" style={{padding:24,textAlign:"center",color:"var(--text-3)",fontSize:13}}>
              <Thinking label="Loading live inbox"/>
            </div>
          ) : !hasMessages ? (
            <div className="card" style={{padding:24,textAlign:"center",color:"var(--text-3)",fontSize:13}}>
              {app.data.loadErrors?.inbox ? "Inbox state is unknown until loading succeeds." : "No live inbox items yet. Sync a connector to populate this view."}
            </div>
          ) : visibleGroups.map(g => {
            const list = msgs(g.id);
            if (list.length===0) return null;
            const larkSplit = g.id === "decide" ? larkDecisionSections(list) : null;
            const groupCollapseId = `group:${g.id}`;
            const groupCollapsed = isCollapsed(groupCollapseId);
            return (
              <section key={g.id} style={{marginBottom:26}}>
                <button
                  type="button"
                  className="row gap-2 focusable"
                  aria-expanded={!groupCollapsed}
                  onClick={() => toggleCollapsed(groupCollapseId)}
                  style={{
                    width:"100%",
                    marginBottom:10,
                    position:"sticky",
                    top:-1,
                    padding:"2px 0 4px",
                    border:0,
                    background:"transparent",
                    color:"inherit",
                    cursor:"pointer",
                    textAlign:"left"
                  }}
                >
                  {groupCollapsed ? <I.chevR size={14} style={{color:"var(--text-4)",flex:"none"}}/> : <I.chevD size={14} style={{color:"var(--text-4)",flex:"none"}}/>}
                  <span className="dot" style={{background: g.accent==="accent"?"var(--accent)":g.accent==="info"?"var(--info)":"var(--text-4)"}}></span>
                  <span style={{fontSize:12.5,fontWeight:600,letterSpacing:"-0.01em"}}>{g.label}</span>
                  <span className="mono" style={{fontSize:11,color:"var(--text-4)"}}>{list.length}</span>
                  <span className="grow" style={{height:1,background:"var(--border-soft)",marginLeft:4}}></span>
                  <span className="t-meta" style={{fontSize:11}}>{g.hint}</span>
                </button>
                {!groupCollapsed && <div className="col gap-3 stagger">
                  {larkSplit ? (
                    <>
                      {larkSplit.sections.map(section => (
                        <div key={section.id} className="col gap-2" style={{marginBottom:8}}>
                          {(() => {
                            const sectionCollapseId = `section:${g.id}:${section.id}`;
                            const sectionCollapsed = isCollapsed(sectionCollapseId);
                            return (
                              <button
                                type="button"
                                className="row gap-2 focusable"
                                aria-expanded={!sectionCollapsed}
                                onClick={() => toggleCollapsed(sectionCollapseId)}
                                style={{
                                  width:"100%",
                                  padding:"0 2px",
                                  border:0,
                                  background:"transparent",
                                  color:"inherit",
                                  cursor:"pointer",
                                  textAlign:"left"
                                }}
                              >
                                {sectionCollapsed ? <I.chevR size={13} style={{color:"var(--text-4)",flex:"none"}}/> : <I.chevD size={13} style={{color:"var(--text-4)",flex:"none"}}/>}
                            <span className="t-eyebrow" style={{fontSize:10.5}}>{section.label}</span>
                            <span className="mono" style={{fontSize:10.5,color:"var(--text-4)"}}>{section.items.length}</span>
                            <span className="grow" style={{height:1,background:"var(--border-soft)"}}></span>
                            <span className="t-meta" style={{fontSize:10.5}}>{section.hint}</span>
                              </button>
                            );
                          })()}
                          {!isCollapsed(`section:${g.id}:${section.id}`) && section.items.map((m,i)=><MessageCard key={m.id} m={m} app={app} idx={i}/>)}
                        </div>
                      ))}
                      {larkSplit.others.map((m,i)=><MessageCard key={m.id} m={m} app={app} idx={i}/>)}
                    </>
                  ) : list.map((m,i)=><MessageCard key={m.id} m={m} app={app} idx={i}/>)}
                </div>}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}



/* ===========================================================================
   Nerva Inbox — Message Detail / Conversation  → window
   3 zones: original conversation · Agent context · suggested actions
   =========================================================================== */

// extracted "facts" the Agent surfaces per thread
const FACTS = {};

function inferredFacts(m) {
  if (m.source === "rss") {
    return [["Source", "RSS feed"], ["Routing", "Read later"], ["Feed", m.tags?.find(tag => tag !== "RSS") || DATA.sources.rss.account]];
  }
  if (m.source === "lark" && m.connectorContext?.eventId) {
    return [
      ["Source", "Feishu/Lark Calendar"],
      ["Event ID", m.connectorContext.eventId],
      ["Starts", m.connectorContext.start || "Unknown"],
      ...(m.connectorContext.end ? [["Ends", m.connectorContext.end]] : []),
      ...(m.connectorContext.location ? [["Location", m.connectorContext.location]] : [])
    ];
  }
  return null;
}

function routingJudgement(m) {
  if (m.judgement) return m.judgement;
  if (m.source === "rss") {
    return "RSS items are routed to Read later by the connector. This label is not a model assessment of the article.";
  }
  return "No separate model justification is stored for this item. Group and risk labels come from connector routing; review the original message before acting.";
}

function larkUserFacingError(value) {
  const raw = String(value || "").trim();
  if (!raw) return "Complete approval in Feishu, then refresh again.";
  const withoutWarnings = raw
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith("[lark-cli] [WARN]"))
    .join("\n");
  let text = withoutWarnings;
  const jsonStart = withoutWarnings.indexOf("{");
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(withoutWarnings.slice(jsonStart));
      text = parsed?.error?.message || parsed?.error?.type || withoutWarnings.slice(0, jsonStart).trim();
    } catch {}
  }
  if (/restricted by your organization'?s security policy|permissions are restricted/i.test(text)) {
    return "Feishu blocked this permission because of your organization's security policy. Ask the workspace admin to allow this lark-cli scope, or keep this as a draft/read-only action.";
  }
  if (/authorization failed/i.test(text)) {
    return "Feishu authorization failed. Reopen the authorization flow and approve the requested scope, or ask the workspace admin to allow it.";
  }
  if (/missing[_\s-]?scope|permission/i.test(text)) {
    return "Feishu permission is missing for this action. Authorize the requested scope in Feishu, then retry.";
  }
  return text.replace(/"_notice"\s*:\s*\{[\s\S]*$/m, "").slice(0, 300) || "Complete approval in Feishu, then refresh again.";
}

function localAutomationFailureText(run) {
  const worker = run?.workerOutput || {};
  const error = worker.error || run?.error;
  const stage = worker.stage || run?.stage;
  if (!run) return "Waiting for the local bridge to report a desktop send result.";
  if (!error) return "The local bridge did not report a completed send.";
  return `${stage ? `[${stage}] ` : ""}${String(error).slice(0, 260)}`;
}

function localAutomationRecoveryText(stage) {
  switch (stage) {
    case "disabled":
      return "Enable real sends on the local bridge with NERVA_LOCAL_RPA_ALLOW_SEND=1 only when you are ready to let it operate the desktop app.";
    case "app":
      return "Open the Feishu/Lark or WeChat desktop app and sign in before retrying.";
    case "accessibility":
      return "Grant Accessibility permission to the terminal or bridge host in macOS Privacy & Security.";
    case "target":
      return "Open or rename the conversation so the visible target name matches Nerva's target, then retry.";
    case "composer":
      return "Focus the message composer in the target conversation and retry; Nerva will verify the pasted draft before sending.";
    case "send":
      return "Check whether the desktop app blocked send, lost focus, or required an extra confirmation.";
    case "osascript":
      return "The macOS automation script failed before verification finished; keep the app unlocked and frontmost, then retry.";
    default:
      return "Retry after checking that the local bridge is running and the desktop app is unlocked.";
  }
}

async function runAgentRuntime(prompt, context) {
  const response = await fetch("/api/agent/runs", {
    method:"POST",
    headers:{ "content-type":"application/json" },
    body:JSON.stringify({ prompt, context })
  }).catch(()=>null);
  const body = await response?.json().catch(()=>null);
  if (!response?.ok || !body?.output) {
    throw new Error(body?.error || "Agent runtime did not return output");
  }
  return {
    text:String(body.output).trim(),
    runId:body.id,
    runtime:body.runtime,
    traceRef:body.traceRef
  };
}

async function runAgentText(prompt, context) {
  const result = await runAgentRuntime(prompt, context);
  return result.text;
}

const DRAFT_TONES = {
  concise: { label:"Concise", instruction:"Be brief, clear, and action-oriented." },
  warm: { label:"Warm", instruction:"Be warm, natural, and still concise." },
  direct: { label:"Direct", instruction:"Be direct and specific without sounding abrupt." }
};

function agentDraftContext(m, variant, recipient) {
  return {
    purpose:"draft_reply",
    tone:variant,
    toneInstruction:DRAFT_TONES[variant]?.instruction,
    recipient,
    source:m.source,
    subject:m.subject,
    summary:m.summary,
    suggestedAction:m.action,
    sender:m.from?.name,
    connectorContext:m.connectorContext,
    originalText:m.originalText
  };
}

function buildDraftPrompt(m, variant, recipient) {
  return [
    "Draft a reply for this Nerva Inbox item.",
    `Tone: ${DRAFT_TONES[variant]?.label || variant}. ${DRAFT_TONES[variant]?.instruction || ""}`,
    "Return only the message body. Do not mention that you are an AI agent.",
    "Ask before committing to external sends, legal, financial, schedule-impacting, or ambiguous actions.",
    "",
    `Recipient: ${recipient}`,
    `Subject: ${m.subject || ""}`,
    `Summary: ${m.summary || ""}`,
    `Suggested action: ${m.action || ""}`,
    `Original text: ${m.originalText || ""}`
  ].join("\n");
}

function buildRewritePrompt(m, variant, currentDraft, instruction) {
  return [
    "Revise this draft reply using the user's instruction.",
    `Tone: ${DRAFT_TONES[variant]?.label || variant}. ${DRAFT_TONES[variant]?.instruction || ""}`,
    "Return only the revised message body.",
    "",
    `Subject: ${m.subject || ""}`,
    `Summary: ${m.summary || ""}`,
    "",
    "Current draft:",
    currentDraft,
    "",
    "User instruction:",
    instruction
  ].join("\n");
}

function larkChatTypeLabel(value) {
  if (value === "p2p") return "Direct message";
  if (value === "group") return "Group chat";
  if (value === "bot") return "Bot message";
  return "Feishu/Lark";
}

function parseLarkRecentMessages(connectorContext) {
  const raw = connectorContext?.recentMessages;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function humanizeLarkUrl(url) {
  let label = "Link";
  try {
    const parsed = new URL(url);
    if (/feishu\.cn$/i.test(parsed.hostname)) {
      if (parsed.pathname.includes("/docx/") || parsed.pathname.includes("/docs/")) label = "Feishu doc";
      else if (parsed.pathname.includes("/sheets/")) label = "Feishu sheet";
      else if (parsed.pathname.includes("/base/")) label = "Feishu base";
      else if (parsed.pathname.includes("/mindnotes/")) label = "Feishu mind note";
      else if (parsed.pathname.includes("/file/")) label = "Feishu file";
      else label = "Feishu link";
    }
  } catch {}
  return `[${label}](${url})`;
}

function humanizeLarkText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/https?:\/\/[^\s)]+/g, humanizeLarkUrl)
    .trim();
}

function humanReadableLarkPayload(m, connectorContext) {
  const recentMessages = parseLarkRecentMessages(connectorContext);
  const source = [larkChatTypeLabel(connectorContext.chatType), connectorContext.chatName].filter(Boolean).join(" · ");
  const current = humanizeLarkText(m.subject || m.preview || m.summary || "");
  const header = [
    "# Message",
    connectorContext.sender ? `From: ${connectorContext.sender}` : "",
    source ? `Source: ${source}` : "Source: Feishu/Lark",
    connectorContext.createdAt ? `When: ${connectorContext.createdAt}` : "",
    "",
    "## Current message",
    current || "No readable message text was returned by lark-cli."
  ].filter(Boolean);
  const context = recentMessages.length ? [
    "",
    "## Recent context",
    ...recentMessages.map((message) => {
      const sender = message.sender || (connectorContext.chatType === "p2p" ? "This contact" : "Earlier message");
      const time = message.createdAt ? ` · ${message.createdAt}` : "";
      const text = humanizeLarkText(message.text).slice(0, 700);
      return `- ${sender}${time}: ${text || "No text content"}`;
    })
  ] : [];
  return [...header, ...context].join("\n");
}

function LarkMessageWaterfall({ message }) {
  const connectorContext = message.connectorContext || {};
  if (message.source !== "lark" || connectorContext.eventId) return null;
  const recentMessages = parseLarkRecentMessages(connectorContext).slice(-8);
  const currentText = humanizeLarkText(message.subject || message.preview || message.summary || "");
  const stream = [
    ...recentMessages.map((item, index) => ({
      id:item.messageId || `recent-${index}`,
      sender:item.sender || (connectorContext.chatType === "p2p" ? connectorContext.sender || "This contact" : "Unknown sender"),
      createdAt:item.createdAt,
      text:humanizeLarkText(item.text),
      current:false
    })),
    {
      id:connectorContext.messageId || message.id,
      sender:connectorContext.sender || message.from?.name || "Latest sender",
      createdAt:connectorContext.createdAt,
      text:currentText,
      current:true
    }
  ].filter(item => item.text);
  if (!stream.length) return null;
  const title = [larkChatTypeLabel(connectorContext.chatType), connectorContext.chatName || connectorContext.sender].filter(Boolean).join(" · ");
  return (
    <Section label="Message stream">
      <div className="card" style={{padding:12}}>
        <div className="row gap-2" style={{marginBottom:10}}>
          <span className="source-icon" style={{width:26,height:26,borderRadius:"var(--r-sm)",background:"var(--accent-dim)",color:"var(--accent)"}}><I.message size={14}/></span>
          <div className="grow" style={{minWidth:0}}>
            <div className="wrap-ell" style={{fontSize:12.5,fontWeight:650}}>{title || "Feishu/Lark conversation"}</div>
            <div className="t-meta" style={{fontSize:11}}>{stream.length} recent message{stream.length === 1 ? "" : "s"}</div>
          </div>
        </div>
        <div className="col gap-2" style={{maxHeight:280,overflow:"auto",paddingRight:2}}>
          {stream.map((item, index) => (
            <div key={`${item.id}-${index}`} style={{display:"grid",gridTemplateColumns:"7px 1fr",gap:8,alignItems:"start"}}>
              <span style={{width:7,height:7,borderRadius:"50%",background:item.current?"var(--accent)":"var(--border)",marginTop:8}}></span>
              <div style={{padding:"8px 10px",borderRadius:"var(--r-sm)",background:item.current?"var(--accent-dim)":"var(--panel)",border:"1px solid "+(item.current?"var(--accent-line)":"var(--border-soft)")}}>
                <div className="row gap-2" style={{marginBottom:3}}>
                  <span className="wrap-ell" style={{fontSize:11.5,fontWeight:650,color:item.current?"var(--accent)":"var(--text)"}}>{item.sender}</span>
                  <span className="grow"></span>
                  {item.createdAt && <span className="mono" style={{fontSize:10,color:"var(--text-4)"}}>{item.createdAt}</span>}
                </div>
                <div style={{fontSize:12.5,lineHeight:1.45,color:"var(--text-2)",overflowWrap:"anywhere"}}>
                  <MarkdownText text={item.text}/>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}

function ActionRow({ icon:Ico, label, sub, onClick, tone, disabled=false }) {
  return (
    <button onClick={onClick} disabled={disabled} className="focusable act-row" style={{width:"100%",display:"flex",alignItems:"center",gap:11,opacity:disabled?0.6:1,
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
  const detailId = app.route.params.id;
  const listItem = app.data.messages.find(x => x.id === detailId) || EMPTY_MESSAGE;
  const m = { ...listItem, ...(app.data.detailItems[detailId] || {}) };
  const connectorContext = m.connectorContext || {};
  const isFeedItem = m.source === "rss";
  const isLarkCalendarItem = m.source === "lark" && (connectorContext.sourceKind === "calendar_event" || connectorContext.eventId);
  const isLarkMessageItem = m.source === "lark" && !isLarkCalendarItem;
  const originalColumnTitle = isFeedItem ? "Original feed item" : isLarkCalendarItem ? "Calendar event" : isLarkMessageItem ? "Original message" : "Original conversation";
  const larkMessagePayload = humanReadableLarkPayload(m, connectorContext);
  const larkSourceLabel = [larkChatTypeLabel(connectorContext.chatType), connectorContext.chatName || connectorContext.createdAt].filter(Boolean).join(" · ");
  const larkCalendarRows = [
    ["Title", m.subject],
    ["Starts", connectorContext.start],
    ["Ends", connectorContext.end],
    ["Location", connectorContext.location],
    ["Event ID", connectorContext.eventId],
    ["Calendar ID", connectorContext.calendarId]
  ].filter(([, value]) => value);
  React.useEffect(() => {
    if (detailId) app.refreshDetail(detailId);
  }, [detailId]);
  React.useEffect(() => { app.markRead(m.id); }, [m.id]);
  const state = app.data.msgState[m.id] || {};
  const [summary, sumDone] = useTypewriter(m.summary, 30, false);
  const facts = FACTS[m.id] || inferredFacts(m);
  const linkedTask = app.data.tasks.find(t => (t.sourceInboxItemId || t.from) === m.id);
  const [itemAction, setItemAction] = React.useState(null);
  const itemActionRef = React.useRef(null);
  const sent = state.sent;

  const doConfirm = () => app.nav("draft", { id:m.id });
  const doDraft = () => app.nav("draft", { id:m.id });
  const runItemAction = async (kind, operation) => {
    if (itemActionRef.current) return;
    itemActionRef.current = kind;
    setItemAction(kind);
    try {
      return await operation();
    } finally {
      itemActionRef.current = null;
      setItemAction(null);
    }
  };
  const doTask = () => linkedTask ? app.nav("tasks") : runItemAction("task", () => app.convertToTask(m));
  const doContinue = async () => {
    app.toast({ icon:"agent", title:"Agent runtime started", body:"Codex is reviewing this item." });
    try {
      const output = await runAgentText("Review this inbox item and suggest the next step. Do not send messages or execute actions. Return a concise recommendation for the owner.", {
        purpose:"continue_item",
        source:m.source,
        subject:m.subject,
        summary:m.summary,
        action:m.action,
        connectorContext:m.connectorContext,
        originalText:m.originalText
      });
      app.toast({ icon:"agent", title:"Agent recommendation", body:output.slice(0, 180) });
    } catch (error) {
      app.toast({ tone:"danger", title:"Agent review failed", body:error.message || "Agent runtime failed" });
    }
  };
  const prepareCalendarUpdate = async () => {
    const response = await fetch("/api/connector-actions/action-lark-calendar-update-pending/execute", {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({
        payload:{
          eventId:m.connectorContext.eventId,
          summary:m.subject,
          start:m.connectorContext.start,
          end:m.connectorContext.end,
          description:`Prepared from Nerva Inbox item ${m.id}`
        }
      })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (response?.status === 409 && result?.executionPlan?.approvalRequired) {
      app.toast({
        icon:"agent",
        title:"Calendar update needs approval",
        body:`Event ${m.connectorContext.eventId} · ${result?.approval?.id ? `Approval ${result.approval.id} created · ` : ""}no external write was made`
      });
      await app.refreshActivity?.();
      return;
    }
    if (response?.ok) {
      app.toast({
        icon:"agent",
        title:"Calendar update executed",
        body:`Event ${m.connectorContext.eventId} · logged to Activity`
      });
      await app.refreshActivity?.();
      return;
    }
    app.toast({
      tone:"danger",
      title:"Calendar update was not prepared",
      body:result?.error || "Connector action did not return an approval plan"
    });
  };
  const openSource = () => {
    try {
      const target = new URL(m.externalUrl);
      if (!["http:", "https:"].includes(target.protocol)) throw new Error("Unsupported source URL");
      window.open(target.href, "_blank", "noopener,noreferrer");
    } catch {
      app.toast({ tone:"danger", title:"Source link unavailable", body:"Open this item in the original app." });
    }
  };

  if (m.id === EMPTY_MESSAGE.id) {
    return <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Inbox item unavailable" sub="The requested item has not been loaded">
        <Btn onClick={()=>app.nav("inbox")}>Back to inbox</Btn>
        {detailId && <Btn onClick={()=>app.refreshDetail(detailId)}>Retry</Btn>}
      </Topbar>
      <p role="status" style={{padding:24}}>Wait for the item to load, or retry if it remains unavailable. No other message has been substituted.</p>
    </div>;
  }

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title={m.subject} sub={messageSenderLabel(m)+" · "+DATA.sources[m.source].label}>
        <IconBtn icon={I.arrowL} onClick={()=>app.nav("inbox")} title="Back to inbox"/>
        <RiskBadge level={m.risk}/>
        <IconBtn icon={m.star?I.starFill:I.star} disabled title="Starring is not available in this release"/>
      </Topbar>

      <div className="detail-layout grow" style={{display:"flex",minHeight:0,overflowX:"auto"}}>
        {/* ── conversation ── */}
        <div className="detail-pane detail-original scroll" style={{flex:"1 1 320px",minWidth:300,maxWidth:440,borderRight:"1px solid var(--border-soft)",padding:"18px 18px 40px"}}>
          <ColHead icon={isLarkCalendarItem ? I.calendar : I.message} right={<SourceBadge id={m.source}/>}>{originalColumnTitle}</ColHead>
          <div className="col gap-4">
            {isLarkCalendarItem ? (
              <div className="card anim-up" style={{padding:14}}>
                <div className="row gap-2" style={{marginBottom:12}}>
                  <span className="source-icon" style={{background:"var(--accent-dim)",color:"var(--accent)"}}><I.calendar size={15}/></span>
                  <div className="grow">
                    <div style={{fontSize:13.5,fontWeight:700}}>Calendar event</div>
                    <div className="t-meta">Feishu/Lark Calendar</div>
                  </div>
                </div>
                <div style={{fontSize:17,fontWeight:750,lineHeight:1.25,marginBottom:12}}>{m.subject}</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:m.originalText?12:0}}>
                  {larkCalendarRows.map(([label, value])=>(
                    <div key={label} style={{border:"1px solid var(--border-soft)",borderRadius:"var(--r-sm)",padding:"8px 10px",background:"var(--panel-2)",minWidth:0}}>
                      <div className="t-meta" style={{fontSize:10.5}}>{label}</div>
                      <div className="wrap-anywhere" style={{fontSize:12.5,fontWeight:560,marginTop:2}}>{value}</div>
                    </div>
                  ))}
                </div>
                {m.originalText && <MarkdownText text={m.originalText}/>}
              </div>
            ) : isLarkMessageItem ? (
              <div className="card anim-up" style={{padding:14}}>
                <div className="row gap-2" style={{marginBottom:12}}>
                  <Avatar person={m.from} size={24}/>
                  <div className="grow">
                    <div style={{fontSize:13.5,fontWeight:700}}>{connectorContext.sender || connectorContext.chatName || larkChatTypeLabel(connectorContext.chatType)}</div>
                    <div className="t-meta wrap-ell">{larkSourceLabel || "Lark CLI"}</div>
                  </div>
                </div>
                <MarkdownText text={larkMessagePayload}/>
              </div>
            ) : (m.thread||[{who:m.from,when:m.when,text:m.originalText||m.preview||m.summary}]).map((t,i)=>{
              const me = t.who && t.who.id==="owner";
              const body = t.text ?? t.body ?? t.summary ?? "";
              return (
                <div key={i} className="anim-up" style={{animationDelay:(i*0.06)+"s"}}>
                  <div className="row gap-2" style={{marginBottom:6}}>
                    <Avatar person={t.who} size={24}/>
                    <span style={{fontSize:12.5,fontWeight:550}}>{t.who?(me?"You":t.who.name):(t.authorName || m.connectorContext?.sender || m.from?.name || (isFeedItem ? "Feed item" : "Source message"))}</span>
                    {t.agent && <Badge tone="accent" icon={I.sparkle}>Agent sent</Badge>}
                    <span className="grow"></span>
                    <span className="mono" style={{fontSize:10.5,color:"var(--text-4)"}}>{t.createdAt || (t.when === "now" ? "Time not recorded" : t.when) || ""}</span>
                  </div>
                  <div style={{fontSize:13,lineHeight:1.55,color:"var(--text-2)",padding:"10px 13px",borderRadius:"var(--r-md)",whiteSpace:"pre-wrap",
                    background: me?"var(--accent-dim)":"var(--panel-2)",
                    border:"1px solid "+(me?"var(--accent-line)":"var(--border-soft)"),
                    borderTopLeftRadius: me?"var(--r-md)":4}}>
                    {isFeedItem ? <MarkdownText text={body}/> : body}
                  </div>
                </div>
              );
            })}
            {m.attachments && (
              <div className="col gap-2">
                {m.attachments.map(a=>(
                  <div key={a} className="row gap-2 card" style={{padding:"9px 11px"}} title="Open attachments in the original source app">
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
        <div className="detail-pane detail-context scroll grow" style={{minWidth:340,padding:"18px 22px 40px"}}>
          <ColHead icon={I.sparkle}>Stored context</ColHead>

          <div className="card" style={{padding:16,marginBottom:14,background:"linear-gradient(120deg,var(--accent-dim),transparent 60%)",borderColor:"var(--accent-line)"}}>
            <div className="row gap-2" style={{marginBottom:10}}>
              <AgentMark size={24} glow/>
              <span style={{fontSize:13,fontWeight:600}}>Stored summary / excerpt</span>
            </div>
            {isFeedItem
              ? <MarkdownText text={m.summary}/>
              : <div className={"" + (sumDone?"":"caret")} style={{fontSize:14,lineHeight:1.6,color:"var(--text)"}}>{summary}</div>}
          </div>

          {facts && (
            <div style={{marginBottom:16}}>
              <div className="t-eyebrow" style={{marginBottom:8}}>Source metadata</div>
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
            <div className="t-eyebrow" style={{marginBottom:8}}>Routing note</div>
            <AgentNote judgement={routingJudgement(m)}/>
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
        <div className="detail-pane detail-actions scroll" style={{flex:"none",width:288,borderLeft:"1px solid var(--border-soft)",padding:"18px 16px 40px",background:"var(--bg-sink)"}}>
          <ColHead icon={I.bolt}>Suggested action</ColHead>

          {/* primary suggested action */}
          <div className="card" style={{padding:14,marginBottom:14,borderColor:"var(--accent-line)"}}>
            <div style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.5,marginBottom:11}}>{m.action}</div>
            {m.group==="confirm" ? (
              sent ? (
                <div className="row gap-2" style={{color:"var(--accent)",fontSize:13,fontWeight:550}}><I.check size={16}/>Sent on your behalf</div>
              ) : (
                <div className="col gap-2">
                  <Btn variant="primary" block icon={I.pen} onClick={doConfirm}>Review reply draft</Btn>
                </div>
              )
            ) : m.group==="decide" ? (
              <div className="col gap-2">
                <Btn variant="soft" block icon={I.pen} onClick={doDraft}>Ask Agent to draft a reply</Btn>
              </div>
            ) : (
              <Btn
                variant="soft"
                block
                icon={isFeedItem ? I.link : isLarkCalendarItem ? I.calendar : I.pen}
                onClick={isFeedItem ? openSource : isLarkCalendarItem ? prepareCalendarUpdate : doDraft}
              >
                {isFeedItem ? "Open source" : isLarkCalendarItem ? "Prepare calendar update" : "Ask Agent to draft a reply"}
              </Btn>
            )}
          </div>

          {/* full menu */}
          <div className="t-eyebrow" style={{margin:"0 0 6px 2px"}}>More actions</div>
          <div className="col">
            {m.externalUrl && <ActionRow icon={I.link} label="Open source" sub="Read the original item" onClick={openSource}/>}
            {!isFeedItem && !isLarkCalendarItem && <ActionRow icon={I.reply} label="Reply myself" sub="Write a draft for review or copying" onClick={()=>app.nav("draft",{id:m.id,manual:true})}/>}
            {isLarkCalendarItem && <ActionRow icon={I.calendar} label="Prepare calendar update" sub={`Use event ${m.connectorContext.eventId}`} onClick={prepareCalendarUpdate}/>}
            <ActionRow icon={I.sparkle} label="Ask Agent to review" sub="Suggest next steps; does not execute them" tone="var(--accent)" onClick={doContinue}/>
            <ActionRow icon={I.check} label="Ignore / read" sub="Mark handled without action" onClick={()=>runItemAction("ignore", () => app.ignoreMsg(m))} disabled={Boolean(itemAction)}/>
            <ActionRow icon={I.task} label={itemAction==="task"?"Creating task...":linkedTask?"View linked task":"Convert to task"} sub={linkedTask?"Linked → "+linkedTask.id:"Create a task and move this item out of the inbox"} onClick={doTask} disabled={Boolean(itemAction)}/>
            <div className="hr" style={{margin:"6px 0"}}></div>
            <ActionRow icon={I.archive} label={itemAction==="archive"?"Archiving...":"Archive"} onClick={()=>runItemAction("archive", () => app.removeMsg(m,"Archived"))} disabled={Boolean(itemAction)}/>
            <ActionRow icon={I.snooze} label={itemAction==="snooze"?"Snoozing...":"Snooze for 1 hour"} sub="Returns on the next inbox refresh after one hour; no notification" onClick={()=>runItemAction("snooze", () => app.snoozeMsg(m))} disabled={Boolean(itemAction)}/>
            <ActionRow icon={I.mute} label="Block / mute unavailable" sub="Manage sender blocking in the original app" tone="var(--risk-high)" disabled/>
          </div>
        </div>
      </div>
    </div>
  );
}



/* ===========================================================================
   Nerva Inbox — Agent Draft Reply  → window
   =========================================================================== */

function PageDraft({ app }) {
  const draftId = app.route.params.id;
  const listItem = app.data.messages.find(x => x.id === draftId) || EMPTY_MESSAGE;
  const m = { ...listItem, ...(app.data.detailItems[draftId] || {}) };
  React.useEffect(() => {
    if (draftId) app.refreshDetail(draftId);
  }, [draftId]);
  const canDraft = m.id !== EMPTY_MESSAGE.id && m.source !== "rss";
  const recipient = m.from?.name || m.connectorContext?.sender || m.connectorContext?.chatName || "there";
  const larkDraftTargetLabel = m.source === "lark" && m.connectorContext?.chatId
    ? m.connectorContext?.chatType === "p2p"
      ? `Direct message · ${m.connectorContext?.sender || m.connectorContext.chatId}`
      : m.connectorContext?.chatName
        ? `Group chat · ${m.connectorContext.chatName}`
        : "Feishu/Lark chat"
    : "";
  const larkDraftTargetMeta = m.source === "lark" && m.connectorContext?.chatId ? m.connectorContext.chatId : "";
  const wechatDraftTargetLabel = m.source === "wechat"
    ? (m.connectorContext?.conversationName || m.connectorContext?.chatName || m.from?.name || "WeChat conversation")
    : "";
  const draftDestination = larkDraftTargetLabel || (wechatDraftTargetLabel ? `WeChat · ${wechatDraftTargetLabel}` : (m.source === "email" ? "Email draft" : "Connector draft"));
  const variants = DRAFT_TONES;
  const order = ["concise","warm","direct"];
  const [variant, setVariant] = React.useState("warm");
  const [text, setText] = React.useState("");
  const [regen, setRegen] = React.useState(false);
  const [sent, setSent] = React.useState(!!(app.data.msgState[m.id]&&app.data.msgState[m.id].sent));
  const [sending, setSending] = React.useState(false);
  const [pendingAuthAction, setPendingAuthAction] = React.useState(null);
  const [pendingAuthStatus, setPendingAuthStatus] = React.useState("needed");
  const [pendingLocalFallback, setPendingLocalFallback] = React.useState(null);
  const [localAutomationStatus, setLocalAutomationStatus] = React.useState("idle");
  const [localAutomationRunId, setLocalAutomationRunId] = React.useState("");
  const [localAutomationRun, setLocalAutomationRun] = React.useState(null);
  const [localAutomationTargetCheckRun, setLocalAutomationTargetCheckRun] = React.useState(null);
  const [localAutomationUserConfirmed, setLocalAutomationUserConfirmed] = React.useState(false);
  const [agentRuntimeRun, setAgentRuntimeRun] = React.useState(null);
  const [rewrite, setRewrite] = React.useState("");
  const [regenNonce, setRegenNonce] = React.useState(0);
  const taRef = React.useRef();
  const sendLockRef = React.useRef(false);
  const supportsDraftSend = Boolean(m.source === "wechat" || (m.source === "lark" && m.connectorContext?.chatId));
  const manualDraft = Boolean(app.route.params.manual);

  React.useEffect(() => {
    let cancelled = false;
    setText("");
    setAgentRuntimeRun(null);
    if (!canDraft || manualDraft) {
      setRegen(false);
      return;
    }
    setRegen(true);
    runAgentRuntime(buildDraftPrompt(m, variant, recipient), agentDraftContext(m, variant, recipient))
      .then(result => {
        if (!cancelled) {
          setText(result.text);
          setAgentRuntimeRun(result);
        }
      })
      .catch(error => {
        if (!cancelled) {
          setText("");
          app.toast({ tone:"danger", title:"Agent draft failed", body:error.message || "Codex runtime did not return a draft" });
        }
      })
      .finally(() => {
        if (!cancelled) setRegen(false);
      });
    setSent(!!(app.data.msgState[m.id]&&app.data.msgState[m.id].sent));
    setPendingAuthAction(null);
    setPendingAuthStatus("needed");
    setPendingLocalFallback(null);
    setLocalAutomationStatus("idle");
    setLocalAutomationRunId("");
    setLocalAutomationRun(null);
    setLocalAutomationTargetCheckRun(null);
    setLocalAutomationUserConfirmed(false);
    return () => { cancelled = true; };
  }, [m.id, variant, recipient, regenNonce, manualDraft, canDraft]);

  React.useEffect(() => {
    const nextSent = !!(app.data.msgState[m.id]&&app.data.msgState[m.id].sent);
    setSent(nextSent);
    if (!nextSent) sendLockRef.current = false;
  }, [m.id, app.data.msgState]);

  const pick = (v) => {
    if (v===variant) return;
    setVariant(v);
  };
  const askRewrite = () => {
    if (!rewrite.trim()) return;
    setRegen(true);
    const r = rewrite; setRewrite("");
    runAgentRuntime(buildRewritePrompt(m, variant, text, r), {
      ...agentDraftContext(m, variant, recipient),
      purpose:"rewrite_draft",
      currentDraft:text,
      instruction:r
    }).then(result => {
      setText(result.text);
      setAgentRuntimeRun(result);
    }).catch(error => {
      app.toast({ tone:"danger", title:"Agent rewrite failed", body:error.message || "Codex runtime did not return a rewrite" });
    }).finally(() => {
      setRegen(false);
    });
  };
  const larkAuthActionLabel = (action) => {
    if (action?.scopeKind === "calendar_read") return "Calendar read permission";
    if (action?.scopeKind === "im_read") return "IM read permission";
    if (action?.scopeKind === "im_send") return "IM send permission";
    if (action?.scopeKind === "mail_read") return "Feishu Mail read permission";
    return "Calendar write permission";
  };
  const larkAuthActionBody = (action) => {
    if (action?.scopeKind === "calendar_read") return "Lark Calendar read permission is missing. Authorize in Feishu, then retry calendar sync.";
    if (action?.scopeKind === "im_read") return "Lark IM read permission is missing. Authorize in Feishu, then retry message sync.";
    if (action?.scopeKind === "im_send") return "Nerva will send through your authenticated Feishu user session. Refresh authorization status, then retry this send.";
    if (action?.scopeKind === "mail_read") return "Feishu Mail read permission is missing. Authorize in Feishu, then retry.";
    return "Lark Calendar write scope is missing. Authorize in Feishu, then retry this send.";
  };
  const larkActionReadiness = (status, action) => {
    if (action?.scopeKind === "im_send") return status?.readiness?.imSend;
    if (action?.scopeKind === "im_read") return status?.readiness?.im;
    if (action?.scopeKind === "calendar_read") return status?.readiness?.calendar;
    if (action?.scopeKind === "calendar_write") return status?.readiness?.calendarWrite;
    return undefined;
  };
  const handleConnectorActionFailure = async (result) => {
    if (result?.localFallback) {
      setPendingLocalFallback(result.localFallback);
      setLocalAutomationStatus("ready");
      setPendingAuthAction(null);
      app.toast({
        tone:"danger",
        title:"Local app fallback needed",
        body:result?.error || "This target cannot be sent through OpenAPI. Use the local Feishu/WeChat app fallback."
      });
      return;
    }
    if (result?.authAction?.provider === "lark") {
      setPendingAuthAction(result.authAction);
      setPendingAuthStatus("needed");
      app.toast({
        tone:"danger",
        title:"Feishu authorization needed",
        body:result?.error || `${larkAuthActionLabel(result.authAction)} is missing. Use the authorization button in the draft to continue.`
      });
      return;
    }
    app.toast({ tone:"danger", title:"Lark send failed", body:result?.error || "Connector action did not execute" });
  };
  const startLocalAutomationFallback = async () => {
    if (!pendingLocalFallback || localAutomationStatus === "running" || sent) return;
    if (localAutomationStatus !== "prepared" || !localAutomationRunId) {
      app.toast({ tone:"danger", title:"Target check required", body:"Check the target conversation in the local app before sending." });
      return;
    }
    if (!localAutomationUserConfirmed) {
      app.toast({ tone:"danger", title:"Review confirmation required", body:"Confirm the visible conversation and draft before Nerva queues a desktop send." });
      return;
    }
    const bridgeLocalAutomation = app.data.bridgeStatus?.capabilities?.localAutomation;
    if (bridgeLocalAutomation?.worker?.online && bridgeLocalAutomation?.allowSend === false) {
      app.toast({
        tone:"danger",
        title:"Real desktop sends disabled",
        body:"The target is checked, but NERVA_LOCAL_RPA_ALLOW_SEND=1 must be set before Nerva can queue a desktop send."
      });
      return;
    }
    setLocalAutomationStatus("running");
    setLocalAutomationRun(null);
    const response = await fetch("/api/local-automation/runs", {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ fallback:pendingLocalFallback, queueOnly:true, targetCheckRunId:localAutomationRunId, reviewConfirmed:true })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (result) setLocalAutomationRun(result);
    const nextBridgeStatus = await app.refreshBridgeStatus?.();
    const queuedWaitingForRealSend = Boolean(
      nextBridgeStatus?.capabilities?.localAutomation?.worker?.online &&
      nextBridgeStatus?.capabilities?.localAutomation?.allowSend === false
    );
    if (response?.ok && result?.status === "completed" && result?.providerResultId) {
      setLocalAutomationStatus("completed");
      setSent(true);
      await app.confirmSend(m, { title:"Sent with local app", body:`To ${pendingLocalFallback.target?.displayName || larkDraftTargetLabel || "recipient"} · logged to Activity`, provider:pendingLocalFallback.provider, actionId:pendingLocalFallback.actionId, externalActionId:pendingLocalFallback.actionId, providerResultId:result?.providerResultId, runtimeRunId:agentRuntimeRun?.runId, via:"local_automation" });
      await app.refreshActivity?.();
      return;
    }
    const nextStatus = result?.status === "queued_for_bridge" ? "queued_for_bridge" : result?.status === "requires_local_bridge" ? "requires_local_bridge" : "failed";
    setLocalAutomationStatus(nextStatus);
    if (result?.id) setLocalAutomationRunId(result.id);
    app.toast({
      tone: nextStatus === "queued_for_bridge" || nextStatus === "requires_local_bridge" ? "info" : "danger",
      title: nextStatus === "queued_for_bridge" ? "Queued for local bridge" : nextStatus === "requires_local_bridge" ? "Local bridge needed" : "Local automation failed",
      body: nextStatus === "queued_for_bridge" && queuedWaitingForRealSend
        ? "Waiting for real desktop sends to be enabled. The worker will keep target checks available and leave this send queued."
        : result?.message || result?.error || "Keep the local bridge worker running to execute this desktop fallback."
    });
  };
  const checkLocalAutomationTarget = async () => {
    if (!pendingLocalFallback || sent || ["running","preparing","queued_for_bridge"].includes(localAutomationStatus)) return;
    setLocalAutomationStatus("preparing");
    setLocalAutomationRunId("");
    setLocalAutomationRun(null);
    setLocalAutomationUserConfirmed(false);
    const response = await fetch("/api/local-automation/runs", {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ fallback:pendingLocalFallback, queueOnly:true, prepareOnly:true })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (result) setLocalAutomationRun(result);
    await app.refreshBridgeStatus?.();
    if (response?.ok && result?.status === "prepared") {
      setLocalAutomationStatus("prepared");
      if (result?.id) setLocalAutomationRunId(result.id);
      setLocalAutomationTargetCheckRun(result);
      app.toast({ icon:"agent", title:"Target checked", body:`Opened ${pendingLocalFallback.target?.displayName || larkDraftTargetLabel || "the target conversation"} in the local app. Review it, then send explicitly.` });
      return;
    }
    const nextStatus = result?.status === "queued_for_bridge" ? "queued_for_bridge" : result?.status === "requires_local_bridge" ? "requires_local_bridge" : "failed";
    setLocalAutomationStatus(nextStatus);
    if (result?.id) setLocalAutomationRunId(result.id);
    app.toast({
      tone: nextStatus === "queued_for_bridge" || nextStatus === "requires_local_bridge" ? "info" : "danger",
      title: nextStatus === "queued_for_bridge" ? "Target check queued" : nextStatus === "requires_local_bridge" ? "Local bridge needed" : "Target check failed",
      body: result?.message || result?.error || "Keep the local bridge worker running to check this target."
    });
  };
  React.useEffect(() => {
    if (!localAutomationRunId || sent || !["queued_for_bridge","requires_local_bridge","running","preparing"].includes(localAutomationStatus)) return undefined;
    let cancelled = false;
    const poll = async () => {
      const result = await fetch(`/api/local-automation/runs/${encodeURIComponent(localAutomationRunId)}`)
        .then(r=>r.ok ? r.json() : null)
        .catch(()=>null);
      if (cancelled || !result) return;
      setLocalAutomationRun(result);
      if (result.status === "completed" && !result.providerResultId) {
        setLocalAutomationStatus("failed");
        app.toast({ tone:"danger", title:"Send result unconfirmed", body:"Check the original app before retrying. This item has not been marked handled." });
        return;
      }
      if (result.status === "completed") {
        setLocalAutomationStatus("completed");
        setSent(true);
        await app.confirmSend(m, { title:"Sent with local app", body:`To ${pendingLocalFallback?.target?.displayName || larkDraftTargetLabel || "recipient"} · logged to Activity`, provider:pendingLocalFallback?.provider, actionId:pendingLocalFallback?.actionId, externalActionId:pendingLocalFallback?.actionId, providerResultId:result?.providerResultId, runtimeRunId:agentRuntimeRun?.runId, via:"local_automation" });
        await app.refreshActivity?.();
        return;
      }
      if (result.status === "prepared") {
        setLocalAutomationStatus("prepared");
        setLocalAutomationTargetCheckRun(result);
        app.toast({ icon:"agent", title:"Target checked", body:`Opened ${pendingLocalFallback?.target?.displayName || larkDraftTargetLabel || "the target conversation"} in the local app. Review it, then send explicitly.` });
        return;
      }
      if (result.status === "failed") {
        setLocalAutomationStatus("failed");
        app.toast({ tone:"danger", title:"Local automation failed", body:localAutomationFailureText(result) });
        return;
      }
      setLocalAutomationStatus(result.status || "queued_for_bridge");
    };
    const timer = window.setInterval(poll, 2500);
    poll();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [localAutomationRunId, localAutomationStatus, sent, pendingLocalFallback, larkDraftTargetLabel, m, app, agentRuntimeRun?.runId]);
  const authorizePendingConnectorAction = async () => {
    if (!pendingAuthAction) return;
    setPendingAuthStatus("opening");
    const result = await app.startConnectorAuth?.(pendingAuthAction);
    if (result?.noAuthRequired || result?.status === "completed") {
      setPendingAuthStatus("completed");
      return;
    }
    setPendingAuthStatus(result?.verificationUrl ? "pending" : "needed");
  };
  const refreshPendingConnectorAuthorization = async () => {
    if (!pendingAuthAction) return;
    const status = await fetch("/api/connectors/lark/status").then(r=>r.ok ? r.json() : null).catch(()=>null);
    const readiness = larkActionReadiness(status, pendingAuthAction);
    if (readiness?.status === "ready") {
      setPendingAuthAction(null);
      setPendingAuthStatus("needed");
      app.toast({
        icon:"agent",
        title:"Feishu permission is ready",
        body:"This action can now use your authenticated Feishu user session."
      });
      return;
    }
    const nextStatus = status?.authSession?.status || "pending";
    if (nextStatus === "completed") setPendingAuthStatus("completed");
    else setPendingAuthStatus(nextStatus);
    app.toast({
      icon:"agent",
      title:nextStatus === "completed" ? "Feishu authorization completed" : nextStatus === "failed" ? "Feishu authorization failed" : "Authorization pending",
      body:nextStatus === "completed"
        ? "Retry the connector action from this draft."
        : larkUserFacingError(status?.authSession?.error)
    });
  };
  const retryPendingConnectorAction = async () => {
    if (sent || sending) return;
    const status = await app.refreshConnectorStatus?.("lark");
    const readiness = larkActionReadiness(status, pendingAuthAction);
    if (readiness?.status === "ready") {
      setPendingAuthAction(null);
      setPendingAuthStatus("needed");
    }
    await sendDraftReply();
  };
  React.useEffect(() => {
    if (!pendingAuthAction || pendingAuthStatus !== "needed") return undefined;
    let cancelled = false;
    const refresh = async () => {
      const status = await app.refreshConnectorStatus?.("lark");
      if (cancelled) return;
      const readiness = larkActionReadiness(status, pendingAuthAction);
      if (readiness?.status === "ready") {
        setPendingAuthAction(null);
        setPendingAuthStatus("needed");
      }
    };
    refresh();
    return () => { cancelled = true; };
  }, [pendingAuthAction, pendingAuthStatus, app.refreshConnectorStatus]);

  React.useEffect(() => {
    if (!pendingAuthAction || pendingAuthStatus !== "pending") return undefined;
    let cancelled = false;
    const poll = async () => {
      const status = await app.refreshConnectorStatus?.("lark");
      if (cancelled) return;
      const readiness = larkActionReadiness(status, pendingAuthAction);
      if (readiness?.status === "ready") {
        setPendingAuthStatus("completed");
        return;
      }
      const nextStatus = status?.authSession?.status || "pending";
      if (nextStatus === "completed") setPendingAuthStatus("completed");
      else setPendingAuthStatus(nextStatus);
    };
    const timer = window.setInterval(poll, 3000);
    poll();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [pendingAuthAction, pendingAuthStatus, app.refreshConnectorStatus]);
  const sendDraftReply = async () => {
    if (sending || sent || sendLockRef.current) return;
    if (!supportsDraftSend) {
      app.toast({ tone:"danger", title:"Sending unavailable", body:"Copy this draft and send it in the original app. Nothing has been sent or marked handled." });
      return;
    }
    sendLockRef.current = true;
    if (m.source === "lark" && m.connectorContext?.chatId) {
      setSending(true);
      const response = await fetch("/api/connector-actions/action-lark-target-chat/execute", {
        method:"POST",
        headers:{ "content-type":"application/json" },
        body:JSON.stringify({ payload:{
          chatId:m.connectorContext.chatId,
          messageId:m.connectorContext.messageId,
          senderId:m.connectorContext.senderId,
          sender:m.connectorContext.sender,
          chatName:m.connectorContext.chatName,
          chatType:m.connectorContext.chatType,
          inboxItemId:m.id,
          text
        } })
      }).catch(()=>null);
      const result = await response?.json().catch(()=>null);
      setSending(false);
      if (!response?.ok || !result?.providerResultId) {
        sendLockRef.current = false;
        await handleConnectorActionFailure(result || { error:"No confirmed provider result. Check the original app before retrying." });
        return;
      }
      setSent(true);
      await app.confirmSend(m, { title:"Lark reply sent", body:`To ${larkDraftTargetLabel || "Feishu/Lark"} · logged to Activity`, provider:"lark", actionId:"action-lark-target-chat", externalActionId:"action-lark-target-chat", providerResultId:result?.providerResultId, runtimeRunId:agentRuntimeRun?.runId });
      await app.refreshActivity?.();
      return;
    }
    if (m.source === "wechat") {
      const conversationName = m.connectorContext?.conversationName || m.connectorContext?.chatName || m.from?.name || "";
      setSending(true);
      const response = await fetch("/api/connector-actions/action-wechat-approved/execute", {
        method:"POST",
        headers:{ "content-type":"application/json" },
        body:JSON.stringify({ payload:{
          conversationId:m.connectorContext?.conversationId || m.connectorContext?.chatId || conversationName,
          conversationName,
          inboxItemId:m.id,
          text
        } })
      }).catch(()=>null);
      const result = await response?.json().catch(()=>null);
      setSending(false);
      if (!response?.ok || !result?.providerResultId) {
        sendLockRef.current = false;
        await handleConnectorActionFailure(result || { error:"No confirmed provider result. Check the original app before retrying." });
        return;
      }
      setSent(true);
      await app.confirmSend(m, { title:"WeChat reply sent", body:`To ${conversationName || "WeChat"} · logged to Activity`, provider:"wechat", actionId:"action-wechat-approved", externalActionId:"action-wechat-approved", providerResultId:result?.providerResultId, runtimeRunId:agentRuntimeRun?.runId });
      await app.refreshActivity?.();
      return;
    }
    sendLockRef.current = false;
  };
  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(text);
      app.toast({ title:"Draft copied", body:"Review and send it in the original app. The inbox item is still open." });
    } catch {
      taRef.current?.focus();
      taRef.current?.select();
      app.toast({ tone:"danger", title:"Clipboard unavailable", body:"The draft is selected. Copy it manually; nothing has been sent." });
    }
  };
  const pendingAuthReady = pendingAuthAction && pendingAuthStatus === "completed";
  const localAutomationBlocksPrimarySend = Boolean(pendingLocalFallback && localAutomationStatus !== "failed");
  const draftBridgeLocalAutomation = app.data.bridgeStatus?.capabilities?.localAutomation || null;
  const localAutomationRealSendDisabled = Boolean(
    pendingLocalFallback &&
    draftBridgeLocalAutomation?.worker?.online &&
    draftBridgeLocalAutomation?.allowSend === false
  );
  const localAutomationReadyToSend = Boolean(pendingLocalFallback && localAutomationStatus === "prepared" && localAutomationRunId && localAutomationUserConfirmed && !localAutomationRealSendDisabled);
  const sendDisabled = !supportsDraftSend || sent || sending || regen || !text.trim() || localAutomationBlocksPrimarySend;
  const localAutomationFailureStage = localAutomationRun?.workerOutput?.stage || localAutomationRun?.stage || "";
  const localAutomationFailureMessage = localAutomationFailureText(localAutomationRun);
  const localAutomationRecovery = localAutomationRecoveryText(localAutomationFailureStage);
  const localAutomationTargetEvidence = localAutomationTargetCheckRun?.workerOutput || {};
  const localAutomationEvidence = localAutomationRun?.workerOutput?.targetName || localAutomationRun?.workerOutput?.screenshotPath
    ? localAutomationRun.workerOutput
    : localAutomationTargetEvidence;
  const localAutomationVerifiedTargetName = localAutomationEvidence.targetName || "";
  const localAutomationScreenshotPath = localAutomationEvidence.screenshotPath || "";

  if (!canDraft) {
    return (
      <div className="col" style={{height:"100%"}}>
        <Topbar app={app} title="Agent draft reply" sub="No live message selected">
          <IconBtn icon={I.arrowL} onClick={()=>app.nav("inbox")} title="Back to inbox"/>
        </Topbar>
        <div className="scroll grow" style={{padding:"28px 24px"}}>
          <div className="card" style={{maxWidth:640,margin:"0 auto",padding:24,textAlign:"center"}}>
            <AgentMark size={34} glow/>
            <h2 style={{fontSize:18,fontWeight:650,margin:"12px 0 6px"}}>No live draft yet</h2>
            <p className="t-2" style={{fontSize:13,lineHeight:1.55,marginBottom:14}}>
              Drafts appear after a live connector item asks for a reply. RSS items stay read-only, so they open the source instead of creating outbound mail.
            </p>
            <Btn variant="default" icon={I.inbox} onClick={()=>app.nav("inbox")}>Back to inbox</Btn>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Agent draft reply" sub={`${draftDestination} · re: ${m.subject}`}>
        <IconBtn icon={I.arrowL} onClick={()=>app.nav("detail",{id:m.id})} title="Back"/>
        <Badge tone="accent" icon={I.sparkle}>{manualDraft ? "Your draft" : agentRuntimeRun ? "Generated draft" : "Draft workspace"}</Badge>
      </Topbar>

      <div className="draft-layout grow" style={{display:"flex",minHeight:0,overflowX:"auto"}}>
        {/* editor */}
        <div className="draft-editor scroll grow" style={{minWidth:380,padding:"20px 24px 40px"}}>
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
                <span style={{fontSize:12.5,fontWeight:550}}>Your draft · not sent</span>
                {larkDraftTargetLabel && <span className="badge" title={larkDraftTargetMeta} style={{fontSize:11,color:"var(--accent)"}}>To {larkDraftTargetLabel}</span>}
                <span className="grow"></span>
                {regen ? <Thinking label={"Rewriting in "+variants[variant].label.toLowerCase()+" tone"}/>
                       : <span className="row gap-1" style={{fontSize:11.5,color:"var(--accent)"}}><I.sparkle size={13}/>{text.trim() ? "Draft ready" : "No draft text yet"}</span>}
              </div>

              {regen ? (
                <div style={{padding:"18px 16px"}} className="col gap-3">
                  <div className="skeleton" style={{height:13,width:"92%"}}></div>
                  <div className="skeleton" style={{height:13,width:"98%"}}></div>
                  <div className="skeleton" style={{height:13,width:"74%"}}></div>
                  <div className="skeleton" style={{height:13,width:"40%"}}></div>
                </div>
              ) : (
                <textarea ref={taRef} value={text} onChange={e=>setText(e.target.value)} disabled={sent || sending}
                  style={{width:"100%",minHeight:230,resize:"vertical",border:"none",outline:"none",background:"none",
                    padding:"16px",fontSize:14,lineHeight:1.65,color:"var(--text)",fontFamily:"var(--font-sans)"}}/>
              )}

              <div className="row gap-2" style={{padding:"11px 14px",borderTop:"1px solid var(--border-soft)",background:"var(--panel)"}}>
                {sent ? (
                  <span className="row gap-2" style={{color:"var(--accent)",fontSize:13,fontWeight:550}}><I.check size={16}/>Sent · logged to Activity</span>
                ) : (
                  <>
                    {supportsDraftSend && <Btn variant="primary" icon={I.send} onClick={sendDraftReply} disabled={sendDisabled} aria-disabled={sendDisabled}>{sending ? "Sending..." : "Confirm & send"}</Btn>}
                    <Btn variant={supportsDraftSend?"default":"primary"} icon={I.doc} onClick={copyDraft} disabled={sending || regen || !text.trim()}>Copy draft</Btn>
                    {!manualDraft && <Btn variant="default" icon={I.refresh} onClick={()=>setRegenNonce(n=>n+1)} disabled={sending || regen}>Regenerate</Btn>}
                    <span className="grow"></span>
                    <span className="t-meta" style={{fontSize:11}}>{larkDraftTargetLabel ? "Lark target locked · " : ""}{text.length} chars · ~{Math.max(1,Math.round(text.split(/\s+/).length/200))} min read</span>
                  </>
                )}
              </div>
            </div>

            {!supportsDraftSend && <p className="t-meta" style={{marginTop:10}}>Sending from this source is not available in this release. Copy the draft and send it in the original app.</p>}

            {/* rewrite instruction */}
            {pendingLocalFallback && (
              <div className="card row gap-2" style={{marginTop:12,padding:"10px 12px",borderColor:"rgba(245,158,11,.32)",background:"rgba(245,158,11,.10)",alignItems:"flex-start"}}>
                <I.alert size={17} style={{color:"#b45309",flex:"none",marginTop:2}}/>
                <div className="grow" style={{minWidth:0}}>
                  <div style={{fontSize:13,fontWeight:650,color:"#92400e"}}>
                    {pendingLocalFallback.label || "Local app fallback needed"}
                  </div>
                  <div className="t-meta" style={{lineHeight:1.45,color:"#b45309"}}>
                    {localAutomationStatus === "queued_for_bridge"
                      ? localAutomationRealSendDisabled
                        ? "Waiting for real desktop sends to be enabled. Target checks can still run, but this send will stay queued until NERVA_LOCAL_RPA_ALLOW_SEND=1."
                        : "Queued for the local bridge. Keep the local bridge worker running; Nerva will not mark this sent until the bridge reports completion."
                      : localAutomationStatus === "preparing"
                      ? "Preparing a target check in the local app. This will not paste or send the approved message."
                      : localAutomationStatus === "requires_local_bridge"
                      ? "Connect the local desktop bridge or configure NERVA_LOCAL_RPA_COMMAND to execute this action."
                      : localAutomationStatus === "failed"
                      ? localAutomationFailureMessage
                      : localAutomationStatus === "completed"
                        ? "The local app reported this message as sent."
                      : localAutomationStatus === "prepared"
                        ? "Target checked in the local app. Review the visible conversation, then send explicitly."
                        : pendingLocalFallback.reason}
                  </div>
                  <div className="t-meta" style={{marginTop:4,lineHeight:1.45}}>
                    Target: {pendingLocalFallback.target?.displayName || larkDraftTargetLabel || "current chat"}
                  </div>
                  {localAutomationVerifiedTargetName && (
                    <div className="t-meta" style={{marginTop:4,lineHeight:1.45,color:"var(--accent)"}}>
                      Verified target: {localAutomationVerifiedTargetName}
                    </div>
                  )}
                  {localAutomationScreenshotPath && (
                    <>
                      <div className="t-meta" style={{marginTop:4,lineHeight:1.45}}>
                        Evidence screenshot:{" "}
                        <AuthenticatedEvidence url={`/api/local-automation/runs/${encodeURIComponent(localAutomationRunId)}/screenshot`}/>
                      </div>
                      <AuthenticatedEvidence
                        url={`/api/local-automation/runs/${encodeURIComponent(localAutomationRunId)}/screenshot`}
                        label={`Local automation evidence for ${localAutomationVerifiedTargetName || pendingLocalFallback.target?.displayName || "target conversation"}`}
                        preview
                      />
                    </>
                  )}
                  {localAutomationStatus === "prepared" && (
                    <label className="row gap-2" style={{marginTop:8,fontSize:12,color:"var(--text-2)",alignItems:"flex-start",cursor:"pointer"}}>
                      <input
                        type="checkbox"
                        checked={localAutomationUserConfirmed}
                        onChange={e=>setLocalAutomationUserConfirmed(e.target.checked)}
                        style={{marginTop:2}}
                      />
                      <span>I checked the visible conversation and this draft. Send exactly once through the local desktop app.</span>
                    </label>
                  )}
                  {localAutomationStatus === "failed" && (
                    <div className="t-meta" style={{marginTop:4,lineHeight:1.45,color:"#92400e"}}>
                      {localAutomationFailureStage ? `Stage: ${localAutomationFailureStage}. ` : ""}{localAutomationRecovery}
                    </div>
                  )}
                </div>
                <div className="row gap-1" style={{flex:"none"}}>
                  <Btn variant="default" size="sm" onClick={checkLocalAutomationTarget} disabled={sent || ["running","preparing","queued_for_bridge","completed"].includes(localAutomationStatus)}>
                    {localAutomationStatus === "preparing" ? "Checking..." : localAutomationStatus === "prepared" ? "Target checked" : "Check target"}
                  </Btn>
                  <Btn variant="primary" size="sm" onClick={startLocalAutomationFallback} disabled={sent || !localAutomationReadyToSend || localAutomationStatus === "running" || localAutomationStatus === "queued_for_bridge" || localAutomationStatus === "completed" || localAutomationStatus === "preparing"}>
                    {localAutomationStatus === "running" ? "Queueing..." : localAutomationStatus === "queued_for_bridge" ? "Queued" : localAutomationStatus === "completed" ? "Sent" : localAutomationRealSendDisabled ? "Real sends disabled" : localAutomationStatus === "prepared" && !localAutomationUserConfirmed ? "Confirm review first" : localAutomationReadyToSend ? "Send with local app" : "Check target first"}
                  </Btn>
                </div>
              </div>
            )}
            {pendingAuthAction && (
              <div className="card row gap-2" style={{marginTop:12,padding:"10px 12px",borderColor:pendingAuthReady?"var(--accent-line)":"rgba(245,158,11,.32)",background:pendingAuthReady?"var(--accent-dim)":"rgba(245,158,11,.10)",alignItems:"flex-start"}}>
                {pendingAuthReady ? <I.check size={17} style={{color:"var(--accent)",flex:"none",marginTop:2}}/> : <I.alert size={17} style={{color:"#b45309",flex:"none",marginTop:2}}/>}
                <div className="grow" style={{minWidth:0}}>
                  <div style={{fontSize:13,fontWeight:650,color:pendingAuthReady?"var(--accent)":"#92400e"}}>
                    {pendingAuthReady ? "Feishu send is ready" : `${larkAuthActionLabel(pendingAuthAction)} needed`}
                  </div>
                  <div className="t-meta" style={{lineHeight:1.45,color:pendingAuthReady?"var(--accent)":"#b45309"}}>
                    {pendingAuthStatus === "completed"
                      ? "No extra authorization is required. Retry this send with your authenticated Feishu user session."
                      : pendingAuthStatus === "failed"
                        ? "Authorization failed. Open Feishu authorization again."
                        : pendingAuthStatus === "pending"
                          ? "Complete approval in Feishu, refresh status, then retry this send."
                          : larkAuthActionBody(pendingAuthAction)}
                  </div>
                </div>
                <div className="row gap-1" style={{flex:"none"}}>
                  {!pendingAuthReady && (
                    <Btn variant="default" size="sm" onClick={authorizePendingConnectorAction}>
                      {pendingAuthStatus === "opening" ? "Opening..." : "Authorize now"}
                    </Btn>
                  )}
                  <Btn variant="soft" size="sm" onClick={refreshPendingConnectorAuthorization}>Refresh authorization</Btn>
                  <Btn variant="primary" size="sm" onClick={retryPendingConnectorAction} disabled={sent || sending}>{sending ? "Sending..." : sent ? "Sent" : "Retry send"}</Btn>
                </div>
              </div>
            )}
            {!sent && (
              <div className="row gap-2 card" style={{marginTop:12,padding:"7px 8px 7px 14px"}}>
                <I.sparkle size={16} style={{color:"var(--accent)",flex:"none"}}/>
                <input value={rewrite} onChange={e=>setRewrite(e.target.value)} onKeyDown={e=>e.key==="Enter"&&askRewrite()}
                  placeholder="Tell the Agent how to revise — e.g. “warmer, mention the team offsite”"
                  disabled={sending || regen}
                  style={{flex:1,background:"none",border:"none",outline:"none",fontSize:13}}/>
                <Btn variant="soft" size="sm" iconR={I.arrowR} onClick={askRewrite} disabled={sending || regen || !rewrite.trim()}>Rewrite</Btn>
              </div>
            )}
          </div>
        </div>

        {/* reasoning rail */}
        <div className="scroll" style={{flex:"none",width:300,borderLeft:"1px solid var(--border-soft)",padding:"20px 18px 40px",background:"var(--bg-sink)"}}>
          <div className="row gap-2" style={{marginBottom:14}}>
            <AgentMark size={24} glow/>
            <span style={{fontSize:13,fontWeight:600}}>Draft context</span>
          </div>

          <Section label={agentRuntimeRun ? "Context supplied to the runtime" : "Available source context"}>
            {[["Source",DATA.sources[m.source]?.label || m.source],
              ["Subject",m.subject],
              ["Suggested action",m.action || "Confirm next step"],
              ...(agentRuntimeRun?.runId ? [["Runtime run", `${agentRuntimeRun.runtime || "codex_cli"} · ${agentRuntimeRun.runId}`]] : [])].map(([k,v])=>(
              <div key={k} className="row gap-2" style={{padding:"7px 0",borderBottom:"1px solid var(--border-soft)"}}>
                <I.check size={14} style={{color:"var(--accent)",flex:"none",marginTop:2}}/>
                <div><div style={{fontSize:12.5,fontWeight:500}}>{k}</div><div className="t-meta" style={{fontSize:11}}>{v}</div></div>
              </div>
            ))}
          </Section>

          <LarkMessageWaterfall message={m}/>

          <Section label="Contact relationship">
            <div className="row gap-2 card" style={{padding:"10px 12px"}}>
              <Avatar person={m.from} size={30}/>
              <div className="grow"><div style={{fontSize:12.5,fontWeight:550}}>{messageSenderLabel(m)}</div>
                <div className="t-meta" style={{fontSize:11}}>{m.from?.role || DATA.sources[m.source]?.label || "Source message"}</div></div>
            </div>
          </Section>

          <Section label="Review checklist">
            {["Use the live message summary","Ask before external sends","Keep replies concise"].map(p=>(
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
  medium: { label:"Med",  c:"var(--risk-med)",  bg:"var(--risk-med-bg)" },
  low: { label:"Low",  c:"var(--text-3)",    bg:"var(--risk-low-bg)" },
};

function taskPriority(t) {
  return t.priority === "medium" ? "med" : t.priority;
}

function TaskCard({ t, app, board }) {
  const status = app.data.taskState[t.id] || t.status;
  const done = status==="done";
  const priority = taskPriority(t);
  const p = PRIO[priority] || PRIO.low;
  const dueTimestamp = Date.parse(t.due);
  const overdue = Number.isFinite(dueTimestamp) && dueTimestamp < Date.now() && !done;
  const sourceInboxItemId = t.sourceInboxItemId || t.from;
  const srcMsg = app.data.messages.find(m=>m.id===sourceInboxItemId) || app.data.detailItems[sourceInboxItemId];
  const openSourceItem = async () => {
    if (!sourceInboxItemId) return;
    const item = await app.refreshDetail(sourceInboxItemId);
    if (item) app.nav("detail", { id:sourceInboxItemId });
    else app.toast({ tone:"danger", title:"Source item unavailable", body:"The task is still saved. Retry opening its source after reconnecting." });
  };

  const cycle = async (e) => { e.stopPropagation();
    const cur = status==="done"?"todo":"done";
    const updated = await app.setTaskStatus(t.id, cur);
    app.toast(updated
      ? { title: cur==="done"?"Task completed":"Reopened", body:t.title }
      : { tone:"danger", title:"Task update failed", body:"The task was not changed. Try again after reconnecting." });
  };

  return (
    <div className="card pointer msg-card" onClick={openSourceItem}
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
  let tasks = app.data.tasks;
  if (prio) tasks = tasks.filter(t=>taskPriority(t)===prio);
  const byStatus = (s) => tasks.filter(t => (app.data.taskState[t.id]||t.status)===s);
  const total = app.data.tasks.length;

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Tasks" sub={app.data.loadErrors?.tasks || total+" stored tasks · create tasks from inbox items"}>
        <div className="seg">
          <button className={!prio?"on":""} onClick={()=>setPrio(null)}>All</button>
          <button className={prio==="high"?"on":""} onClick={()=>setPrio("high")}>High</button>
          <button className={prio==="med"?"on":""} onClick={()=>setPrio("med")}>Med</button>
        </div>
        <div className="seg">
          <button className={view==="list"?"on":""} onClick={()=>setView("list")}><I.list size={14}/></button>
          <button className={view==="board"?"on":""} onClick={()=>setView("board")}><I.layers size={14}/></button>
        </div>
        <Btn variant="default" icon={I.refresh} onClick={app.refreshTasks}>Refresh</Btn>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        {/* banner */}
        <div className="card anim-up" style={{padding:"13px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:13,
          background:"linear-gradient(100deg,var(--accent-dim),transparent 70%)",borderColor:"var(--accent-line)",maxWidth:view==="list"?920:"none"}}>
          <AgentMark size={32} glow/>
          <div className="grow" style={{fontSize:13}}>
            <span style={{fontWeight:550}}>Track the messages you choose to follow up.</span>
            <span style={{color:"var(--text-2)"}}> Use Convert to task on an inbox item. Tasks keep a link to their source; deadlines are not automatically inferred.</span>
          </div>
        </div>

        {app.data.taskLoading && total===0 ? (
          <div className="card" style={{padding:24,textAlign:"center",color:"var(--text-3)",fontSize:13,maxWidth:920}}>
            <Thinking label="Loading tasks"/>
          </div>
        ) : total===0 ? (
          <div className="card" style={{padding:24,textAlign:"center",color:"var(--text-3)",fontSize:13,maxWidth:920}}>
            {app.data.loadErrors?.tasks ? "Task state is unknown until loading succeeds." : "No tasks yet. Open an inbox item and choose Convert to task."}
          </div>
        ) : view==="list" ? (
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


/* ===========================================================================
   Nerva Inbox — Calendar agenda  → window
   =========================================================================== */

function isLarkCalendarMessage(m) {
  const connectorContext = m.connectorContext || {};
  return m.source === "lark" && (connectorContext.sourceKind === "calendar_event" || connectorContext.eventId);
}

function formatCalendarTime(value) {
  if (!value) return "Time not provided";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { weekday:"short", month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" });
}

function calendarDayKey(value) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return date.toLocaleDateString(undefined, { weekday:"long", month:"short", day:"numeric" });
}

function PageCalendar({ app }) {
  const [syncing, setSyncing] = React.useState(false);
  const calendarItems = app.data.messages
    .filter(m => isLarkCalendarMessage(m) && !app.data.removed[m.id])
    .sort((a,b) => String(a.connectorContext?.start || "").localeCompare(String(b.connectorContext?.start || "")));
  const grouped = calendarItems.reduce((groups, item) => {
    const key = calendarDayKey(item.connectorContext?.start);
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
    return groups;
  }, {});
  const status = app.autoSyncStatus?.calendar;
  const lastChecked = status?.lastChecked ? formatCalendarTime(status.lastChecked) : "not checked yet";

  const syncNow = async () => {
    setSyncing(true);
    const result = await app.syncLarkCalendar?.({ silent:false });
    setSyncing(false);
    return result;
  };

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Calendar" sub={`Feishu/Lark agenda · auto-sync ${app.autoSyncStatus?.enabled ? "on" : "paused"} · last checked ${lastChecked}`}>
        <Btn variant="default" icon={I.refresh} onClick={syncNow} disabled={syncing}>{syncing ? "Syncing..." : "Sync Calendar"}</Btn>
        <Btn variant="soft" icon={I.inbox} onClick={()=>app.nav("inbox")}>Inbox</Btn>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:900,margin:"0 auto"}}>
          <div className="card anim-up" style={{padding:"14px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:13,
            background:"linear-gradient(100deg,var(--accent-dim),transparent 70%)",borderColor:"var(--accent-line)"}}>
            <span className="source-icon" style={{background:"var(--accent-dim)",color:"var(--accent)"}}><I.calendar size={17}/></span>
            <div className="grow" style={{minWidth:0}}>
              <div style={{fontSize:13.5,fontWeight:650}}>Calendar agenda</div>
              <div className="t-meta" style={{lineHeight:1.45}}>
                Nerva pulls Feishu/Lark agenda through local lark-cli. Schedule-impacting writes still require approval.
              </div>
            </div>
            <Badge tone={status?.lastError ? "danger" : "accent"} icon={status?.lastError ? I.alert : I.check}>
              {status?.lastError ? "Sync issue" : "Auto-sync"}
            </Badge>
          </div>

          {status?.lastError && (
            <div style={{display:"flex",gap:10,alignItems:"flex-start",padding:"12px",borderRadius:"var(--r-sm)",border:"1px solid rgba(245,158,11,.28)",background:"rgba(245,158,11,.10)",marginBottom:16}}>
              <I.info size={17} style={{flex:"none",marginTop:1,color:"#b45309"}}/>
              <div style={{minWidth:0}}>
                <div style={{fontSize:13,fontWeight:650,color:"#92400e"}}>Calendar sync needs attention</div>
                <div className="t-meta wrap-anywhere" style={{lineHeight:1.45,color:"#92400e"}}>{status.lastError}</div>
              </div>
            </div>
          )}

          {calendarItems.length === 0 ? (
            <div className="card" style={{padding:28,textAlign:"center",color:"var(--text-3)",fontSize:13}}>
              <I.calendar size={24} style={{color:"var(--text-4)",marginBottom:8}}/>
              <div style={{fontWeight:650,color:"var(--text)",marginBottom:4}}>No calendar events yet</div>
              <div style={{marginBottom:14}}>Run Sync Calendar to pull your Feishu/Lark agenda into Nerva.</div>
              <Btn variant="primary" icon={I.refresh} onClick={syncNow} disabled={syncing}>{syncing ? "Syncing..." : "Sync Calendar"}</Btn>
            </div>
          ) : (
            Object.entries(grouped).map(([day, items]) => (
              <section key={day} style={{marginBottom:24}}>
                <div className="row gap-2" style={{marginBottom:10}}>
                  <span className="dot" style={{background:"var(--accent)"}}></span>
                  <span style={{fontSize:12.5,fontWeight:650}}>{day}</span>
                  <span className="mono" style={{fontSize:11,color:"var(--text-4)"}}>{items.length}</span>
                  <span className="grow" style={{height:1,background:"var(--border-soft)",marginLeft:4}}></span>
                </div>
                <div className="col gap-2">
                  {items.map(item => {
                    const context = item.connectorContext || {};
                    return (
                      <button key={item.id} className="card pointer msg-card" onClick={()=>app.nav("detail", { id:item.id })}
                        style={{padding:14,textAlign:"left",display:"grid",gridTemplateColumns:"minmax(132px,180px) 1fr auto",gap:14,alignItems:"start"}}>
                        <div>
                          <div className="mono" style={{fontSize:11,color:"var(--accent)",fontWeight:650}}>{formatCalendarTime(context.start)}</div>
                          {context.end && <div className="t-meta" style={{marginTop:3}}>Ends {formatCalendarTime(context.end)}</div>}
                        </div>
                        <div style={{minWidth:0}}>
                          <div className="wrap-ell" style={{fontSize:14,fontWeight:700,marginBottom:5}}>{item.subject}</div>
                          <div className="t-meta wrap-ell">{context.location || item.summary}</div>
                          <div className="row gap-1" style={{marginTop:8}}>
                            {context.eventId && <span className="badge badge-neutral mono">Event ID {context.eventId}</span>}
                            {context.calendarId && <span className="badge badge-neutral mono">Calendar {context.calendarId}</span>}
                          </div>
                        </div>
                        <I.arrowR size={16} style={{color:"var(--text-4)",marginTop:2}}/>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}



/* ===========================================================================
   Nerva Inbox — Service Agent (multi-step run)  → window
   =========================================================================== */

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
  const serviceEvents = app.data.activity.filter(a => a.action === "agent_run" || a.tool === "Service Agent");
  const connectorSummary = app.data.connectorAccounts
    .filter(account => account.status === "connected")
    .map(account => account.label)
    .join(", ");
  const [running, setRunning] = React.useState(false);
  const startServiceRun = async () => {
    if (running) return;
    setRunning(true);
    try {
      const output = await runAgentText("Summarize the supplied connector status. Do not infer unlisted capabilities or claim any action was executed.", {
        purpose:"service_agent_status",
        connectedSources:connectorSummary,
        serviceEventCount:serviceEvents.length,
        releaseScope:"Single-owner email forwarding and RSS review, manual inbox tasks and snooze, on-demand drafts. Production external actions are disabled."
      });
      app.toast({ icon:"agent", title:"Runtime review completed", body:output.slice(0, 180) });
    } catch (error) {
      app.toast({ tone:"danger", title:"Runtime review failed", body:error.message || "Agent runtime failed" });
    } finally {
      setRunning(false);
      await app.refreshActivity?.();
    }
  };

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Service Agent" sub="On-demand runtime reviews · no autonomous service execution">
        <Btn variant="default" icon={I.refresh} onClick={app.refreshActivity}>Refresh</Btn>
        <Btn variant="primary" icon={I.plus} onClick={startServiceRun}>{running ? "Running..." : "New request"}</Btn>
      </Topbar>

      <div className="scroll grow" style={{padding:"22px 26px 60px"}}>
        <div style={{maxWidth:780,margin:"0 auto"}}>
          <div className="card anim-up" style={{padding:22,borderColor:"var(--border-soft)"}}>
            <div className="row gap-3" style={{alignItems:"flex-start"}}>
              <span style={{width:42,height:42,borderRadius:"var(--r-md)",background:"var(--panel-2)",display:"grid",placeItems:"center",color:"var(--text-3)",flex:"none"}}>
                <I.zap size={22}/>
              </span>
              <div className="grow">
                <h2 className="t-h1" style={{fontSize:18,marginBottom:6}}>On-demand runtime reviews</h2>
                <p className="t-2" style={{fontSize:13,lineHeight:1.55,marginBottom:14}}>
                  Request a review using the configured runtime. This screen does not run background services or carry out the recommended next steps. Open Activity to inspect recorded runs.
                </p>
                <div className="row gap-2" style={{flexWrap:"wrap"}}>
                  <Btn variant="default" icon={I.shield} onClick={()=>app.nav("activity")}>View activity</Btn>
                  <Btn variant="soft" icon={I.link} onClick={()=>app.nav("onboarding")}>Manage connectors</Btn>
                </div>
              </div>
            </div>
          </div>

          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12,marginTop:14}}>
            <div className="card" style={{padding:15}}>
              <div className="t-eyebrow" style={{marginBottom:7}}>Connected sources</div>
              <div style={{fontSize:13,color:"var(--text-2)",lineHeight:1.5}}>{connectorSummary || "No live connector status loaded yet"}</div>
            </div>
            <div className="card" style={{padding:15}}>
              <div className="t-eyebrow" style={{marginBottom:7}}>Runtime events</div>
              <div style={{fontSize:13,color:"var(--text-2)",lineHeight:1.5}}>{serviceEvents.length} recorded runtime event{serviceEvents.length===1?"":"s"} in activity log</div>
            </div>
            <div className="card" style={{padding:15}}>
              <div className="t-eyebrow" style={{marginBottom:7}}>Current scope</div>
              <div style={{fontSize:13,color:"var(--text-2)",lineHeight:1.5}}>Forwarded email and RSS review, inbox tasks and snooze, requested drafts</div>
            </div>
          </div>

          {serviceEvents.length > 0 && (
            <div className="card" style={{padding:16,marginTop:14}}>
              <div className="t-eyebrow" style={{marginBottom:10}}>Recent service events</div>
              <div className="col gap-2">
                {serviceEvents.slice(0,5).map(event => (
                  <div key={event.id} className="row gap-2" style={{fontSize:12.5,color:"var(--text-2)"}}>
                    <I.zap size={14} style={{color:"var(--accent)",flex:"none"}}/>
                    <span className="grow">{event.what || event.detail}</span>
                    <span className="mono" style={{fontSize:10.5,color:"var(--text-4)"}}>{event.when}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}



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
  const liveMemory = app.data.memory || { rules: [], policyRules: [] };
  const rules = Array.isArray(liveMemory.rules) ? liveMemory.rules : [];
  const policyRules = Array.isArray(liveMemory.policyRules) ? liveMemory.policyRules : [];

  const refresh = async () => {
    const state = await app.refreshMemory();
    app.toast({ icon:"agent", title:"Memory refreshed", body:`${state?.rules?.length || 0} rules · ${state?.policyRules?.length || 0} policy rules` });
  };
  const forgetRule = async (rule) => {
    const next = await fetch("/api/memory", {
      method:"PATCH",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ removeRuleIds:[rule.id] })
    }).then(r=>r.ok ? r.json() : null).catch(()=>null);
    if (next) {
      await app.refreshMemory();
      app.toast({ title:"Memory rule removed", body:rule.text });
    } else {
      app.toast({ tone:"danger", title:"Memory update failed" });
    }
  };

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Agent Memory" sub="What your Agent remembers — and the limits you've set">
        <Badge tone="neutral" icon={I.lock}>Private to you</Badge>
        <button className="btn btn-ghost btn-sm" onClick={refresh}><I.refresh size={13}/>Refresh</button>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:980,margin:"0 auto"}}>
          <div className="card anim-up" style={{padding:"13px 16px",marginBottom:18,display:"flex",alignItems:"center",gap:13,borderColor:"var(--border)"}}>
            <span style={{width:32,height:32,borderRadius:"var(--r-sm)",background:"var(--panel-2)",display:"grid",placeItems:"center",flex:"none"}}><I.shield size={18} style={{color:"var(--text-2)"}}/></span>
            <div className="grow" style={{fontSize:13}}>
              <span style={{fontWeight:600}}>Stored memory and policy notes.</span>
              <span style={{color:"var(--text-2)"}}> Server-side release controls determine which actions can execute. Editing notes does not change those controls.</span>
            </div>
          </div>

          <div style={{marginBottom:20}}>
            <div className="t-eyebrow" style={{marginBottom:10}}>Automation presets · configuration unavailable</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:10}}>
              {DATA.automationLevels.map(l=>{
                const on = false;
                return (
                  <button key={l.id} disabled title="Automation controls are not configurable from this screen"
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

          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(320px,1fr))",gap:16}} className="mem-grid">
            <MemCard icon={I.brain} title="Memory rules" sub={app.data.memoryLoading ? "Loading from /api/memory" : `${rules.length} active rules`}>
              {rules.length === 0 ? (
                <div className="empty-state" style={{padding:"14px 0",fontSize:13,color:"var(--text-3)"}}>No memory rules are stored yet.</div>
              ) : rules.map(rule=>(
                <MemRow key={rule.id} onDelete={()=>forgetRule(rule)}>
                  <div className="row gap-2">
                    <span className="badge badge-neutral mono">{rule.kind || "rule"}</span>
                    <span className="grow" style={{fontSize:12.5,color:"var(--text-2)",lineHeight:1.5}}>{rule.text}</span>
                  </div>
                </MemRow>
              ))}
            </MemCard>

            <MemCard icon={I.shield} title="Policy rules" sub={`${policyRules.length} stored policy notes`}>
              {policyRules.length === 0 ? (
                <div className="empty-state" style={{padding:"14px 0",fontSize:13,color:"var(--text-3)"}}>No policy rules are configured yet.</div>
              ) : policyRules.map(rule=>(
                <MemRow key={rule.id}>
                  <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto minmax(0,1fr)",gap:9,alignItems:"center"}}>
                    <span className="mono wrap-ell" style={{fontSize:12,color:"var(--text-2)"}}>{rule.trigger}</span>
                    <I.arrowR size={13} style={{color:"var(--text-4)"}}/>
                    <span className="mono wrap-ell" style={{fontSize:12,color:"var(--accent)"}}>{rule.outcome}</span>
                  </div>
                </MemRow>
              ))}
            </MemCard>
          </div>
        </div>
      </div>
    </div>
  );
}



/* ===========================================================================
   Nerva Inbox — Agent Activity / Audit Log  → window
   =========================================================================== */

const ACT = {
  read:    { label:"Read",    icon:I.eye,     c:"var(--text-3)" },
  ignored: { label:"Ignored", icon:I.check,   c:"var(--text-3)" },
  draft:   { label:"Drafted", icon:I.pen,     c:"var(--info)" },
  send:    { label:"Sent",    icon:I.send,    c:"var(--accent)" },
  sent:    { label:"Sent",    icon:I.send,    c:"var(--accent)" },
  tool:    { label:"Tool",    icon:I.zap,     c:"var(--accent)" },
  archive: { label:"Archived",icon:I.archive, c:"var(--text-3)" },
  archived:{ label:"Archived",icon:I.archive, c:"var(--text-3)" },
  converted_to_task:{ label:"Task created",icon:I.task, c:"var(--accent)" },
  snoozed:{ label:"Snoozed",icon:I.snooze, c:"var(--text-3)" },
  restored:{ label:"Restored",icon:I.undo, c:"var(--accent)" },
  connector_sync: { label:"Synced", icon:I.refresh, c:"var(--accent)" },
  external_write_requested: { label:"Write requested", icon:I.shield, c:"var(--risk-med)" },
  external_write_blocked: { label:"Blocked", icon:I.lock, c:"var(--risk-med)" },
  external_write: { label:"External write", icon:I.send, c:"var(--accent)" },
  handled_after_send: { label:"Handled", icon:I.check, c:"var(--accent)" },
  local_automation_requested: { label:"Local app", icon:I.zap, c:"var(--risk-med)" },
  local_automation_claimed: { label:"Local app", icon:I.zap, c:"var(--risk-med)" },
  local_automation_prepared: { label:"Local target checked", icon:I.check, c:"var(--info)" },
  local_automation_completed: { label:"Local app sent", icon:I.check, c:"var(--accent)" },
  local_automation_failed: { label:"Local app failed", icon:I.alert, c:"var(--risk-med)" },
  approval_created: { label:"Approval needed", icon:I.shield, c:"var(--risk-med)" },
  approved: { label:"Approved", icon:I.check, c:"var(--accent)" },
  rejected: { label:"Rejected", icon:I.undo, c:"var(--risk-med)" },
  agent_run: { label:"Agent run", icon:I.zap, c:"var(--accent)" },
  task_update: { label:"Task update", icon:I.task, c:"var(--text-3)" },
};
const APPROVED = {
  auto:    { label:"Auto-approved", c:"var(--accent)", icon:I.sparkle },
  pending: { label:"Awaiting you",  c:"var(--risk-med)", icon:I.clock },
  none:    { label:"No action",     c:"var(--text-4)", icon:I.eye },
  "n/a":   { label:"No action",     c:"var(--text-4)", icon:I.eye },
};

function normalizeAudit(a) {
  const action = a.action || "tool";
  const approval = a.approved || a.approval || "n/a";
  return {
    id: a.id,
    when: a.createdAt || (a.when === "now" ? "Unknown time" : a.when) || "Unknown time",
    action,
    risk: a.risk === "medium" ? "med" : (a.risk || "low"),
    approved: approval,
    what: a.what || a.detail || action,
    detail: a.detail || a.what || "",
    ref: a.ref || a.referenceId,
    referenceId: a.referenceId,
    actionId: a.actionId,
    localFallback: a.localFallback,
    workerOutput: a.workerOutput,
    tool: a.tool || (action.startsWith("external_write") ? "Connector" : action.startsWith("local_automation") ? "Local bridge" : "Nerva")
  };
}

function AuditRow({ a, app, idx }) {
  const act = ACT[a.action] || ACT.tool;
  const ap = APPROVED[a.approved] || APPROVED["n/a"];
  const msg = app.data.messages.find(m=>m.id===a.ref);
  const [busy, setBusy] = React.useState(null);
  const [pendingActivityAuthAction, setPendingActivityAuthAction] = React.useState(null);
  const [pendingActivityAuthStatus, setPendingActivityAuthStatus] = React.useState("needed");
  const [pendingActivityActionId, setPendingActivityActionId] = React.useState(null);
  const [activityLocalRunId, setActivityLocalRunId] = React.useState("");
  const [activityLocalRun, setActivityLocalRun] = React.useState(null);
  const [activityLocalStatus, setActivityLocalStatus] = React.useState("idle");
  const approvalPending = a.action === "approval_created" && a.approved === "pending" && a.ref;
  const activityAuthLabel = (action) => {
    if (action?.scopeKind === "calendar_read") return "Calendar read permission";
    if (action?.scopeKind === "im_read") return "IM read permission";
    if (action?.scopeKind === "im_send") return "IM send permission";
    if (action?.scopeKind === "mail_read") return "Feishu Mail read permission";
    return "Calendar write permission";
  };
  const handleActivityExecutionResult = async (executeResponse, result, description) => {
    if (result?.authAction?.provider === "lark") {
      setPendingActivityAuthAction(result.authAction);
      setPendingActivityAuthStatus("needed");
      app.toast({
        tone:"danger",
        title:"Feishu authorization needed",
        body:`${activityAuthLabel(result.authAction)} is missing. Use the Activity authorization button, then retry execution.`
      });
    } else if (executeResponse?.ok) {
      setPendingActivityAuthAction(null);
      setPendingActivityAuthStatus("needed");
      setPendingActivityActionId(null);
      app.toast({ icon:"agent", title:"Approved and executed", body:`${description} · logged to Activity` });
    } else {
      app.toast({ tone:"danger", title:"Approved, but execution failed", body:result?.error || "Connector action did not execute" });
    }
  };
  const approveActivityApproval = async () => {
    if (!approvalPending || busy) return;
    setBusy("approve");
    const approvalResponse = await fetch(`/api/approvals/${a.ref}/approve`, { method:"POST" }).catch(()=>null);
    const approval = await approvalResponse?.json().catch(()=>null);
    if (!approvalResponse?.ok || !approval?.actionId) {
      app.toast({ tone:"danger", title:"Approval failed", body:approval?.error || "Could not approve this connector action" });
      await app.refreshActivity?.();
      setBusy(null);
      return;
    }
    const executeResponse = await fetch(`/api/connector-actions/${approval.actionId}/execute`, { method:"POST" }).catch(()=>null);
    const result = await executeResponse?.json().catch(()=>null);
    if (result?.authAction?.provider === "lark") setPendingActivityActionId(approval.actionId);
    await handleActivityExecutionResult(executeResponse, result, approval.description);
    await app.refreshActivity?.();
    setBusy(null);
  };
  const authorizeActivityConnectorAction = async () => {
    if (!pendingActivityAuthAction || busy) return;
    setBusy("authorize");
    setPendingActivityAuthStatus("opening");
    const result = await app.startConnectorAuth?.(pendingActivityAuthAction);
    setPendingActivityAuthStatus(result?.verificationUrl ? "pending" : "failed");
    setBusy(null);
  };
  const refreshActivityConnectorAuthorization = async () => {
    if (!pendingActivityAuthAction || busy) return;
    setBusy("refresh-auth");
    const status = await app.refreshConnectorStatus?.("lark");
    const nextStatus = status?.authSession?.status || "pending";
    setPendingActivityAuthStatus(nextStatus);
    app.toast({
      icon:"agent",
      title:nextStatus === "completed" ? "Feishu authorization completed" : nextStatus === "failed" ? "Feishu authorization failed" : "Authorization pending",
      body:nextStatus === "completed"
        ? "Retry the Activity connector action."
        : status?.authSession?.error || "Complete approval in Feishu, then refresh again."
    });
    setBusy(null);
  };
  const retryActivityConnectorAction = async () => {
    if (!pendingActivityActionId || busy) return;
    setBusy("retry");
    await app.refreshConnectorStatus?.("lark");
    const executeResponse = await fetch(`/api/connector-actions/${pendingActivityActionId}/execute`, { method:"POST" }).catch(()=>null);
    const result = await executeResponse?.json().catch(()=>null);
    await handleActivityExecutionResult(executeResponse, result, "Connector action");
    await app.refreshActivity?.();
    setBusy(null);
  };
  const queueActivityLocalFallback = async () => {
    if (!a.localFallback || busy || ["queued_for_bridge","requires_local_bridge","running","completed"].includes(activityLocalStatus)) return;
    setBusy("local-fallback");
    setActivityLocalStatus("running");
    setActivityLocalRunId("");
    setActivityLocalRun(null);
    const response = await fetch("/api/local-automation/runs", {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ fallback:a.localFallback, queueOnly:true, prepareOnly:true })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (result) setActivityLocalRun(result);
    if (result?.id) setActivityLocalRunId(result.id);
    await app.refreshBridgeStatus?.();
    const nextStatus = response?.ok
      ? result?.status === "completed"
        ? "completed"
        : result?.status === "requires_local_bridge"
          ? "requires_local_bridge"
          : result?.status === "queued_for_bridge"
            ? "queued_for_bridge"
            : "failed"
      : "failed";
    setActivityLocalStatus(nextStatus);
    app.toast(response?.ok
      ? {
          icon:"agent",
          title:nextStatus === "completed" ? "Sent with local app" : nextStatus === "requires_local_bridge" ? "Local bridge needed" : "Target check queued",
          body:`${a.localFallback.label} · ${a.localFallback.target?.displayName || "target conversation"}`
        }
      : {
          tone:"danger",
          title:"Local fallback queue failed",
          body:result?.error || "Could not queue this desktop action"
        });
    await app.refreshActivity?.();
    setBusy(null);
  };
  React.useEffect(() => {
    if (!activityLocalRunId || !["queued_for_bridge","requires_local_bridge","running"].includes(activityLocalStatus)) return undefined;
    let cancelled = false;
    const poll = async () => {
      const result = await fetch(`/api/local-automation/runs/${encodeURIComponent(activityLocalRunId)}`)
        .then(r=>r.ok ? r.json() : null)
        .catch(()=>null);
      if (cancelled || !result) return;
      setActivityLocalRun(result);
      if (result.status === "prepared") {
        setActivityLocalStatus("prepared");
        app.toast({
          icon:"agent",
          title:"Local target checked",
          body:`${a.localFallback?.target?.displayName || "target conversation"} is open in the local app. Use the draft flow to send after review.`
        });
        await app.refreshActivity?.();
        return;
      }
      if (result.status === "completed") {
        setActivityLocalStatus("completed");
        app.toast({
          icon:"agent",
          title:"Local app send completed",
          body:`${a.localFallback?.label || "Desktop send"} · ${a.localFallback?.target?.displayName || "target conversation"}`
        });
        await app.refreshActivity?.();
        return;
      }
      if (result.status === "failed") {
        setActivityLocalStatus("failed");
        app.toast({ tone:"danger", title:"Local automation failed", body:localAutomationFailureText(result) });
        await app.refreshActivity?.();
        return;
      }
      setActivityLocalStatus(result.status || "queued_for_bridge");
    };
    const timer = window.setInterval(poll, 2500);
    poll();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activityLocalRunId, activityLocalStatus, a.localFallback, app]);
  React.useEffect(() => {
    if (!pendingActivityAuthAction || pendingActivityAuthStatus !== "pending") return undefined;
    let cancelled = false;
    const poll = async () => {
      const status = await app.refreshConnectorStatus?.("lark");
      if (cancelled) return;
      setPendingActivityAuthStatus(status?.authSession?.status || "pending");
    };
    const timer = window.setInterval(poll, 3000);
    poll();
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [pendingActivityAuthAction, pendingActivityAuthStatus, app.refreshConnectorStatus]);
  const rejectActivityApproval = async () => {
    if (!approvalPending || busy) return;
    setBusy("reject");
    const response = await fetch(`/api/approvals/${a.ref}/reject`, { method:"POST" }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    app.toast(response?.ok
      ? { icon:"agent", title:"Approval rejected", body:result?.description || "Connector action will not execute" }
      : { tone:"danger", title:"Reject failed", body:result?.error || "Could not reject this approval" });
    await app.refreshActivity?.();
    setBusy(null);
  };
  const activityLocalFailureStage = activityLocalRun?.workerOutput?.stage || activityLocalRun?.stage || "";
  const activityLocalFailureMessage = localAutomationFailureText(activityLocalRun);
  const activityLocalRecovery = localAutomationRecoveryText(activityLocalFailureStage);
  const completedWorkerOutput = a.workerOutput && typeof a.workerOutput === "object" ? a.workerOutput : null;
  const completedWorkerStage = completedWorkerOutput?.stage;
  const completedWorkerScreenshot = completedWorkerOutput?.screenshotPath;
  const completedWorkerResult = completedWorkerOutput?.providerResultId || completedWorkerOutput?.messageId;
  const completedWorkerTargetName = completedWorkerOutput?.targetName;
  const completedWorkerScreenshotUrl = completedWorkerScreenshot && a.ref
    ? `/api/local-automation/runs/${encodeURIComponent(a.ref)}/screenshot`
    : "";
  const activityLocalButtonLabel = busy === "local-fallback"
    ? "Queueing"
    : activityLocalStatus === "queued_for_bridge" || activityLocalStatus === "requires_local_bridge" || activityLocalStatus === "running"
      ? "Queued"
      : activityLocalStatus === "prepared"
        ? "Target checked"
      : activityLocalStatus === "completed"
        ? "Completed"
      : activityLocalStatus === "failed"
          ? "Retry target check"
          : "Check local target";
  const activityLocalButtonDisabled = Boolean(busy) || ["queued_for_bridge","requires_local_bridge","running","prepared","completed"].includes(activityLocalStatus);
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
        {a.action === "local_automation_prepared" && (
          <div className="row gap-2 wrap-anywhere" style={{marginTop:7,padding:"7px 9px",border:"1px solid var(--info-line)",borderRadius:8,background:"rgba(59,130,246,.08)",fontSize:11.5,color:"var(--info)",lineHeight:1.45}}>
            <I.check size={14} style={{flex:"none",marginTop:1}}/>
            <span>
              Local target checked
              {completedWorkerTargetName ? ` · target: ${completedWorkerTargetName}` : ""}
              {completedWorkerStage ? ` · ${completedWorkerStage}` : ""}
              {completedWorkerScreenshotUrl ? " · " : ""}
              {completedWorkerScreenshotUrl && <AuthenticatedEvidence url={completedWorkerScreenshotUrl}/>}
            </span>
          </div>
        )}
        {a.action === "local_automation_completed" && (
          <div className="row gap-2 wrap-anywhere" style={{marginTop:7,padding:"7px 9px",border:"1px solid var(--accent-line)",borderRadius:8,background:"var(--accent-dim)",fontSize:11.5,color:"var(--accent)",lineHeight:1.45}}>
            <I.check size={14} style={{flex:"none",marginTop:1}}/>
            <span>
              Local app confirmed
              {completedWorkerTargetName ? ` · target: ${completedWorkerTargetName}` : ""}
              {completedWorkerStage ? ` · ${completedWorkerStage}` : ""}
              {completedWorkerResult ? ` · ${completedWorkerResult}` : ""}
              {completedWorkerScreenshotUrl ? " · " : ""}
              {completedWorkerScreenshotUrl && <AuthenticatedEvidence url={completedWorkerScreenshotUrl}/>}
            </span>
          </div>
        )}
        {a.action === "local_automation_failed" && (
          <div className="row gap-2 wrap-anywhere" style={{marginTop:7,padding:"7px 9px",border:"1px solid rgba(245,158,11,.32)",borderRadius:8,background:"rgba(245,158,11,.10)",fontSize:11.5,color:"#92400e",lineHeight:1.45}}>
            <I.alert size={14} style={{flex:"none",marginTop:1}}/>
            <span>
              Local app failed
              {completedWorkerStage ? ` · ${completedWorkerStage}` : ""}
              {completedWorkerScreenshotUrl ? " · " : ""}
              {completedWorkerScreenshotUrl && <AuthenticatedEvidence url={completedWorkerScreenshotUrl}/>}
            </span>
          </div>
        )}
        {msg && <button className="row gap-1" style={{fontSize:11.5,color:"var(--accent)",marginTop:5}} onClick={()=>app.nav("detail",{id:msg.id})}>
          <I.link size={12}/>View source · {msg.subject.length>34?msg.subject.slice(0,34)+"…":msg.subject}</button>}
        {pendingActivityAuthAction && (
          <div className="row gap-2" style={{marginTop:8,padding:"8px 9px",border:"1px solid rgba(245,158,11,.30)",borderRadius:8,background:"rgba(245,158,11,.10)",alignItems:"flex-start",flexWrap:"wrap"}}>
            <I.alert size={15} style={{color:"#b45309",flex:"none",marginTop:2}}/>
            <div style={{minWidth:180,flex:"1 1 220px"}}>
              <div style={{fontSize:12,fontWeight:650,color:"#92400e"}}>{activityAuthLabel(pendingActivityAuthAction)} needed</div>
              <div className="t-meta" style={{fontSize:11.5,lineHeight:1.4,color:"#b45309"}}>
                {pendingActivityAuthStatus === "completed"
                  ? "Authorization completed. Retry execution."
                  : pendingActivityAuthStatus === "failed"
                    ? "Authorization failed. Open Feishu authorization again."
                    : pendingActivityAuthStatus === "pending"
                      ? "Complete approval in Feishu, refresh status, then retry execution."
                      : pendingActivityAuthStatus === "opening"
                        ? "Opening Feishu authorization..."
                        : "Authorize this Feishu scope, then retry execution."}
              </div>
            </div>
            <div className="row gap-1" style={{flex:"none"}}>
              <button className="btn btn-default btn-sm" disabled={Boolean(busy)} onClick={authorizeActivityConnectorAction}>
                {busy === "authorize" ? "Opening" : "Authorize in Feishu"}
              </button>
              <button className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={refreshActivityConnectorAuthorization}>Refresh authorization</button>
              <button className="btn btn-primary btn-sm" disabled={Boolean(busy) || !pendingActivityActionId} onClick={retryActivityConnectorAction}>
                {busy === "retry" ? "Retrying" : "Retry execute"}
              </button>
            </div>
          </div>
        )}
        {a.localFallback && (
          <div className="row gap-2" style={{marginTop:8,padding:"8px 9px",border:"1px solid rgba(245,158,11,.30)",borderRadius:8,background:"rgba(245,158,11,.10)",alignItems:"flex-start",flexWrap:"wrap"}}>
            <I.zap size={15} style={{color:"#b45309",flex:"none",marginTop:2}}/>
            <div style={{minWidth:180,flex:"1 1 220px"}}>
              <div style={{fontSize:12,fontWeight:650,color:"#92400e"}}>{a.localFallback.label}</div>
              <div className="t-meta" style={{fontSize:11.5,lineHeight:1.4,color:"#b45309"}}>
                {a.localFallback.reason}
              </div>
              <div className="t-meta" style={{fontSize:11.5,lineHeight:1.4,color:"#92400e",marginTop:3}}>
                Target: {a.localFallback.target?.displayName || "conversation name required"}
              </div>
              {activityLocalStatus !== "idle" && (
                <div className="t-meta" style={{fontSize:11.5,lineHeight:1.4,color:activityLocalStatus === "failed" ? "#b45309" : "var(--text-3)",marginTop:5}}>
                  Local bridge: {activityLocalStatus.replaceAll("_", " ")}
                  {activityLocalRun?.id ? ` · ${activityLocalRun.id}` : ""}
                </div>
              )}
              {activityLocalStatus === "failed" && (
                <div className="t-meta" style={{fontSize:11.5,lineHeight:1.45,color:"#b45309",marginTop:4}}>
                  {activityLocalFailureMessage}
                  <br/>
                  {activityLocalRecovery}
                </div>
              )}
            </div>
            <button className="btn btn-primary btn-sm" disabled={activityLocalButtonDisabled} onClick={queueActivityLocalFallback}>
              {activityLocalButtonLabel}
            </button>
          </div>
        )}
      </div>
      <div className="col gap-2" style={{alignItems:"flex-end",flex:"none"}}>
        <RiskBadge level={a.risk}/>
        <span className="row gap-1" style={{fontSize:11,color:ap.c,fontWeight:500}}><ap.icon size={12}/>{ap.label}</span>
        {approvalPending && (
          <div className="row gap-1">
            <button className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={approveActivityApproval}>
              {busy === "approve" ? "Approving" : "Approve"}
            </button>
            <button className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={rejectActivityApproval}>
              {busy === "reject" ? "Rejecting" : "Reject"}
            </button>
          </div>
        )}
        <span className="t-meta" style={{fontSize:10.5}}>via {a.tool}</span>
      </div>
    </div>
  );
}

function PageActivity({ app }) {
  const [filter, setFilter] = React.useState(null);
  const timeline = app.data.activity;
  const loading = app.data.activityLoading;
  const list = filter ? timeline.filter(a=>{
    if (filter==="pending") return a.approved==="pending";
    if (filter==="acted") return ["send","sent","ignored","archived","tool","archive","connector_sync","external_write","external_write_deduped","handled_after_send","local_automation_prepared","local_automation_completed"].includes(a.action);
    return true;
  }) : timeline;

  const stats = [
    { k:"Stored entries", v:timeline.length },
    { k:"Auto-approved", v:timeline.filter(a=>a.approved==="auto").length },
    { k:"Awaiting you",  v:timeline.filter(a=>a.approved==="pending").length, accent:true },
    { k:"High-risk entries", v:timeline.filter(a=>a.risk==="high").length },
  ];

  return (
    <div className="col" style={{height:"100%"}}>
      <Topbar app={app} title="Activity Log" sub={app.data.loadErrors?.activity || "Recorded connector and inbox activity · external actions may not be reversible"}>
        <div className="seg">
          <button className={!filter?"on":""} onClick={()=>setFilter(null)}>All</button>
          <button className={filter==="acted"?"on":""} onClick={()=>setFilter("acted")}>Actions taken</button>
          <button className={filter==="pending"?"on":""} onClick={()=>setFilter("pending")}>Awaiting you</button>
        </div>
        <Btn variant="default" icon={I.refresh} onClick={app.refreshActivity}>{loading ? "Refreshing" : "Refresh"}</Btn>
        <Btn variant="default" icon={I.doc} disabled title="Audit export is not implemented in this release">Export unavailable</Btn>
      </Topbar>

      <div className="scroll grow" style={{padding:"20px 24px 60px"}}>
        <div style={{maxWidth:860,margin:"0 auto"}}>
          {/* trust banner + stats */}
          <div className="card anim-up" style={{padding:"15px 18px",marginBottom:18,borderColor:"var(--accent-line)",
            background:"linear-gradient(110deg,var(--accent-dim),transparent 65%)"}}>
            <div className="row gap-2" style={{marginBottom:14}}>
              <I.shield size={18} style={{color:"var(--accent)"}}/>
              <span style={{fontSize:13.5,fontWeight:600}}>Review recorded activity.</span>
              <span style={{fontSize:13,color:"var(--text-2)"}}>This is a private release candidate. Confirm uncertain send results in the original app before retrying.</span>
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
              <span className="t-eyebrow">Recorded timeline</span>
              <span className="grow"></span>
              <span className="t-meta" style={{fontSize:11}}>{loading ? "Refreshing…" : `${list.length} entries`}</span>
            </div>
            <div>
              {list.map((a,i)=><AuditRow key={`${a.id}-${i}`} a={a} app={app} idx={i}/>)}
              {list.length===0 && <div style={{padding:30,textAlign:"center",color:"var(--text-3)",fontSize:13}}>{app.data.loadErrors?.activity ? "Activity state is unknown until loading succeeds." : "No entries match this filter"}</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}



/* ===========================================================================
   Nerva Inbox — App root: state, routing, theme, toasts → mounts #root
   =========================================================================== */

function Placeholder({ title }) {
  return <div className="col" style={{height:"100%"}}>
    <div className="grow" style={{display:"grid",placeItems:"center",color:"var(--text-3)"}}>{title} — coming up</div>
  </div>;
}

function appToastForLarkSync(label, result, toast) {
  if (result?.error) {
    toast({ tone:"danger", title:`${label} sync failed`, body:result.error });
    return;
  }
  const count = result?.run?.itemCount ?? result?.workerOutput?.normalizedInboxItems?.length ?? (result?.workerOutput?.normalizedInboxItem ? 1 : 0);
  toast({
    icon:"agent",
    title:`${label} synced`,
    body: count ? `${count} new item${count === 1 ? "" : "s"}` : "No new items"
  });
}

function formatNextAutoSync(status) {
  if (!status?.enabled) return "paused";
  const candidates = [
    status.im?.lastChecked ? Date.parse(status.im.lastChecked) + 60_000 : Date.now(),
    status.calendar?.lastChecked ? Date.parse(status.calendar.lastChecked) + 300_000 : Date.now()
  ].filter(Number.isFinite);
  if (!candidates.length) return "soon";
  const nextAt = Math.min(...candidates);
  const delta = Math.max(0, nextAt - Date.now());
  if (delta < 5_000) return "soon";
  const seconds = Math.ceil(delta / 1000);
  if (seconds < 60) return `in ${seconds}s`;
  return `in ${Math.ceil(seconds / 60)}m`;
}

let _tid = 0;

async function readApiResponse(response) {
  if (!response.ok) {
    throw new Error(response.status === 401 || response.status === 403 ? "Access was denied. Unlock the workspace with a valid token." : `Request failed (${response.status}). Retry after the service recovers.`);
  }
  return response.json();
}

function installAccessTokenFetch() {
  if (typeof window === "undefined") return "";
  const location = new URL(window.location.href);
  const fragment = new URLSearchParams(location.hash.slice(1));
  const incomingToken = fragment.get("token")?.trim() || location.searchParams.get("token")?.trim() || "";
  let token = incomingToken || window.__nervaAccessToken || "";
  try {
    token ||= window.sessionStorage.getItem("nerva-access-token") || "";
    if (incomingToken) window.sessionStorage.setItem("nerva-access-token", incomingToken);
  } catch {
    // Keep access in memory when browser storage is unavailable.
  }
  if (location.searchParams.has("token") || fragment.has("token")) {
    location.searchParams.delete("token");
    if (fragment.has("token")) {
      fragment.delete("token");
      location.hash = fragment.toString();
    }
    const cleanURL = `${location.pathname}${location.search}${location.hash}`;
    window.__nervaCleanAccessURL = cleanURL;
    window.history.replaceState(null, "", cleanURL);
  }
  window.__nervaAccessToken = token;
  if (window.__nervaAccessTokenFetchInstalled) {
    return token;
  }
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const requestUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
    const url = typeof requestUrl === "string" ? new URL(requestUrl, window.location.origin) : null;
    if (url?.origin === window.location.origin && url.pathname.startsWith("/api/")) {
      url.searchParams.delete("token");
      const headers = new Headers(input instanceof Request ? input.headers : undefined);
      if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
      if (window.__nervaAccessToken) headers.set("x-nerva-token", window.__nervaAccessToken);
      const options = { ...init, headers, redirect:"error", referrerPolicy:"no-referrer" };
      if (input instanceof Request) return originalFetch(new Request(url, new Request(input, options)));
      return originalFetch(`${url.pathname}${url.search}${url.hash}`, options);
    }
    return originalFetch(input, init);
  };
  window.__nervaAccessTokenFetchInstalled = true;
  return token;
}

async function authenticateAccessToken(value) {
  const token = String(value || "").trim();
  if (!token) throw new Error("Enter an access token.");
  const previousToken = window.__nervaAccessToken || "";
  window.__nervaAccessToken = token;
  try {
    const status = await fetch("/api/bridge/status", { cache:"no-store" }).then(readApiResponse);
    if (!status?.bridgeId || status.status === "demo") throw new Error("Access was denied. Check the token and try again.");
    window.sessionStorage.setItem("nerva-access-token", token);
    return token;
  } catch (error) {
    window.__nervaAccessToken = previousToken;
    throw error;
  }
}

function AccessUnlock({ app }) {
  const [token, setToken] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const submit = async event => {
    event.preventDefault();
    if (busy || !token.trim()) return;
    setBusy(true);
    setError("");
    try {
      await app.unlockAccess(token);
      setToken("");
    } catch (error) {
      setError(error.message || "Access could not be verified. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return <form onSubmit={submit} className="card" style={{padding:16,marginBottom:24}}>
    <label htmlFor="workspace-access-token" style={{display:"block",fontSize:14,fontWeight:600,marginBottom:6}}>Unlock private workspace</label>
    <p className="t-meta" style={{marginBottom:10}}>Enter the owner access token here, not in the page URL. It is kept in this browser tab for requests to this service.</p>
    <div className="row gap-2" style={{flexWrap:"wrap"}}>
      <input id="workspace-access-token" type="password" autoComplete="current-password" spellCheck={false} value={token} onChange={event=>setToken(event.target.value)} placeholder="Access token" disabled={busy} style={{flex:"1 1 200px",minWidth:0,padding:"9px 11px",border:"1px solid var(--border)",borderRadius:"var(--r-sm)",background:"var(--panel)",color:"var(--text)"}}/>
      <Btn type="submit" variant="primary" icon={I.lock} disabled={busy || !token.trim()}>{busy ? "Checking..." : "Unlock"}</Btn>
    </div>
    {error && <p role="alert" style={{marginTop:8,fontSize:12,color:"var(--risk-high)"}}>{error}</p>}
  </form>;
}

function AuthenticatedEvidence({ url, label="Open evidence", preview=false }) {
  const [objectUrl, setObjectUrl] = React.useState("");
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let active = true;
    let createdUrl = "";
    const controller = new AbortController();
    setObjectUrl("");
    setError("");
    const target = new URL(url, window.location.origin);
    if (target.origin !== window.location.origin || !target.pathname.startsWith("/api/local-automation/runs/")) {
      setError("Evidence URL is not valid");
      return;
    }
    fetch(target.href, { signal:controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Evidence is unavailable or access was denied");
        const blob = await response.blob();
        if (!blob.type.startsWith("image/")) throw new Error("Evidence is not an image");
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(error => { if (active) setError(error.message); });
    return () => {
      active = false;
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [url]);
  if (error) return <span role="status">{error}</span>;
  if (!objectUrl) return <span role="status">Loading evidence...</span>;
  return <a className="link" href={objectUrl} target="_blank" rel="noreferrer">
    {preview ? <img src={objectUrl} alt={label} style={{display:"block",marginTop:8,width:"min(100%,260px)",aspectRatio:"16 / 9",objectFit:"cover",borderRadius:8}}/> : label}
  </a>;
}

export default function PrototypeApp() {
  const router = useRouter();
  const [accessToken] = React.useState(() => installAccessTokenFetch());
  React.useEffect(() => {
    // Hydration can restore Next's original canonical URL after the initial
    // history scrub. Update the router too, without its internal __NA marker.
    if (window.__nervaCleanAccessURL) {
      const cleanURL = window.__nervaCleanAccessURL;
      delete window.__nervaCleanAccessURL;
      router.replace(cleanURL, { scroll: false });
    }
  }, [router]);
  const [theme, setTheme] = React.useState("light");
  const [route, setRoute] = React.useState({ page:"onboarding", params:{} });
  const [inboxFilter, setInboxFilter] = React.useState(null);
  const [palette, setPalette] = React.useState(false);
  const [toasts, setToasts] = React.useState([]);
  const [automation, setAutomation] = React.useState("auto");

  // mutable message/task state
  const [inboxItems, setInboxItems] = React.useState([]);
  const [taskItems, setTaskItems] = React.useState([]);
  const [connectorAccounts, setConnectorAccounts] = React.useState([]);
  const [detailItems, setDetailItems] = React.useState({});
  const [activityItems, setActivityItems] = React.useState([]);
  const [memoryState, setMemoryState] = React.useState({ rules: [], policyRules: [] });
  const [bridgeStatus, setBridgeStatus] = React.useState(null);
  const [inboxLoading, setInboxLoading] = React.useState(false);
  const [taskLoading, setTaskLoading] = React.useState(false);
  const [activityLoading, setActivityLoading] = React.useState(false);
  const [memoryLoading, setMemoryLoading] = React.useState(false);
  const [loadErrors, setLoadErrors] = React.useState({});
  const [autoSyncStatus, setAutoSyncStatus] = React.useState({
    enabled: true,
    im: { running:false, lastChecked:null, lastError:null },
    calendar: { running:false, lastChecked:null, lastError:null }
  });
  const [msgState, setMsgState] = React.useState({});
  const [removed, setRemoved] = React.useState({});
  const [taskState, setTaskState] = React.useState({});
  const larkIMSyncRunning = React.useRef(false);
  const larkCalendarSyncRunning = React.useRef(false);

  const refreshInbox = React.useCallback(async () => {
    setInboxLoading(true);
    try {
      const items = await fetch("/api/inbox").then(readApiResponse);
      if (!Array.isArray(items)) throw new Error("The service returned an invalid inbox response.");
      setInboxItems(items);
      setRemoved({});
      setLoadErrors(errors=>({ ...errors, inbox:null }));
      return items;
    } catch (error) {
      setLoadErrors(errors=>({ ...errors, inbox:error.message || "Network unavailable." }));
      return null;
    } finally {
      setInboxLoading(false);
    }
  }, []);

  const refreshTasks = React.useCallback(async () => {
    setTaskLoading(true);
    try {
      const items = await fetch("/api/tasks").then(readApiResponse);
      if (!Array.isArray(items)) throw new Error("The service returned an invalid tasks response.");
      setTaskItems(items);
      setLoadErrors(errors=>({ ...errors, tasks:null }));
      return items;
    } catch (error) {
      setLoadErrors(errors=>({ ...errors, tasks:error.message || "Network unavailable." }));
      return null;
    } finally {
      setTaskLoading(false);
    }
  }, []);

  const refreshDetail = React.useCallback(async (detailId) => {
    const item = await fetch(`/api/inbox/${detailId}`).then(r=>r.ok ? r.json() : null).catch(()=>null);
    if (item?.id) {
      setDetailItems(items => ({ ...items, [item.id]: item }));
      setInboxItems(items => items.map(existing => existing.id === item.id ? { ...existing, ...item } : existing));
    }
    return item;
  }, []);

  const refreshActivity = React.useCallback(async () => {
    setActivityLoading(true);
    try {
      const items = await fetch("/api/activity").then(readApiResponse);
      if (Array.isArray(items)) {
        const normalized = items.map(normalizeAudit);
        setActivityItems(normalized);
        setLoadErrors(errors=>({ ...errors, activity:null }));
        return normalized;
      }
      throw new Error("The service returned an invalid activity response.");
    } catch (error) {
      setLoadErrors(errors=>({ ...errors, activity:error.message || "Network unavailable." }));
    }
    finally {
      setActivityLoading(false);
    }
    return null;
  }, []);

  const refreshConnectors = React.useCallback(async () => {
    const accounts = await fetch("/api/connectors").then(r=>r.ok ? r.json() : []).catch(()=>[]);
    if (Array.isArray(accounts)) {
      setConnectorAccounts(accounts);
      return accounts;
    }
    return [];
  }, []);

  const refreshBridgeStatus = React.useCallback(async () => {
    const status = await fetch("/api/bridge/status").then(r=>r.ok ? r.json() : null).catch(()=>null);
    if (status) setBridgeStatus(status);
    return status;
  }, []);

  const refreshConnectorStatus = React.useCallback(async (id) => {
    const status = await fetch(`/api/connectors/${id}/status`).then(r=>r.ok ? r.json() : null).catch(()=>null);
    await refreshConnectors();
    return status;
  }, [refreshConnectors]);

  const refreshMemory = React.useCallback(async () => {
    setMemoryLoading(true);
    try {
      const state = await fetch("/api/memory").then(r=>r.ok ? r.json() : null);
      if (state) {
        const normalized = {
          rules: Array.isArray(state.rules) ? state.rules : [],
          policyRules: Array.isArray(state.policyRules) ? state.policyRules : []
        };
        setMemoryState(normalized);
        return normalized;
      }
      return null;
    } catch {
      return null;
    } finally {
      setMemoryLoading(false);
    }
  }, []);

  React.useEffect(() => {
    refreshInbox();
    refreshTasks();
    refreshActivity();
    refreshConnectors();
    refreshBridgeStatus();
    refreshMemory();
  }, [refreshInbox, refreshTasks, refreshActivity, refreshConnectors, refreshBridgeStatus, refreshMemory]);

  React.useEffect(() => {
    if (route.page === "inbox") {
      refreshInbox();
    }
  }, [route.page, refreshInbox]);

  React.useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("nerva-theme", theme);
  }, [theme]);

  // keyboard: ⌘K palette, esc closes
  React.useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="k") { e.preventDefault(); setPalette(p=>!p); }
      if (e.key==="Escape") setPalette(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const dismiss = (id) => setToasts(t => t.filter(x=>x.id!==id));
  const toast = (t) => {
    const id = ++_tid;
    setToasts(list => [...list, { id, ...t }]);
    if (!t.sticky) setTimeout(() => dismiss(id), t.duration||4200);
    return id;
  };

  const nav = (page, params={}) => {
    setRoute({ page, params });
    if (page!=="inbox") setInboxFilter(null);
    const sc = document.querySelector(".main-scroll"); if (sc) sc.scrollTop = 0;
  };

  const toggleTheme = () => setTheme(t => t==="dark"?"light":"dark");
  const unlockAccess = async token => {
    await authenticateAccessToken(token);
    window.location.reload();
  };

  const startConnectorAuth = React.useCallback(async (authAction) => {
    if (authAction?.provider !== "lark") return null;
    const authWindow = window.open("about:blank", "_blank");
    if (authWindow) {
      authWindow.opener = null;
      authWindow.document.title = "Feishu authorization";
      authWindow.document.body.style.fontFamily = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
      authWindow.document.body.style.padding = "24px";
      authWindow.document.body.textContent = "Preparing Feishu/Lark authorization...";
    }
    const response = await fetch(authAction.endpoint || "/api/connectors/lark/auth", {
      method: authAction.method || "POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify(authAction.body || { scopeKind:authAction.scopeKind || "calendar_write" })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    if (result?.verificationUrl) {
      if (authWindow) authWindow.location.href = result.verificationUrl;
      else window.open(result.verificationUrl, "_blank", "noopener,noreferrer");
      toast({ icon:"agent", title:"Feishu authorization opened", body:"Complete approval in Feishu, then retry the connector action." });
    } else {
      if (authWindow) authWindow.close();
      toast({ tone:"danger", title:"Feishu authorization failed", body:larkUserFacingError(result?.error || "Could not start lark-cli auth login") });
    }
    await refreshConnectors();
    return result;
  }, [refreshConnectors]);

  const markRead = (id) => setMsgState(s => ({ ...s, [id]: { ...s[id], read:true } }));
  const confirmSend = async (m, notice) => {
    if (!notice?.providerResultId) {
      toast({ tone:"danger", title:"Send result unconfirmed", body:"No provider receipt was returned. Check the original app; this item is still open." });
      return false;
    }
    setMsgState(s => ({ ...s, [m.id]: { ...s[m.id], sent:true, read:true } }));
    const handled = await fetch(`/api/inbox/${m.id}/handled`, {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({
        action:notice?.action || "sent",
        provider:notice?.provider || m.source,
        providerResultId:notice?.providerResultId,
        actionId:notice?.actionId,
        externalActionId:notice?.externalActionId || notice?.actionId,
        runtimeRunId:notice?.runtimeRunId,
        via:notice?.via
      })
    }).then(r=>r.ok).catch(()=>false);
    if (handled) {
      setRemoved(r => ({ ...r, [m.id]: true }));
      await refreshInbox();
      await refreshActivity();
    } else {
      toast({ tone:"danger", title:"Handled state failed", body:`${m.subject} was sent but could not be removed from the inbox.` });
    }
    toast({ icon:"agent", title:notice?.title || "Reply sent on your behalf", body:notice?.body || `To ${m.from?m.from.name:"recipient"} · logged to Activity` });
    return handled;
  };
  const restoreMsg = async (m) => {
    const restored = await fetch(`/api/inbox/${encodeURIComponent(m.id)}/restore`, { method:"POST" })
      .then(readApiResponse).catch(()=>null);
    if (!restored?.ok) {
      toast({ tone:"danger", title:"Restore failed", body:"The item could not be restored. Retry after reconnecting." });
      return false;
    }
    setRemoved(items=>{ const next = { ...items }; delete next[m.id]; return next; });
    setDetailItems(items=>{ const next = { ...items }; delete next[m.id]; return next; });
    await refreshInbox();
    await refreshActivity();
    toast({ title:"Restored to inbox", body:"This restores the inbox item only; it does not undo any external action." });
    return true;
  };
  const convertToTask = async (m) => {
    const task = await fetch("/api/tasks", {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ inboxItemId:m.id })
    }).then(readApiResponse).catch(()=>null);
    if (!task?.id) {
      toast({ tone:"danger", title:"Task creation failed", body:"The inbox view was not changed. Retry after reconnecting; task creation is idempotent." });
      return null;
    }
    setTaskItems(items=>[task, ...items.filter(item=>item.id !== task.id)]);
    setRemoved(items=>({ ...items, [m.id]:true }));
    await refreshTasks();
    await refreshInbox();
    await refreshActivity();
    toast({ title:"Task saved", body:`${task.title || m.subject} · source item moved out of the inbox` });
    nav("tasks");
    return task;
  };
  const snoozeMsg = async (m) => {
    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const result = await fetch(`/api/inbox/${encodeURIComponent(m.id)}/snooze`, {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ until })
    }).then(readApiResponse).catch(()=>null);
    if (!result?.ok) {
      toast({ tone:"danger", title:"Snooze failed", body:"The inbox view was not changed. Retry after reconnecting." });
      return false;
    }
    setRemoved(items=>({ ...items, [m.id]:true }));
    await refreshInbox();
    await refreshActivity();
    toast({ title:"Snoozed for 1 hour", body:"Returns on the next inbox refresh after the snooze expires. No notification is sent.", duration:12000, undo:()=>restoreMsg(m) });
    if (route.page === "detail") nav("inbox");
    return true;
  };
  const removeMsg = async (m, verb) => {
    if (verb !== "Archived") {
      toast({ tone:"danger", title:"Action unavailable", body:"This action is not implemented. The inbox item has not changed." });
      return;
    }
    const archived = await fetch(`/api/inbox/${m.id}/archive`, { method:"POST" }).then(r=>r.ok).catch(()=>false);
    if (!archived) {
      toast({ tone:"danger", title:"Archive failed", body:m.subject });
      return false;
    }
    setRemoved(r => ({ ...r, [m.id]: true }));
    await refreshInbox();
    await refreshActivity();
    toast({ title:`Archived · ${m.subject}`, body:"Logged to Activity", duration:12000, undo:()=>restoreMsg(m) });
    if (route.page==="detail") nav("inbox");
    return true;
  };

  const ignoreMsg = async (m) => {
    setRemoved(r => ({ ...r, [m.id]: true }));
    const ignored = await fetch(`/api/inbox/${m.id}/ignore`, { method:"POST" }).then(r=>r.ok).catch(()=>false);
    if (ignored) {
      await refreshInbox();
      await refreshActivity();
      toast({ title:`Marked read · ${m.subject}`, body:"Ignored and logged to Activity" });
    } else {
      setRemoved(r=>{ const n={...r}; delete n[m.id]; return n; });
      toast({ tone:"danger", title:"Ignore failed", body:m.subject });
    }
    if (route.page==="detail") nav("inbox");
  };

  const setTaskStatus = async (id, status) => {
    setTaskState(s=>({ ...s, [id]:status }));
    const updated = await fetch(`/api/tasks/${id}`, {
      method:"PATCH",
      headers:{ "content-type":"application/json" },
      body:JSON.stringify({ status })
    }).then(r=>r.ok ? r.json() : null).catch(()=>null);
    if (updated) {
      setTaskItems(items => items.map(item => item.id === id ? updated : item));
      setTaskState(s=>{ const next = { ...s }; delete next[id]; return next; });
      return updated;
    }
    setTaskState(s=>{ const next = { ...s }; delete next[id]; return next; });
    await refreshTasks();
    return null;
  };

  const syncRSS = async () => {
    const result = await fetch("/api/connectors/rss/sync", { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify({ strict:true }) }).then(r=>r.ok ? r.json() : null).catch(()=>null);
    await refreshInbox();
    await refreshActivity();
    await refreshConnectors();
    if (result?.workerOutput?.normalizedInboxItem) {
      toast({ icon:"agent", title:"RSS synced", body:result.workerOutput.normalizedInboxItem.subject });
    } else if (result?.workerOutput?.auditLog?.action === "connector_sync_empty") {
      toast({ icon:"agent", title:"RSS synced", body:"No new feed items" });
    } else {
      toast({ tone:"danger", title:"RSS sync failed", body:result?.error || "Connector did not return an item" });
    }
    return result;
  };

  const syncConnector = React.useCallback(async (provider, payload, options={}) => {
    const response = await fetch(`/api/connectors/${provider}/sync`, {
      method:"POST",
      headers:{ "content-type":"application/json" },
      body: JSON.stringify({ ...payload, strict:true })
    }).catch(()=>null);
    const result = await response?.json().catch(()=>null);
    await refreshInbox();
    await refreshActivity();
    await refreshConnectors();
    return response?.ok ? result : { ...(result || {}), error:result?.error || `Sync failed for ${provider}` };
  }, [refreshInbox, refreshActivity, refreshConnectors]);

  const updateAutoSyncStatus = React.useCallback((kind, patch) => {
    setAutoSyncStatus(status => ({
      ...status,
      [kind]: { ...status[kind], ...patch }
    }));
  }, []);

  const runLarkIMSync = React.useCallback(async (options={}) => {
    if (document.visibilityState === "hidden" && !options.force) return null;
    if (larkIMSyncRunning.current) return null;
    larkIMSyncRunning.current = true;
    updateAutoSyncStatus("im", { running:true, lastError:null });
    const result = await syncConnector("lark", null, options);
    const lastError = result?.error || null;
    updateAutoSyncStatus("im", { running:false, lastChecked:new Date().toISOString(), lastError });
    larkIMSyncRunning.current = false;
    if (!options.silent) {
      appToastForLarkSync("Feishu/Lark messages", result, toast);
    }
    return result;
  }, [syncConnector, updateAutoSyncStatus]);

  const runLarkCalendarSync = React.useCallback(async (options={}) => {
    if (document.visibilityState === "hidden" && !options.force) return null;
    if (larkCalendarSyncRunning.current) return null;
    const calendarPayload = { kind:"calendar", strict:true };
    larkCalendarSyncRunning.current = true;
    updateAutoSyncStatus("calendar", { running:true, lastError:null });
    const result = await syncConnector("lark", calendarPayload, options);
    const lastError = result?.error || null;
    updateAutoSyncStatus("calendar", { running:false, lastChecked:new Date().toISOString(), lastError });
    larkCalendarSyncRunning.current = false;
    if (!options.silent) {
      appToastForLarkSync("Feishu/Lark calendar", result, toast);
    }
    return result;
  }, [syncConnector, updateAutoSyncStatus]);

  const syncConnectedSources = React.useCallback(async () => {
    const connected = connectorAccounts.filter(account => account.status === "connected");
    if (!connected.length) {
      toast({ tone:"danger", title:"No connected sources", body:"Connect at least one source before syncing." });
      return [];
    }
    const results = [];
    for (const account of connected) {
      if (account.id === "lark") {
        results.push(await runLarkIMSync({ silent:true, force:true }));
        results.push(await runLarkCalendarSync({ silent:true, force:true }));
      } else if (account.id === "rss") {
        results.push(await syncConnector("rss", null, { force:true }));
      } else if (account.id === "email") {
        results.push(await syncConnector("email", null, { force:true }));
      }
    }
    const completed = results.filter(Boolean);
    const failures = completed.filter(result => result?.error);
    const itemCount = completed.reduce((sum, result) => {
      const count = result?.run?.itemCount ?? result?.workerOutput?.normalizedInboxItems?.length ?? (result?.workerOutput?.normalizedInboxItem ? 1 : 0);
      return sum + (Number.isFinite(count) ? count : 0);
    }, 0);
    toast({
      tone: failures.length ? "danger" : undefined,
      icon: failures.length ? undefined : "agent",
      title: failures.length ? "Some sources failed to sync" : "Connected sources synced",
      body: failures.length
        ? failures.map(result => result.error).filter(Boolean).slice(0, 2).join(" · ")
        : itemCount ? `${itemCount} new item${itemCount === 1 ? "" : "s"}` : "No new items"
    });
    await refreshInbox();
    await refreshActivity();
    await refreshConnectors();
    return completed;
  }, [connectorAccounts, runLarkIMSync, runLarkCalendarSync, syncConnector, refreshInbox, refreshActivity, refreshConnectors, toast]);

  React.useEffect(() => {
    const runVisibleSync = () => {
      if (document.visibilityState === "hidden") return;
      runLarkIMSync({ silent:true });
      runLarkCalendarSync({ silent:true });
    };
    const imTimer = window.setInterval(runLarkIMSync, 60_000, { silent:true });
    const calendarTimer = window.setInterval(runLarkCalendarSync, 300_000, { silent:true });
    document.addEventListener("visibilitychange", runVisibleSync);
    runVisibleSync();
    return () => {
      window.clearInterval(imTimer);
      window.clearInterval(calendarTimer);
      document.removeEventListener("visibilitychange", runVisibleSync);
    };
  }, [runLarkIMSync, runLarkCalendarSync]);

  const counts = {
    decide: inboxItems.filter(m=>m.group==="decide" && !removed[m.id]).length,
    confirm: inboxItems.filter(m=>m.group==="confirm" && !removed[m.id] && !(msgState[m.id]&&msgState[m.id].sent)).length,
    tasksOpen: taskItems.filter(t=>{ const st=taskState[t.id]||t.status; return st!=="done"; }).length,
  };
  const connectorCounts = {
    connected: connectorAccounts.filter(account => account.status === "connected").length,
    total: connectorAccounts.length || Object.keys(DATA.sources).length
  };

  const data = { messages: inboxItems, detailItems, msgState, removed, tasks: taskItems, taskState, activity: activityItems, connectorAccounts, bridgeStatus, memory: memoryState, inboxLoading, taskLoading, activityLoading, memoryLoading, loadErrors, accessMode: accessToken ? "real" : "demo" };

  const app = {
    theme, toggleTheme, route, nav, inboxFilter, setInboxFilter, palette, setPalette, unlockAccess,
    toast, automation, setAutomation, data, counts, connectorCounts, autoSyncStatus,
    markRead, confirmSend, removeMsg, snoozeMsg, restoreMsg, convertToTask, ignoreMsg, refreshInbox, refreshTasks: () => refreshTasks(), refreshDetail, refreshActivity, refreshConnectors, refreshConnectorStatus, refreshBridgeStatus, refreshMemory, syncRSS, syncConnectedSources,
    syncLarkMessages: (options) => runLarkIMSync({ ...options, force:true }),
    syncLarkCalendar: (options) => runLarkCalendarSync({ ...options, force:true }),
    setTaskStatus, startConnectorAuth,
  };

  const Pages = { onboarding: PageOnboarding, inbox: PageInbox, detail: PageDetail, draft: PageDraft, tasks: PageTasks, calendar: PageCalendar, service: PageService, memory: PageMemory, activity: PageActivity };
  const Current = Pages[route.page] || (() => <Placeholder title={route.page}/>);

  const showShell = route.page !== "onboarding";

  return (
    <div className="app-shell" style={{display:"flex",height:"100vh"}}>
      {showShell && <Sidebar app={app}/>}
      <main className="main-shell grow" style={{minWidth:0,display:"flex",flexDirection:"column",height:"100%",position:"relative"}}>
        <div key={route.page+JSON.stringify(route.params)} className="page-shell anim-in" style={{height:"100%",display:"flex",flexDirection:"column"}}>
          <Current app={app}/>
        </div>
      </main>
      {showShell && <MobileNav app={app}/>}
      {palette && <CommandPalette app={app} onClose={()=>setPalette(false)}/>}
      <Toasts toasts={toasts} dismiss={dismiss}/>
    </div>
  );
}
