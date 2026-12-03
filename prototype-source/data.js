/* ===========================================================================
   Nerva Inbox — mock data
   Persona: Maya Chen, founder/CEO of Ravel (AI eval infra, seed-stage, ~14 ppl)
   All content hand-written to feel like a real high-density founder inbox.
   Exposed on window.DATA
   =========================================================================== */
(function () {
  // ----- people -----------------------------------------------------------
  const P = {
    maya:   { id:"maya",   name:"Maya Chen",        short:"You",          color:"#10a37f", initials:"MC", role:"Founder & CEO, Ravel" },
    ana:    { id:"ana",    name:"Ana Iverson",      short:"Ana",          color:"#6366f1", initials:"AI", role:"Partner, Inflection Capital" },
    devin:  { id:"devin",  name:"Devin Park",       short:"Devin",        color:"#0ea5e9", initials:"DP", role:"CTO & Co-founder, Ravel" },
    priya:  { id:"priya",  name:"Priya Nair",       short:"Priya",        color:"#f59e0b", initials:"PN", role:"Head of Eng, Northwind" },
    tomas:  { id:"tomas",  name:"Tomás Rivera",     short:"Tomás",        color:"#ec4899", initials:"TR", role:"Staff ML, candidate" },
    lena:   { id:"lena",   name:"Lena Abebe",       short:"Lena",         color:"#8b5cf6", initials:"LA", role:"GP, Latitude Ventures" },
    raj:    { id:"raj",    name:"Raj Malhotra",     short:"Raj",          color:"#14b8a6", initials:"RM", role:"VP Data, Cortex Health" },
    sergei: { id:"sergei", name:"Sergei Volkov",    short:"Sergei",       color:"#ef4444", initials:"SV", role:"AWS Enterprise AE" },
    mia:    { id:"mia",    name:"Mia Donovan",      short:"Mia",          color:"#d97706", initials:"MD", role:"Ravel — Design" },
    finn:   { id:"finn",   name:"Finn O'Connor",    short:"Finn",         color:"#3b82f6", initials:"FO", role:"Reporter, The Brief" },
    group1: { id:"group1", name:"Ravel — Founders",  short:"Founders",    color:"#64748b", initials:"RF", role:"3 members", group:true },
    group2: { id:"group2", name:"Seed Investors",    short:"Investors",   color:"#475569", initials:"SI", role:"6 members", group:true },
    support:{ id:"support",name:"Lufthansa Support",short:"Lufthansa",    color:"#0b63ce", initials:"LH", role:"Airline support", group:false },
  };
  const people = P;

  // ----- sources ----------------------------------------------------------
  const sources = {
    email:    { id:"email",    label:"Email",     icon:"mail",     color:"#ea4335", connected:true,  account:"maya@ravel.ai" },
    telegram: { id:"telegram", label:"Telegram",  icon:"telegram", color:"#27a7e7", connected:true,  account:"@mayachen" },
    slack:    { id:"slack",    label:"Slack",     icon:"slack",    color:"#611f69", connected:true,  account:"ravel.slack.com" },
    discord:  { id:"discord",  label:"Discord",   icon:"discord",  color:"#5865f2", connected:true,  account:"Ravel Community" },
    x:        { id:"x",        label:"X",         icon:"x",        color:"#111111", connected:true,  account:"@maya_builds" },
    whatsapp: { id:"whatsapp", label:"WhatsApp",  icon:"whatsapp", color:"#25d366", connected:false, account:"" },
    calendar: { id:"calendar", label:"Calendar",  icon:"calendar", color:"#1a73e8", connected:true,  account:"Google Calendar" },
    notion:   { id:"notion",   label:"Notion",    icon:"notion",   color:"#888888", connected:true,  account:"Ravel HQ" },
    drive:    { id:"drive",    label:"Drive",     icon:"drive",    color:"#1fa463", connected:false, account:"" },
    rss:      { id:"rss",      label:"RSS",       icon:"rss",      color:"#f26522", connected:true,  account:"42 feeds" },
    wechat:   { id:"wechat",   label:"WeChat",    icon:"wechat",   color:"#09b83e", connected:false, account:"" },
  };

  // ----- inbox groups ------------------------------------------------------
  const groups = [
    { id:"decide",  label:"Needs your decision",        hint:"Agent paused — needs a human call", accent:"accent" },
    { id:"confirm", label:"Waiting for your confirmation", hint:"Drafted & ready, awaiting your OK", accent:"info" },
    { id:"handled", label:"Agent handled",               hint:"Done autonomously — for your awareness", accent:"low" },
    { id:"updates", label:"Important updates",           hint:"No action needed, worth knowing", accent:"low" },
    { id:"later",   label:"Read later",                  hint:"Low urgency, saved for downtime", accent:"low" },
    { id:"noise",   label:"Noise archived",              hint:"Auto-filtered — newsletters, promos, bots", accent:"low" },
  ];

  // ----- messages ----------------------------------------------------------
  // group: which inbox bucket · risk: low|med|high
  const messages = [
    {
      id:"m1", group:"decide", source:"email", from:P.ana, when:"9:12 AM", unread:true, star:true,
      subject:"Term sheet — Ravel Seed (revised)",
      preview:"We're ready to move. Attached is the revised term sheet at a $24M post — I bumped the option pool back to 10% as discussed…",
      summary:"Inflection sent a revised seed term sheet: $4.5M on a $24M post-money cap, 10% option pool, pro-rata rights, one board seat. Ana wants a verbal by Friday. This supersedes their first offer ($22M post, 12% pool).",
      judgement:"This is a real, improved offer and aligns with the range you set (≥$23M post). It touches ownership, board composition, and dilution — all high-stakes. I should not respond on your behalf.",
      action:"Review terms & decide — I've prepped a side-by-side vs. Latitude's offer and flagged 2 clauses to negotiate.",
      risk:"high", needsConfirm:true, attachments:["Ravel_SeedTermSheet_v2.pdf"],
      tags:["Fundraise","Board"],
      thread:[
        { who:P.ana,  when:"Mon 4:02 PM", text:"Great talking today. Let me take the pool question back to the partnership and revert with something cleaner." },
        { who:P.maya, when:"Mon 4:18 PM", text:"Appreciate it. The 12% pool was the main sticking point for us — would love to land closer to 10." },
        { who:P.ana,  when:"9:12 AM",     text:"We're ready to move. Attached is the revised term sheet at a $24M post — I bumped the option pool back to 10% as discussed. We'd love a verbal by Friday so we can get docs to legal. Happy to hop on a call if useful." },
      ],
    },
    {
      id:"m2", group:"decide", source:"slack", from:P.devin, channel:"#eng-oncall", when:"8:47 AM", unread:true, star:false,
      subject:"Prod: eval queue backing up (p95 latency 3.2s)",
      preview:"Latency on the eval workers crept up overnight. Not paging yet but customers will notice by EOD. Do we ship the cache fix or roll back v0.9.2?",
      summary:"Devin flags the eval-worker p95 latency rose to 3.2s overnight (normal ~700ms). Two options on the table: ship the in-progress cache fix (risky, untested in prod) or roll back to v0.9.1 (safe, loses the new scoring feature). Northwind's demo is tomorrow 10am.",
      judgement:"This is an engineering trade-off with customer-facing impact the day before a key demo. It's a judgement call about risk appetite that's yours to make. I've gathered the context but won't decide.",
      action:"Decide: ship fix vs. roll back. I can notify Northwind's Priya either way and draft the status note.",
      risk:"high", needsConfirm:true, tags:["Prod","Customer"],
      thread:[
        { who:P.devin, when:"8:47 AM", text:"Latency on the eval workers crept up overnight — p95 is at 3.2s vs the usual ~700ms. Not paging yet but Northwind will notice by EOD, and their demo is tomorrow 10am." },
        { who:P.devin, when:"8:48 AM", text:"Two paths: (1) ship the cache fix I've been on — should fix it but it's untested in prod, or (2) roll back to v0.9.1 which is safe but drops the new scoring feature they asked for. Your call." },
      ],
    },
    {
      id:"m3", group:"confirm", source:"email", from:P.tomas, when:"Yesterday", unread:false, star:false,
      subject:"Re: Ravel — Staff ML role",
      preview:"Thanks so much for the offer! I'm excited. I'd like to ask about the equity refresh and start date before I sign…",
      summary:"Tomás (your top Staff ML candidate) verbally accepted but has two questions before signing: (1) equity refresh policy after year 1, and (2) pushing his start date from Jan 6 to Jan 20. Both are within your stated hiring guardrails.",
      judgement:"Your preferences say candidate questions inside the approved comp band can be answered directly, and a 2-week start shift is pre-approved. I've drafted a warm, specific reply confirming both — ready for your one-tap send.",
      action:"Confirm send of my drafted reply (confirms refresh policy + Jan 20 start).",
      risk:"med", needsConfirm:true, tags:["Hiring"],
      hasDraft:true,
      thread:[
        { who:P.tomas, when:"Yesterday 6:30 PM", text:"Thanks so much for the offer — I'm genuinely excited about Ravel and the eval problem. Two quick things before I sign: how does the equity refresh work after year one, and would it be possible to start Jan 20 instead of Jan 6? Family travel over the holidays." },
      ],
    },
    {
      id:"m4", group:"confirm", source:"telegram", from:P.lena, when:"Yesterday", unread:false, star:false,
      subject:"Intro to Cortex Health?",
      preview:"Saw Ravel's launch — congrats! Would you want a warm intro to Raj at Cortex? They're hunting for eval tooling…",
      summary:"Lena (Latitude GP) offered a warm intro to Raj Malhotra, VP Data at Cortex Health — a strong ICP that's actively shopping for eval tooling. She just needs a yes + a forwardable blurb.",
      judgement:"Warm intros to qualified prospects are clearly in your interest and low-risk. I've drafted a 2-line accept plus a tight forwardable blurb about Ravel. Confirm to send.",
      action:"Confirm send (accepts intro + includes forwardable blurb).",
      risk:"low", needsConfirm:true, tags:["Sales","Intro"],
      hasDraft:true,
      thread:[
        { who:P.lena, when:"Yesterday 2:11 PM", text:"Saw Ravel's launch — congrats, the demo looked sharp! Would you want a warm intro to Raj at Cortex Health? They're actively hunting for eval tooling and I think it's a great fit. Just send me a blurb and I'll connect you." },
      ],
    },
    {
      id:"m5", group:"handled", source:"email", from:P.sergei, when:"7:30 AM", unread:false, star:false,
      subject:"Your AWS credits + EDP renewal",
      summary:"AWS AE Sergei asked to schedule the EDP renewal. Per your rules, I checked the calendar and offered three 30-min slots next week; sent the reply. No commitments made — just scheduling.",
      judgement:"Scheduling within your work hours with no financial commitment is a pre-approved low-risk action. Completed autonomously.",
      action:"Sent 3 slot options · awaiting his pick. I'll add the meeting once he confirms.",
      risk:"low", handledAt:"7:32 AM", tags:["Vendor","Scheduling"],
      thread:[
        { who:P.sergei, when:"7:30 AM", text:"Hi Maya, time to start the EDP renewal conversation — got 30 min next week?" },
        { who:P.maya, when:"7:32 AM", text:"[Sent by Agent] Thanks Sergei! Maya's free Tue 2–2:30, Wed 11–11:30, or Thu 4–4:30 PT. Reply with what works and I'll lock it in.", agent:true },
      ],
    },
    {
      id:"m6", group:"handled", source:"discord", from:P.group1, channel:"Ravel Community", when:"6:50 AM", unread:false, star:false,
      subject:"3 support questions in #help triaged",
      summary:"Three community questions came in overnight. I answered two from the docs (rate limits, SDK install) and escalated one (a possible scoring bug) into a linked task for Devin. Canned answers matched your approved support tone.",
      judgement:"Answering documented questions in the community is pre-approved. The possible bug was escalated rather than answered, since it could be a real defect.",
      action:"2 answered · 1 escalated to task #T-204. Nothing needs you.",
      risk:"low", handledAt:"6:51 AM", tags:["Community","Support"],
    },
    {
      id:"m7", group:"updates", source:"calendar", from:null, when:"6:00 AM", unread:false, star:false,
      subject:"Tomorrow: Northwind demo (10:00–10:45)",
      summary:"Reminder: Northwind technical demo tomorrow 10am with Priya Nair (Head of Eng) + 2 engineers. I pulled their open questions from the last call and the latency thread (see m2) into a prep doc.",
      judgement:"Calendar awareness — no action needed now, but the prod latency issue (m2) directly affects this demo.",
      action:"Prep doc ready in Notion. Linked to the latency decision above.",
      risk:"low", tags:["Calendar","Customer"],
    },
    {
      id:"m8", group:"updates", source:"x", from:P.finn, when:"Yesterday", unread:false, star:false,
      subject:"Press: The Brief wants a quote on AI evals",
      summary:"Finn (reporter at The Brief) DMed asking for a quote for a piece on the AI eval tooling market, deadline Thursday. Mentions Ravel by name alongside two competitors.",
      judgement:"Press touching company positioning is sensitive — your preferences mark media as 'always ask'. I drafted nothing and surfaced it for you. Recommend looping in comms before replying.",
      action:"Flagged only. Want me to draft a holding reply or a quote option?",
      risk:"med", tags:["Press"],
      thread:[
        { who:P.finn, when:"Yesterday 11:40 AM", text:"Hi Maya — writing a piece on the eval tooling market for The Brief (running Friday). Would love a quote from Ravel on where you see model evals heading in 2026. Deadline Thursday EOD. Happy to keep it to 1–2 sentences." },
      ],
    },
    {
      id:"m9", group:"later", source:"rss", from:null, when:"Yesterday", unread:false, star:false,
      subject:"Saved: 3 papers on LLM-as-judge calibration",
      summary:"From your research feeds: 3 new papers on judge-model calibration and eval reliability matched your interests. Saved to read-later, none time-sensitive.",
      judgement:"Matches your 'research' interest profile. Saved, not surfaced as urgent.",
      action:"Saved to Notion reading list.",
      risk:"low", tags:["Research"],
    },
    {
      id:"m10", group:"noise", source:"email", from:null, when:"—", unread:false, star:false,
      subject:"12 promotional & newsletter emails archived",
      summary:"Auto-filtered 12 low-signal messages: 7 newsletters, 3 SaaS promos, 2 'quick question' cold sales emails matching known patterns. Nothing matched your important-contacts list.",
      judgement:"All below your noise threshold and from non-priority senders. Archived per your rules — recoverable anytime.",
      action:"Archived · 0 needed you. Tap to review what was filtered.",
      risk:"low", tags:["Filtered"],
    },
  ];

  // ----- tasks -------------------------------------------------------------
  const tasks = [
    { id:"T-201", title:"Decide on Inflection seed term sheet", from:"m1", contact:P.ana, due:"Fri, Jun 12", priority:"high", status:"todo",
      next:"Compare vs. Latitude offer · negotiate 2 flagged clauses", source:"email" },
    { id:"T-202", title:"Resolve eval-worker latency before Northwind demo", from:"m2", contact:P.devin, due:"Today, 6 PM", priority:"high", status:"in_progress",
      next:"Choose ship-fix vs. rollback · notify Priya", source:"slack" },
    { id:"T-203", title:"Send Tomás offer clarifications & countersign", from:"m3", contact:P.tomas, due:"Tomorrow", priority:"med", status:"waiting",
      next:"Confirm Agent's drafted reply", source:"email" },
    { id:"T-204", title:"Investigate possible scoring bug from community", from:"m6", contact:P.devin, due:"Jun 13", priority:"med", status:"todo",
      next:"Reproduce from user's payload (attached)", source:"discord" },
    { id:"T-205", title:"Reply to The Brief — eval market quote", from:"m8", contact:P.finn, due:"Thu EOD", priority:"med", status:"todo",
      next:"Loop in comms · approve quote", source:"x" },
    { id:"T-206", title:"Confirm AWS EDP renewal meeting", from:"m5", contact:P.sergei, due:"Next week", priority:"low", status:"waiting",
      next:"Agent will book once Sergei picks a slot", source:"email" },
    { id:"T-207", title:"Send forwardable blurb to Lena for Cortex intro", from:"m4", contact:P.lena, due:"Today", priority:"low", status:"waiting",
      next:"Confirm Agent's drafted reply", source:"telegram" },
    { id:"T-208", title:"Review 3 saved eval-calibration papers", from:"m9", contact:null, due:"No date", priority:"low", status:"todo",
      next:"Read when free", source:"rss" },
  ];

  // ----- draft variants (for m3 Tomás) ------------------------------------
  const draftVariants = {
    short: { label:"Short", text:"Hi Tomás — thrilled you're in! Refresh: a meaningful annual top-up grant starting after year one, reviewed each cycle. And Jan 20 start works great. I'll have the updated letter over today. — Maya" },
    polite:{ label:"Polite", text:"Hi Tomás,\n\nWonderful news — we're genuinely delighted you're joining Ravel. On your questions: we run an annual equity refresh, with your first top-up grant landing after year one and reviewed each cycle alongside performance. And a Jan 20 start is absolutely fine — enjoy the time with family over the holidays.\n\nI'll send the updated letter reflecting the new date this afternoon. Can't wait to build with you.\n\nWarmly,\nMaya" },
    direct:{ label:"Direct", text:"Tomás — great to have you. Two answers: (1) Equity refresh: annual top-up grants begin after year 1, reviewed each cycle. (2) Jan 20 start: approved. Updated letter coming today. — Maya" },
    detailed:{ label:"Detailed", text:"Hi Tomás,\n\nDelighted you're joining. Details on both questions:\n\nEquity refresh — Ravel runs an annual refresh program. Your first top-up grant vests on a standard 4-year schedule and is granted after your year-one review; size is calibrated to performance and band, typically 20–30% of the initial grant. Fully transparent, same framework for the whole team.\n\nStart date — Jan 20 is approved; I'll update the offer letter accordingly so payroll and benefits line up.\n\nI'll send the revised letter this afternoon. Glad to walk through any of this on a call.\n\nBest,\nMaya" },
    decline:{ label:"Soft no", text:"Hi Tomás — on the start date, Jan 20 works. On equity, I'd prefer we keep the initial grant as written for now and revisit refresh specifics at your year-one review rather than commit to numbers today. Hope that still works for you. — Maya" },
  };

  // ----- service agent run -------------------------------------------------
  const serviceTasks = [
    { id:"svc1", title:"Rebook Lufthansa LH441 — cancelled flight", icon:"plane", status:"active", risk:"med",
      desc:"Get Maya rebooked SFO→FRA after LH441 was cancelled; protect the Berlin investor dinner Thu 7pm." },
    { id:"svc2", title:"Book dinner — 4 people, Tue, Hayes Valley", icon:"utensils", status:"queued", risk:"low", desc:"Find & reserve a quiet table for an investor dinner." },
    { id:"svc3", title:"Compare Notion vs Linear team plans", icon:"scale", status:"queued", risk:"low", desc:"Pricing & feature comparison for 14 seats." },
    { id:"svc4", title:"Track package — Ravel launch hoodies", icon:"box", status:"done", risk:"low", desc:"Delivered to office Mon." },
  ];
  const serviceSteps = [
    { id:1, label:"Plan", state:"done", at:"2:01 PM",
      text:"Goal: rebook SFO→FRA arriving before Thu 3pm so the 7pm Berlin investor dinner is safe. Constraints from memory: Maya prefers aisle, no red-eye if avoidable, Star Alliance for status. Budget guardrail: economy/premium, ask before business." },
    { id:2, label:"Gather", state:"done", at:"2:02 PM",
      text:"Pulled the cancellation notice from email, original PNR (X9F2KQ), and Maya's Calendar to confirm the Berlin dinner Thu 7pm and a free Wed travel day." },
    { id:3, label:"Contact", state:"done", at:"2:06 PM",
      text:"Opened Lufthansa support chat with the PNR. Requested rebooking options that arrive before Thu 3pm.", agentLine:"Hi, flight LH441 (PNR X9F2KQ) was cancelled. I need to rebook SFO→FRA arriving before Thursday 3pm local. Aisle seat preferred." },
    { id:4, label:"Wait", state:"active", at:"now",
      text:"Lufthansa agent is checking availability. Typical reply time on this channel is ~4 min." },
    { id:5, label:"Summarize options", state:"pending",
      text:"I'll lay out 2–3 rebooking options with arrival times, seat, and any fare difference." },
    { id:6, label:"Confirm with you", state:"pending",
      text:"Booking changes touch money and your schedule — I'll ask you to approve the option before I confirm anything." },
  ];

  // ----- memory / preferences ---------------------------------------------
  const automationLevels = [
    { id:"read",   label:"Read only",            desc:"Summarize & triage. Never drafts or sends." },
    { id:"draft",  label:"Draft only",           desc:"Prepares replies for your review. Sends nothing." },
    { id:"ask",    label:"Ask before action",    desc:"Can act, but pauses for your OK each time." },
    { id:"auto",   label:"Auto-handle low-risk", desc:"Acts on low-risk items; asks on med/high." },
  ];
  const memory = {
    style: [
      { id:1, text:"Warm but concise. Lead with the answer, then context.", source:"learned", conf:"high" },
      { id:2, text:"Sign personal emails 'Maya'; formal ones 'Maya Chen, Ravel'.", source:"you set", conf:"high" },
      { id:3, text:"Avoid exclamation points with investors.", source:"learned", conf:"med" },
    ],
    contacts: [
      { id:1, person:P.devin, note:"Co-founder. Always surface immediately, any hour.", tier:"VIP" },
      { id:2, person:P.ana,   note:"Lead seed investor. High priority, never auto-reply.", tier:"VIP" },
      { id:3, person:P.priya, note:"Champion at Northwind (key customer). Priority.", tier:"Priority" },
    ],
    boundaries: [
      { id:1, text:"Never auto-send to investors, press, or legal.", kind:"hard" },
      { id:2, text:"May auto-reply to scheduling & community docs questions.", kind:"allow" },
      { id:3, text:"No financial commitments without explicit approval.", kind:"hard" },
    ],
    sensitive: ["Fundraise terms & valuation","Compensation & equity","Cap table","Personal / family","Legal disputes"],
    workHours: "Mon–Fri · 8:00 AM – 7:00 PM PT · quiet weekends",
    decisions: [
      { id:1, text:"Default to rollback over risky prod ships before customer demos.", source:"learned" },
      { id:2, text:"Protect deep-work blocks 9–11am — defer non-urgent meetings.", source:"you set" },
    ],
    tools: [
      { id:"email",    label:"Send email",        on:true,  scope:"Non-VIP, with your confirm" },
      { id:"calendar", label:"Create events",     on:true,  scope:"Within work hours" },
      { id:"slack",    label:"Post to Slack",     on:true,  scope:"Reply in threads only" },
      { id:"web",      label:"Browse & research", on:true,  scope:"Read-only" },
      { id:"service",  label:"Contact services",  on:true,  scope:"Ask before payment" },
      { id:"pay",      label:"Make payments",     on:false, scope:"Disabled" },
    ],
  };

  // ----- audit log ---------------------------------------------------------
  const audit = [
    { id:"a1",  when:"9:13 AM", action:"read", risk:"low",  tool:"Email", approved:"n/a",
      what:"Read & summarized term sheet from Ana Iverson", detail:"Surfaced to 'Needs your decision'. No reply drafted (investor + fundraise = always ask).", ref:"m1" },
    { id:"a2",  when:"8:48 AM", action:"read", risk:"low",  tool:"Slack", approved:"n/a",
      what:"Summarized #eng-oncall latency thread", detail:"Built decision context for ship-vs-rollback. Paused for human call.", ref:"m2" },
    { id:"a3",  when:"7:32 AM", action:"send", risk:"low",  tool:"Email", approved:"auto",
      what:"Sent 3 meeting-slot options to Sergei Volkov (AWS)", detail:"Scheduling within work hours, no commitment — auto-approved per rules.", ref:"m5" },
    { id:"a4",  when:"7:05 AM", action:"draft", risk:"med", tool:"Email", approved:"pending",
      what:"Drafted reply to Tomás (offer clarifications)", detail:"Within hiring guardrails. Awaiting your confirm before send.", ref:"m3" },
    { id:"a5",  when:"6:51 AM", action:"tool", risk:"low",  tool:"Discord", approved:"auto",
      what:"Answered 2 community questions from docs", detail:"Rate limits + SDK install. Matched approved support tone.", ref:"m6" },
    { id:"a6",  when:"6:51 AM", action:"tool", risk:"low",  tool:"Tasks", approved:"auto",
      what:"Created task T-204 (possible scoring bug)", detail:"Escalated rather than answered — possible real defect.", ref:"m6" },
    { id:"a7",  when:"6:40 AM", action:"draft", risk:"low", tool:"Telegram", approved:"pending",
      what:"Drafted accept + blurb for Lena's Cortex intro", detail:"Warm intro to qualified ICP. Awaiting confirm.", ref:"m4" },
    { id:"a8",  when:"6:00 AM", action:"archive", risk:"low", tool:"Email", approved:"auto",
      what:"Archived 12 newsletters & promos", detail:"Below noise threshold, non-priority senders. Recoverable.", ref:"m10" },
    { id:"a9",  when:"Yest 11:42 AM", action:"read", risk:"med", tool:"X", approved:"n/a",
      what:"Flagged press DM from The Brief", detail:"Media = always ask. No draft created; surfaced to you.", ref:"m8" },
    { id:"a10", when:"Yest 9:30 AM", action:"tool", risk:"low", tool:"RSS", approved:"auto",
      what:"Saved 3 research papers to reading list", detail:"Matched your research interest profile.", ref:"m9" },
  ];

  // counts derived for nav
  const counts = {
    decide: messages.filter(m=>m.group==="decide").length,
    confirm: messages.filter(m=>m.group==="confirm").length,
    tasksOpen: tasks.filter(t=>t.status!=="done").length,
  };

  window.DATA = { people, sources, groups, messages, tasks, draftVariants, serviceTasks, serviceSteps, automationLevels, memory, audit, counts };
})();
