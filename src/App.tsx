import { useCallback, useEffect, useMemo, useState } from "react";
import { v4 as uuid } from "uuid";
import type { AppData, DecisionPlan, EventNode, JournalEntry, PlanningMode, ProfileSnapshot, ReviewItem, WeeklyStats } from "./types";
import { loadPersistedData, persistData, exportDecisionHtml, exportPlanText, exportPlanPdf, exportDataBackup, importDataBackup } from "./storage";
import { checkLocalModel, generateDecisionPlan, type AIConfig, type AIProvider } from "./aiClient";
import { buildPlanHtml, buildPlanPlainText } from "./exporters";
import { buildWeeklyReviewSeed, computeWeeklyStats } from "./planner";
import { Accordion, Badge, ConfirmDialog, GhostButton, PrimaryButton, SecondaryButton, SectionTitle } from "./ui";
import "./styles.css";

type TabKey = "dashboard" | "diary" | "events" | "review" | "plan" | "settings";

function emptyData(): AppData {
  return { entries: [], events: [], reviews: [], profileHistory: [], onboardingDone: false };
}

function normalizeLoaded(raw: unknown): AppData {
  if (!raw || typeof raw !== "object") return emptyData();
  const obj = raw as Record<string, unknown>;
  return {
    entries: Array.isArray(obj.entries) ? (obj.entries as JournalEntry[]) : [],
    events: Array.isArray(obj.events) ? (obj.events as EventNode[]) : [],
    reviews: Array.isArray(obj.reviews) ? (obj.reviews as ReviewItem[]) : [],
    profileHistory: Array.isArray(obj.profileHistory) ? (obj.profileHistory as ProfileSnapshot[]) : [],
    latestPlan: (obj.latestPlan as DecisionPlan) ?? undefined,
    onboardingDone: Boolean(obj.onboardingDone),
  };
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return <div className="stat-card"><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{hint && <div className="stat-hint">{hint}</div>}</div>;
}

function CalendarView({ entries, events, selectedDate, onSelectDate }: { entries: JournalEntry[]; events: EventNode[]; selectedDate: string | null; onSelectDate: (d: string | null) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [vy, setVy] = useState(() => +today.slice(0, 4));
  const [vm, setVm] = useState(() => +today.slice(5, 7) - 1);
  const edSet = useMemo(() => new Set(entries.map(e => e.date)), [entries]);
  const evSet = useMemo(() => new Set(events.map(e => e.date)), [events]);
  const pad = (new Date(vy, vm, 1).getDay() + 6) % 7;
  const last = new Date(vy, vm + 1, 0).getDate();
  const cells: (number|null)[] = [];
  for (let i = 0; i < pad; i++) cells.push(null);
  for (let d = 1; d <= last; d++) cells.push(d);
  const mn = ["\u4e00\u6708","\u4e8c\u6708","\u4e09\u6708","\u56db\u6708","\u4e94\u6708","\u516d\u6708","\u4e03\u6708","\u516b\u6708","\u4e5d\u6708","\u5341\u6708","\u5341\u4e00\u6708","\u5341\u4e8c\u6708"];
  return (
    <>
      <div className="calendar-month-nav">
        <GhostButton onClick={() => vm===0?(setVy(vy-1),setVm(11)):setVm(vm-1)}>&lt;</GhostButton>
        <span className="calendar-month-label">{vy}年 {mn[vm]}</span>
        <GhostButton onClick={() => vm===11?(setVy(vy+1),setVm(0)):setVm(vm+1)}>&gt;</GhostButton>
      </div>
      <div className="calendar-grid">
        {["\u4e00","\u4e8c","\u4e09","\u56db","\u4e94","\u516d","\u65e5"].map(d => <div key={d} className="calendar-day-label">{d}</div>)}
        {cells.map((day, i) => {
          if (day === null) return <div key={i} className="calendar-cell empty" />;
          const ds = vy + "-" + String(vm+1).padStart(2,"0") + "-" + String(day).padStart(2,"0");
          const he = edSet.has(ds), ha = evSet.has(ds);
          const cls = ["calendar-cell", ds===today?"today":"", ds===selectedDate?"selected":"", he&&ha?"has-both":he?"has-entry":ha?"has-event":""].filter(Boolean).join(" ");
          return <div key={i} className={cls} onClick={() => onSelectDate(ds===selectedDate?null:ds)}>{day}</div>;
        })}
      </div>
      <div className="calendar-legend"><span className="legend-item"><span className="legend-dot diary"/> 日记</span><span className="legend-item"><span className="legend-dot event"/> 事件</span></div>
    </>
  );
}

export default function App() {
  const [data, setData] = useState<AppData>(emptyData());
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [mode, setMode] = useState<PlanningMode>("daily");
  const [journalDraft, setJournalDraft] = useState("");
  const [journalTags, setJournalTags] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventNote, setEventNote] = useState("");
  const [eventImpact, setEventImpact] = useState<string>("positive");
  const [reviewContent, setReviewContent] = useState("");
  const [reviewType, setReviewType] = useState<ReviewItem["type"]>("win");
  const [aiProvider, setAiProvider] = useState<AIProvider>("ollama");
  const [aiHost, setAiHost] = useState("http://localhost:11434");
  const [aiModel, setAiModel] = useState("qwen3:8b");
  const [aiApiKey, setAiApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [modelStatus, setModelStatus] = useState("妫€娴嬫湰鍦版ā鍨嬩腑...");
  const [lastError, setLastError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [theme, setTheme] = useState<string>(() => localStorage.getItem("dd-theme") || "light");
  const [calendarDate, setCalendarDate] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editEntryText, setEditEntryText] = useState("");
  const [editEntryTags, setEditEntryTags] = useState("");
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editEventTitle, setEditEventTitle] = useState("");
  const [editEventNote, setEditEventNote] = useState("");
  const [editEventImpact, setEditEventImpact] = useState<string>("positive");
  const [editEventDate, setEditEventDate] = useState("");
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editReviewContent, setEditReviewContent] = useState("");
  const [editReviewType, setEditReviewType] = useState<ReviewItem["type"]>("win");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState("");
  const [confirmMessage, setConfirmMessage] = useState("");
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null);

  const askConfirm = (t: string, m: string, a: () => void) => { setConfirmTitle(t); setConfirmMessage(m); setConfirmAction(() => a); setConfirmOpen(true); };
  const doConfirm = () => { confirmAction?.(); setConfirmOpen(false); setConfirmAction(null); };
  const toggleTheme = useCallback(() => { setTheme(p => { const n = p === "dark" ? "light" : "dark"; localStorage.setItem("dd-theme", n); return n; }); }, []);
  const updateData = useCallback((u: (p: AppData) => AppData) => setData(p => u(p)), []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await loadPersistedData();
        const n = normalizeLoaded(raw);
        if (n.reviews.length === 0 && (n.entries.length > 0 || n.events.length > 0)) n.reviews = buildWeeklyReviewSeed(n.entries, n.events);
        if (!n.onboardingDone && n.entries.length === 0) setShowOnboarding(true);
        setData(n);
      } catch { setLastError("鍔犺浇鏁版嵁鍑洪敊"); setData(emptyData()); setShowOnboarding(true); }
      finally { setLoaded(true); }
    })();
  }, []);
  useEffect(() => { if (loaded) persistData(data); }, [data, loaded]);
  useEffect(() => { checkLocalModel({ provider: aiProvider, host: aiHost, model: aiModel, apiKey: aiApiKey })
      .then(r => setModelStatus(r.message)); }, [aiHost, aiModel]);

  const addEntry = useCallback(() => {
    const text = journalDraft.trim(); if (!text) return;
    const tags = journalTags.split(/[,\s]+/).map(t => t.trim()).filter(Boolean);
    updateData(p => ({ ...p, entries: [...p.entries, { id: uuid(), date: new Date().toISOString().slice(0,10), text, tags, createdAt: new Date().toISOString() }] }));
    setJournalDraft(""); setJournalTags("");
  }, [journalDraft, journalTags, updateData]);

  const addEvent = useCallback(() => {
    const title = eventTitle.trim(); if (!title) return;
    updateData(p => ({ ...p, events: [...p.events, { id: uuid(), date: eventDate, title, note: eventNote.trim() || undefined, impact: eventImpact as EventNode["impact"], createdAt: new Date().toISOString() }] }));
    setEventTitle(""); setEventNote("");
  }, [eventTitle, eventDate, eventNote, eventImpact, updateData]);

  const addReview = useCallback(() => {
    const content = reviewContent.trim(); if (!content) return;
    updateData(p => ({ ...p, reviews: [...p.reviews, { id: uuid(), date: new Date().toISOString().slice(0,10), type: reviewType, content, createdAt: new Date().toISOString() }] }));
    setReviewContent("");
  }, [reviewContent, reviewType, updateData]);

  const startEditEntry = (e: JournalEntry) => { setEditingEntryId(e.id); setEditEntryText(e.text); setEditEntryTags(e.tags.join(", ")); };
  const saveEditEntry = () => { if (!editingEntryId) return; updateData(p => ({ ...p, entries: p.entries.map(e => e.id===editingEntryId ? { ...e, text: editEntryText, tags: editEntryTags.split(/[,\s]+/).map(t=>t.trim()).filter(Boolean) } : e) })); setEditingEntryId(null); };
  const cancelEditEntry = () => setEditingEntryId(null);
  const deleteEntry = (id: string) => askConfirm("\u5220\u9664\u65e5\u8bb0", "\u786e\u5b9a\u8981\u5220\u9664\u8fd9\u6761\u65e5\u8bb0\u5417\uff1f", () => updateData(p => ({ ...p, entries: p.entries.filter(e => e.id !== id) })));

  const startEditEvent = (ev: EventNode) => { setEditingEventId(ev.id); setEditEventTitle(ev.title); setEditEventNote(ev.note??""); setEditEventImpact(ev.impact??"positive"); setEditEventDate(ev.date); };
  const saveEditEvent = () => { if (!editingEventId) return; updateData(p => ({ ...p, events: p.events.map(e => e.id===editingEventId ? { ...e, title: editEventTitle, note: editEventNote||undefined, impact: editEventImpact as EventNode["impact"], date: editEventDate } : e) })); setEditingEventId(null); };
  const cancelEditEvent = () => setEditingEventId(null);
  const deleteEvent = (id: string) => askConfirm("\u5220\u9664\u4e8b\u4ef6", "\u786e\u5b9a\u8981\u5220\u9664\u8fd9\u4e2a\u4e8b\u4ef6\u5417\uff1f", () => updateData(p => ({ ...p, events: p.events.filter(e => e.id !== id) })));

  const startEditReview = (r: ReviewItem) => { setEditingReviewId(r.id); setEditReviewContent(r.content); setEditReviewType(r.type); };
  const saveEditReview = () => { if (!editingReviewId) return; updateData(p => ({ ...p, reviews: p.reviews.map(r => r.id===editingReviewId ? { ...r, content: editReviewContent, type: editReviewType } : r) })); setEditingReviewId(null); };
  const cancelEditReview = () => setEditingReviewId(null);
  const deleteReview = (id: string) => askConfirm("\u5220\u9664\u590d\u76d8", "\u786e\u5b9a\u8981\u5220\u9664\u8fd9\u6761\u590d\u76d8\u5417\uff1f", () => updateData(p => ({ ...p, reviews: p.reviews.filter(r => r.id !== id) })));

  const generatePlan = useCallback(async () => {
    setBusy(true); setLastError(null);
    try {
      const result = await generateDecisionPlan(data, mode, { provider: aiProvider, host: aiHost, model: aiModel, apiKey: aiApiKey });
      const snap: ProfileSnapshot = { date: new Date().toISOString().slice(0,10), profile: result.plan.profile };
      updateData(p => ({ ...p, latestPlan: result.plan, profileHistory: [...p.profileHistory.filter(s => s.date!==snap.date), snap] }));
      setModelStatus(result.modelMode==="remote-model" ? `\u5df2\u4f7f\u7528 ${aiModel}` : "\u5df2\u4f7f\u7528\u5185\u7f6e\u89c4\u5219\u5f15\u64ce");
    } catch { setLastError("鐢熸垚澶辫触"); } finally { setBusy(false); }
  }, [data, mode, aiHost, aiModel, updateData]);

  const handleExportHtml = useCallback(async () => { if (data.latestPlan) await exportDecisionHtml(buildPlanHtml(data.latestPlan)); }, [data.latestPlan]);
  const handleExportText = useCallback(async () => { if (data.latestPlan) await exportPlanText(buildPlanPlainText(data.latestPlan)); }, [data.latestPlan]);
  const handleExportPdf = useCallback(async () => { if (data.latestPlan) await exportPlanPdf(buildPlanHtml(data.latestPlan)); }, [data.latestPlan]);
  const handleExportBackup = useCallback(async () => { await exportDataBackup(data); }, [data]);
  const handleImportBackup = useCallback(async () => { const d = await importDataBackup(); if (d) setData(normalizeLoaded(d)); }, []);
  const dismissOnboarding = useCallback(() => { setShowOnboarding(false); updateData(p => ({ ...p, onboardingDone: true })); }, [updateData]);

  const q = searchQuery.trim().toLowerCase();
  const filteredEntries = useMemo(() => {
    let items = data.entries;
    if (calendarDate) items = items.filter(e => e.date === calendarDate);
    if (q) items = items.filter(e => e.text.toLowerCase().includes(q) || e.tags.some(t => t.toLowerCase().includes(q)));
    return items;
  }, [data.entries, q, calendarDate]);
  const sortedEvents = useMemo(() => {
    let items = q ? data.events.filter(e => e.title.toLowerCase().includes(q) || (e.note??"").toLowerCase().includes(q)) : data.events;
    return items;
  }, [data.events, q]);
  const sortedReviews = useMemo(() => q ? data.reviews.filter(r => r.content.toLowerCase().includes(q)) : data.reviews, [data.reviews, q]);

  const weeklyStats = useMemo(() => computeWeeklyStats(data.entries, data.events, data.reviews), [data]);
  const totalWords = useMemo(() => data.entries.reduce((s, e) => s + e.text.length, 0), [data.entries]);
  const streak = useMemo(() => { const ds = new Set(data.entries.map(e=>e.date)); let c=0; const d=new Date(); while(ds.has(d.toISOString().slice(0,10))){c++;d.setDate(d.getDate()-1);} return c; }, [data.entries]);
  const recentTrend = useMemo(() => {
    const s7 = new Date(); s7.setDate(s7.getDate()-7);
    const s14 = new Date(); s14.setDate(s14.getDate()-14);
    const r7 = data.entries.filter(e=>e.date>=s7.toISOString().slice(0,10)).length;
    const p7 = data.entries.filter(e=>e.date>=s14.toISOString().slice(0,10)&&e.date<s7.toISOString().slice(0,10)).length;
    if (!p7&&!r7) return "\u2014"; if (!p7) return "\u2191 \u65b0\u589e";
    const pct = Math.round(((r7-p7)/p7)*100);
    return pct>0 ? `\u2191 ${pct}%` : pct<0 ? `\u2193 ${Math.abs(pct)}%` : "\u2192 \u6301\u5e73";
  }, [data.entries]);

  if (!loaded) return <div className="loading">鍔犺浇涓?..</div>;
  if (showOnboarding) return <Onboarding onStart={dismissOnboarding} />;
  const plan = data.latestPlan;

  return (
    <div className="app-shell" data-theme={theme}>
      <ConfirmDialog open={confirmOpen} title={confirmTitle} message={confirmMessage} onConfirm={doConfirm} onCancel={() => setConfirmOpen(false)} />

      <aside className="sidebar">
        <div className="sidebar-brand"><div className="logo">D</div><div><div className="title">Decision Diary</div><div className="subtitle">AI 鍐崇瓥鍔╂墜</div></div></div>
        <nav className="sidebar-nav">
          {([["dashboard","馃搳","浠〃鐩?],["diary","馃摑","鏃ヨ"],["events","鈿?,"浜嬩欢"],["review","馃攧","澶嶇洏"],["plan","馃幆","璁″垝"],["settings","鈿欙笍","璁剧疆"]] as [TabKey,string,string][]).map(([k,icon,label]) => (
            <button key={k} className={tab===k?"active":""} onClick={() => setTab(k)}>
              <span className="nav-icon">{icon}</span>{label}
              {k==="diary"&&data.entries.length>0&&<span className="nav-badge">{data.entries.length}</span>}
              {k==="events"&&data.events.length>0&&<span className="nav-badge">{data.events.length}</span>}
              {k==="review"&&data.reviews.length>0&&<span className="nav-badge">{data.reviews.length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-controls">
            <select value={mode} onChange={e => setMode(e.target.value as PlanningMode)}>
              <option value="daily">馃搮 姣忔棩鏃ョ▼</option><option value="career">馃幆 鑱屼笟璺緞</option>
            </select>
            <PrimaryButton onClick={generatePlan} disabled={busy}>{busy ? "鐢熸垚涓?.." : "\u751f\u6210\u8ba1\u5212"}</PrimaryButton>
          </div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
            <button className="theme-toggle" onClick={toggleTheme} title="鍒囨崲涓婚">{theme==="dark"?"鈽€锔?:"馃寵"}</button>
            <span className="version-info">v0.4.0</span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        {lastError && <div className="error-banner"><span>{lastError}</span><button onClick={() => setLastError(null)}>鉁?/button></div>}

        {tab==="dashboard" && (
          <div className="page">
            <SectionTitle>浠〃鐩?/SectionTitle>
            <div className="stat-grid">
              <Stat label="鏃ヨ" value={data.entries.length} hint="绡? />
              <Stat label="浜嬩欢" value={data.events.length} hint="涓? />
              <Stat label="澶嶇洏" value={data.reviews.length} hint="鏉? />
              <Stat label="杩炵画璁板綍" value={streak} hint={streak>0?"馃敟 澶?:"澶?} />
              <Stat label="鎬诲瓧鏁? value={totalWords.toLocaleString()} hint="瀛? />
              <Stat label="7鏃ヨ秼鍔? value={recentTrend} />
            </div>
            {weeklyStats.length > 0 && (
              <Accordion title="鍛ㄨ秼鍔? icon="馃搱" defaultOpen={true}>
                <div className="trend-grid">
                  {weeklyStats.slice(0,6).reverse().map(ws => (
                    <div key={ws.weekStart} className="trend-cell">
                      <div className="trend-bars">
                        <div className="trend-bar" style={{height:`${Math.max(ws.entryCount*10,2)}px`}} />
                        <div className="trend-bar event" style={{height:`${Math.max(ws.eventCount*10,2)}px`}} />
                        <div className="trend-bar review" style={{height:`${Math.max(ws.reviewCount*10,2)}px`}} />
                      </div>
                      <div className="trend-week">{ws.weekStart.slice(5)}</div>
                      <div className="trend-tags">{ws.topTags.join(", ") || "鈥?}</div>
                    </div>
                  ))}
                </div>
                <div className="trend-legend">
                  <span className="legend-item"><span className="legend-dot diary" /> 鏃ヨ</span>
                  <span className="legend-item"><span className="legend-dot event" /> 浜嬩欢</span>
                  <span className="legend-item"><span className="legend-dot" style={{background:"var(--amber)"}} /> 澶嶇洏</span>
                </div>
              </Accordion>
            )}
            {data.latestPlan && (
              <Accordion title="鏈€杩戣鍒? icon="馃幆">
                <div className="muted">鐢熸垚浜?{data.latestPlan.generatedAt} 路 {data.latestPlan.mode} 路 {data.latestPlan.horizon}</div>
                <div style={{marginTop:6}}><Badge>{data.latestPlan.plan.length} 椤硅鍔?/Badge> <Badge>{data.latestPlan.futureSignals.length} 涓俊鍙?/Badge></div>
              </Accordion>
            )}
          </div>
        )}

        {tab==="diary" && (
          <div className="page">
            <div className="page-header"><SectionTitle>鏃ヨ</SectionTitle>
              <input className="search-input" placeholder="鎼滅储鏃ヨ..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
            </div>
            <div className="diary-layout">
              <div className="diary-sidebar">
                <CalendarView entries={data.entries} events={data.events} selectedDate={calendarDate} onSelectDate={setCalendarDate} />
              </div>
              <div className="diary-main">
                <div className="diary-compose">
                  <div className="form-group"><label>浠婂ぉ鍋氫簡浠€涔?/ 鎯充簡浠€涔?/label><textarea rows={3} value={journalDraft} onChange={e => setJournalDraft(e.target.value)} placeholder="璁板綍浣犵殑鎯虫硶..." /></div>
                  <div className="compose-footer">
                    <input className="compose-tags" placeholder="鏍囩锛堥€楀彿鍒嗛殧锛? value={journalTags} onChange={e => setJournalTags(e.target.value)} />
                    <PrimaryButton onClick={addEntry} disabled={!journalDraft.trim()}>\u4fdd\u5b58</PrimaryButton>
                  </div>
                </div>
                {calendarDate && <div className="toolbar"><span>绛涢€夛細{calendarDate}</span><GhostButton onClick={() => setCalendarDate(null)}>娓呴櫎</GhostButton></div>}
                <div className="diary-list">
                  {filteredEntries.length===0 ? <div className="empty-hint"><div className="empty-icon">馃摑</div><div className="muted">{calendarDate||searchQuery?"娌℃湁鍖归厤鐨勬棩璁?:"杩樻病鏈夋棩璁?}</div></div>
                  : [...filteredEntries].reverse().map(entry => (
                    <article key={entry.id} className="diary-card">
                      {editingEntryId===entry.id ? (
                        <div className="inline-edit-area">
                          <textarea rows={3} value={editEntryText} onChange={e => setEditEntryText(e.target.value)} />
                          <input value={editEntryTags} onChange={e => setEditEntryTags(e.target.value)} placeholder="鏍囩" />
                          <div className="inline-edit-actions"><GhostButton onClick={cancelEditEntry}>鍙栨秷</GhostButton><PrimaryButton onClick={saveEditEntry}>\u4fdd\u5b58</PrimaryButton></div>
                        </div>
                      ) : (
                        <>
                          <div className="diary-card-date">{entry.date}</div>
                          <div className="diary-card-text">{entry.text}</div>
                          {entry.tags.length>0 && <div className="diary-card-tags">{entry.tags.map(t => <Badge key={t}>{t}</Badge>)}</div>}
                          <div className="diary-card-actions"><button onClick={() => startEditEntry(entry)}>缂栬緫</button><button className="delete-action" onClick={() => deleteEntry(entry.id)}>鍒犻櫎</button></div>
                        </>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab==="events" && (
          <div className="page">
            <div className="page-header"><SectionTitle>浜嬩欢鏃堕棿绾?/SectionTitle>
              <input className="search-input" placeholder="鎼滅储浜嬩欢..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
            </div>
            <div className="two-pane">
              <div className="pane-form">
                <div className="form-group"><label>浜嬩欢鏍囬</label><input value={eventTitle} onChange={e => setEventTitle(e.target.value)} placeholder="鏍囪涓€涓叧閿簨浠? /></div>
                <div className="grid-2">
                  <div className="form-group"><label>鏃ユ湡</label><input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)} /></div>
                  <div className="form-group"><label>褰卞搷</label><select value={eventImpact} onChange={e => setEventImpact(e.target.value)}><option value="positive">馃煝 姝ｅ悜</option><option value="neutral">鈿?涓€?/option><option value="negative">馃敶 璐熷悜</option></select></div>
                </div>
                <div className="form-group"><label>澶囨敞</label><textarea rows={2} value={eventNote} onChange={e => setEventNote(e.target.value)} placeholder="琛ュ厖璇存槑..." /></div>
                <PrimaryButton onClick={addEvent} disabled={!eventTitle.trim()}>娣诲姞浜嬩欢</PrimaryButton>
              </div>
              <div className="pane-list">
                {sortedEvents.length===0 ? <div className="empty-hint"><div className="empty-icon">鈿?/div><div className="muted">杩樻病鏈変簨浠?/div></div>
                : [...sortedEvents].reverse().map(ev => (
                  <article key={ev.id} className="event-card">
                    {editingEventId===ev.id ? (
                      <div className="inline-edit-area">
                        <div className="grid-2"><input value={editEventTitle} onChange={e => setEditEventTitle(e.target.value)} /><input type="date" value={editEventDate} onChange={e => setEditEventDate(e.target.value)} /></div>
                        <textarea rows={2} value={editEventNote} onChange={e => setEditEventNote(e.target.value)} />
                        <select value={editEventImpact} onChange={e => setEditEventImpact(e.target.value)}><option value="positive">馃煝 姝ｅ悜</option><option value="neutral">鈿?涓€?/option><option value="negative">馃敶 璐熷悜</option></select>
                        <div className="inline-edit-actions"><GhostButton onClick={cancelEditEvent}>鍙栨秷</GhostButton><PrimaryButton onClick={saveEditEvent}>\u4fdd\u5b58</PrimaryButton></div>
                      </div>
                    ) : (
                      <><div className="event-card-header"><Badge>{ev.impact??"unknown"}</Badge><strong>{ev.title}</strong><span className="muted">{ev.date}</span><div className="card-actions"><button onClick={() => startEditEvent(ev)}>缂栬緫</button><button className="delete-action" onClick={() => deleteEvent(ev.id)}>鍒犻櫎</button></div></div>
                      {ev.note && <div className="event-card-note">{ev.note}</div>}</>
                    )}
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab==="review" && (
          <div className="page">
            <div className="page-header"><SectionTitle>姣忓懆澶嶇洏</SectionTitle>
              <input className="search-input" placeholder="鎼滅储澶嶇洏..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
            </div>
            <div className="two-pane">
              <div className="pane-form">
                <div className="form-group"><label>绫诲瀷</label><select value={reviewType} onChange={e => setReviewType(e.target.value as ReviewItem["type"])}><option value="win">馃弳 鎴愬姛缁忛獙</option><option value="lesson">馃摉 鏁欒</option><option value="risk">鈿狅笍 椋庨櫓</option><option value="next">鉃★笍 涓嬩竴姝?/option></select></div>
                <div className="form-group"><label>鍐呭</label><textarea rows={3} value={reviewContent} onChange={e => setReviewContent(e.target.value)} placeholder="璁板綍浣犵殑澶嶇洏..." /></div>
                <PrimaryButton onClick={addReview} disabled={!reviewContent.trim()}>\u4fdd\u5b58澶嶇洏</PrimaryButton>
              </div>
              <div className="pane-list">
                {sortedReviews.length===0 ? <div className="empty-hint"><div className="empty-icon">馃攧</div><div className="muted">杩樻病鏈夊鐩樿褰?/div></div>
                : [...sortedReviews].reverse().map(item => (
                  <article key={item.id} className="review-card">
                    {editingReviewId===item.id ? (
                      <div className="inline-edit-area">
                        <select value={editReviewType} onChange={e => setEditReviewType(e.target.value as ReviewItem["type"])}><option value="win">馃弳 鎴愬姛缁忛獙</option><option value="lesson">馃摉 鏁欒</option><option value="risk">鈿狅笍 椋庨櫓</option><option value="next">鉃★笍 涓嬩竴姝?/option></select>
                        <textarea rows={3} value={editReviewContent} onChange={e => setEditReviewContent(e.target.value)} />
                        <div className="inline-edit-actions"><GhostButton onClick={cancelEditReview}>鍙栨秷</GhostButton><PrimaryButton onClick={saveEditReview}>\u4fdd\u5b58</PrimaryButton></div>
                      </div>
                    ) : (
                      <><div className="review-card-header"><Badge>{item.type}</Badge><span className="muted">{item.date}</span><div className="card-actions"><button onClick={() => startEditReview(item)}>缂栬緫</button><button className="delete-action" onClick={() => deleteReview(item.id)}>鍒犻櫎</button></div></div>
                      <div className="review-card-body">{item.content}</div></>
                    )}
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab==="plan" && (
          <div className="page">
            <SectionTitle>鍐崇瓥璁″垝</SectionTitle>
            {!plan ? (
              <div className="empty-hint large"><div className="empty-icon">馃幆</div><div className="empty-title">杩樻病鏈夌敓鎴愯鍒?/div><div className="muted">鍏堣褰曟棩璁板拰浜嬩欢锛岀劧鍚庣偣鍑汇€岀敓鎴愯鍒掋€嶃€?/div><PrimaryButton onClick={generatePlan} disabled={busy}>{busy?"鐢熸垚涓?..":"\u751f\u6210\u8ba1\u5212"}</PrimaryButton></div>
            ) : (
              <div className="plan-grid">
                <div className="plan-left">
                  {plan.profile && <Accordion title="鐢ㄦ埛鐢诲儚" icon="馃懁" defaultOpen={true}><p>{plan.profile.summary}</p><div className="kv"><b>椋庢牸锛?/b>{plan.profile.style}</div><div className="kv"><b>浼樺娍锛?/b>{plan.profile.strengths.join("銆?)}</div><div className="kv"><b>椋庨櫓锛?/b>{plan.profile.risks.join("銆?)}</div><div className="kv"><b>鑱氱劍锛?/b>{plan.profile.focusAreas.join("銆?)}</div></Accordion>}
                  <Accordion title="瑙勫垝涓昏酱" icon="馃搵" defaultOpen={true} badge={plan.plan.length}><div className="list-area">{plan.plan.map(block => (
                    <article key={block.id} className="card compact"><div className="card-header"><strong>{block.title}</strong><div className="tags"><Badge>{block.category}</Badge><Badge>{block.priority}</Badge></div></div><div className="card-body"><div>{block.description}</div>{block.rationale && <div className="muted" style={{marginTop:4}}>鐞嗙敱锛歿block.rationale}</div>}</div></article>
                  ))}</div></Accordion>
                </div>
                <div className="plan-right">
                  <Accordion title="鏈潵棰勬祴" icon="馃敭" defaultOpen={true} badge={plan.futureSignals.length}><div className="list-area">{plan.futureSignals.map(sig => (
                    <article key={sig.id} className="card compact"><div className="card-header"><strong>{sig.summary}</strong><div className="tags"><Badge>{sig.source}</Badge><Badge>{sig.likelihood}</Badge></div></div><div className="card-body"><div className="kv"><b>绐楀彛鏈燂細</b>{sig.window}</div><div className="kv"><b>褰卞搷锛?/b>{sig.impact}</div><div className="kv"><b>寤鸿锛?/b>{sig.action}</div></div></article>
                  ))}</div></Accordion>
                  <Accordion title="鎵ц寤鸿" icon="馃搶"><ul className="clean">{plan.recommendations.map((r,i) => <li key={i}>{r}</li>)}</ul></Accordion>
                  <Accordion title="瀵煎嚭" icon="馃摛"><div className="button-row"><SecondaryButton onClick={handleExportHtml}>HTML</SecondaryButton><SecondaryButton onClick={handleExportText}>鏂囨湰</SecondaryButton><SecondaryButton onClick={handleExportPdf}>PDF</SecondaryButton></div></Accordion>
                </div>
              </div>
            )}
          </div>
        )}

        {tab==="settings" && (
          <div className="page">
            <SectionTitle>璁剧疆</SectionTitle>
            <div className="settings-grid">
              <Accordion title="璁″垝妯″紡" icon="馃搮" defaultOpen={true}><div className="form-group"><label>榛樿妯″紡</label><select value={mode} onChange={e => setMode(e.target.value as PlanningMode)}><option value="daily">馃搮 姣忔棩鏃ョ▼</option><option value="career">馃幆 鑱屼笟璺緞</option></select></div><div className="muted">姣忔棩妯″紡锛氬綋澶╁畨鎺掞紱鑱屼笟妯″紡锛?-6涓湀瑙勫垝銆?/div></Accordion>
              <Accordion title="鏈湴妯″瀷" icon="馃" defaultOpen={true}><div className="form-group"><label>Ollama 鍦板潃</label><input value={aiHost} onChange={e => setModelHost(e.target.value)} /></div><div className="form-group"><label>妯″瀷鍚嶇О</label><input value={aiModel} onChange={e => setModelName(e.target.value)} /></div><div className="status-line"><b>鐘舵€侊細</b>{modelStatus}</div></Accordion>
              <Accordion title="澶栬" icon="馃帹" defaultOpen={true}><div className="form-group"><label>涓婚</label><select value={theme} onChange={e => { setTheme(e.target.value); localStorage.setItem("dd-theme", e.target.value); }}><option value="light">鈽€锔?娴呰壊</option><option value="dark">馃寵 娣辫壊</option></select></div></Accordion>
              <Accordion title="鏁版嵁绠＄悊" icon="馃捑" defaultOpen={true}><div className="button-row"><SecondaryButton onClick={handleExportBackup}>瀵煎嚭澶囦唤</SecondaryButton><GhostButton onClick={handleImportBackup}>瀵煎叆澶囦唤</GhostButton></div><div className="muted">鏁版嵁\u4fdd\u5b58鍦ㄦ湰鍦帮紝寤鸿瀹氭湡澶囦唤銆?/div></Accordion>
              <Accordion title="鍏充簬" icon="鈩癸笍"><div className="about-info"><div><b>Decision Diary</b> v0.4.0</div><div className="muted">鏈湴 AI 鍐崇瓥鍔╂墜</div><div className="muted">{data.entries.length} 澶?/ {data.events.length} 浜嬩欢 / {data.reviews.length} 澶嶇洏</div></div></Accordion>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
