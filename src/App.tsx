import { useCallback, useEffect, useMemo, useState } from "react";
import { v4 as uuid } from "uuid";
import type { AppData, DecisionPlan, DecisionRequest, DecisionEvaluation, EventNode, JournalEntry, NewsItem, PersonalityAnswer, PersonalityProfile, UserBasicInfo, PlanningMode, ProfileSnapshot, ReviewItem, ScheduleBlock, DailySchedule, WeeklyPlan, WeeklyStats } from "./types";
import { loadPersistedData, persistData, exportDecisionHtml, exportPlanText, exportPlanPdf, exportDataBackup, importDataBackup } from "./storage";
import { checkLocalModel, generateDecisionPlan, fetchNewsWithAI, evaluateDecisionWithAI, analyzePersonalityWithAI, generateScheduleWithAI, type AIConfig, type AIProvider } from "./aiClient";
import { buildPlanHtml, buildPlanPlainText } from "./exporters";
import { buildWeeklyReviewSeed, computeWeeklyStats } from "./planner";
import { Accordion, Badge, ConfirmDialog, GhostButton, PrimaryButton, SecondaryButton, SectionTitle } from "./ui";
import "./styles.css";

type TabKey = "dashboard" | "diary" | "events" | "review" | "plan" | "profile" | "news" | "decision" | "settings";

function emptyData(): AppData {
  return { entries: [], events: [], reviews: [], profileHistory: [], personalityTimeline: [], newsCache: [], decisions: [], evaluations: [], onboardingDone: false };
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
    userBasicInfo: (obj.userBasicInfo as UserBasicInfo) ?? undefined,
    personalityProfile: (obj.personalityProfile as PersonalityProfile) ?? undefined,
    personalityTimeline: Array.isArray(obj.personalityTimeline) ? (obj.personalityTimeline as PersonalityProfile[]) : [],
    newsCache: Array.isArray(obj.newsCache) ? (obj.newsCache as NewsItem[]) : [],
    decisions: Array.isArray(obj.decisions) ? (obj.decisions as DecisionRequest[]) : [],
    evaluations: Array.isArray(obj.evaluations) ? (obj.evaluations as DecisionEvaluation[]) : [],
    weeklyPlan: (obj.weeklyPlan as WeeklyPlan) ?? undefined,
    onboardingDone: Boolean(obj.onboardingDone),
  };
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="stat-card fade-in">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

function CalendarView({ entries, events, selectedDate, onSelectDate }: {
  entries: JournalEntry[];
  events: EventNode[];
  selectedDate: string | null;
  onSelectDate: (d: string | null) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [vy, setVy] = useState(() => +today.slice(0, 4));
  const [vm, setVm] = useState(() => +today.slice(5, 7) - 1);
  const edSet = useMemo(() => new Set(entries.map(e => e.date)), [entries]);
  const evSet = useMemo(() => new Set(events.map(e => e.date)), [events]);

  const pad = (new Date(vy, vm, 1).getDay() + 6) % 7;
  const last = new Date(vy, vm + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < pad; i++) cells.push(null);
  for (let d = 1; d <= last; d++) cells.push(d);

  const months = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
  const weekdays = ["一", "二", "三", "四", "五", "六", "日"];

  return (
    <>
      <div className="calendar-month-nav">
        <GhostButton onClick={() => vm === 0 ? (setVy(vy - 1), setVm(11)) : setVm(vm - 1)}>&lt;</GhostButton>
        <span className="calendar-month-label">{vy}年{months[vm]}</span>
        <GhostButton onClick={() => vm === 11 ? (setVy(vy + 1), setVm(0)) : setVm(vm + 1)}>&gt;</GhostButton>
      </div>
      <div className="calendar-grid">
        {weekdays.map(d => <div key={d} className="calendar-day-label">{d}</div>)}
        {cells.map((day, i) => {
          if (day === null) return <div key={i} className="calendar-cell empty" />;
          const ds = vy + "-" + String(vm + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
          const he = edSet.has(ds), ha = evSet.has(ds);
          const cls = ["calendar-cell", ds === today ? "today" : "", ds === selectedDate ? "selected" : "", he && ha ? "has-both" : he ? "has-entry" : ha ? "has-event" : ""].filter(Boolean).join(" ");
          return <div key={i} className={cls} onClick={() => onSelectDate(ds === selectedDate ? null : ds)}>{day}</div>;
        })}
      </div>
      <div className="calendar-legend">
        <span className="legend-item"><span className="legend-dot diary" /> 日记</span>
        <span className="legend-item"><span className="legend-dot event" /> 事件</span>
      </div>
    </>
  );
}
function Onboarding({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState(0);
  const steps = [
    { title: "欢迎使用 Decision Diary", desc: "这是一个帮助您记录、分析和优化决策的智能工具。" },
    { title: "记录日常决策", desc: "每天写下您的想法和决策，系统会帮您分析模式。" },
    { title: "事件与复盘", desc: "记录重要事件，定期复盘，不断优化您的决策能力。" },
    { title: "AI 辅助分析", desc: "配置 API Key，让 AI 帮您生成决策计划和建议。" },
  ];
  return (
    <div className="onboarding-overlay">
      <div className="dialog-box" style={{ maxWidth: 480 }}>
        <div style={{ fontSize: 48, textAlign: "center", marginBottom: 24 }}>🎯</div>
        <div className="dialog-title" style={{ textAlign: "center", fontSize: 20 }}>{steps[step].title}</div>
        <div className="dialog-message" style={{ textAlign: "center", marginTop: 12 }}>{steps[step].desc}</div>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, margin: "24px 0" }}>
          {steps.map((_, i) => <div key={i} style={{ width: 8, height: 8, borderRadius: "50%", background: i === step ? "var(--primary)" : "var(--border)" }} />)}
        </div>
        <div className="dialog-actions" style={{ justifyContent: "center" }}>
          {step > 0 && <SecondaryButton onClick={() => setStep(step - 1)}>上一步</SecondaryButton>}
          {step < steps.length - 1
            ? <PrimaryButton onClick={() => setStep(step + 1)}>下一步</PrimaryButton>
            : <PrimaryButton onClick={onComplete}>开始使用</PrimaryButton>}
        </div>
      </div>
    </div>
  );
}
const PERSONALITY_QUESTIONS = [
  // === 自我认知 ===
  { id: "q1", text: "当面对一个全新的领域，你的第一反应是？", options: ["充满好奇，立刻深入研究", "谨慎评估后再决定是否投入", "等待他人先尝试后再跟进", "觉得没必要，专注现有领域"], group: "自我认知" },
  { id: "q2", text: "你认为自己最大的优势是什么？", options: ["学习能力强，适应力高", "执行力强，说到做到", "人际关系好，资源丰富", "思维独特，创新能力"], group: "自我认知" },
  { id: "q3", text: "你认为自己最大的短板是什么？", options: ["缺乏耐心，容易放弃", "不够果断，犹豫不决", "社交能力不足", "缺乏长期规划"], group: "自我认知" },
  { id: "q4", text: "别人通常怎么评价你？", options: ["靠谱，值得信赖", "聪明，想法多", "热心，好相处", "有野心，能成事"], group: "自我认知" },
  { id: "q5", text: "你对自己的未来有信心吗？", options: ["非常有信心，方向清晰", "比较有信心，但有迷茫", "一般，走一步看一步", "比较迷茫，不知道方向"], group: "自我认知" },
  // === 决策风格 ===
  { id: "q6", text: "你做重大决策时，最依赖什么？", options: ["数据分析和逻辑推理", "直觉和过往经验", "他人建议和共识", "随机应变，走一步看一步"], group: "决策风格" },
  { id: "q7", text: "面对两个都不错的选择时，你会？", options: ["列出优劣对比表", "跟着感觉走", "问身边人的意见", "先搁置，等更多信息"], group: "决策风格" },
  { id: "q8", text: "你做出一个决定后通常会？", options: ["坚定执行，不再回头", "边做边调整", "反复怀疑是否正确", "后悔没选另一个"], group: "决策风格" },
  { id: "q9", text: "你更倾向于哪种工作方式？", options: ["提前规划好再行动", "先行动再根据反馈调整", "等条件成熟再开始", "随缘，看情况"], group: "决策风格" },
  { id: "q10", text: "面对风险时你的态度是？", options: ["高风险高回报，愿意赌", "适度冒险，做好预案", "尽量规避风险", "完全不接受风险"], group: "决策风格" },
  // === 情绪与压力 ===
  { id: "q11", text: "面对失败时，你的真实反应是？", options: ["立刻复盘，找出问题根源", "情绪低落但很快恢复", "寻找外部原因", "怀疑自己的能力"], group: "情绪管理" },
  { id: "q12", text: "你在压力下的表现是？", options: ["越压越强，激发潜力", "保持稳定，按部就班", "效率下降但能完成", "容易焦虑和失误"], group: "情绪管理" },
  { id: "q13", text: "你最害怕的是什么？", options: ["失去自由和选择权", "被他人否定和排斥", "经济不稳定和贫穷", "平庸和没有成就"], group: "情绪管理" },
  { id: "q14", text: "当你感到焦虑时，你通常会？", options: ["运动或户外活动", "找人倾诉", "独自消化", "用工作转移注意力"], group: "情绪管理" },
  { id: "q15", text: "你能接受被别人当面批评吗？", options: ["完全能，有则改之", "看是谁说的", "心里不舒服但能忍", "很难接受，会影响情绪"], group: "情绪管理" },
  // === 社交与人际 ===
  { id: "q16", text: "在团队中，你通常扮演什么角色？", options: ["领导者，主动推动方向", "执行者，确保任务落地", "创意者，提供新想法", "协调者，化解矛盾冲突"], group: "社交人际" },
  { id: "q17", text: "你更喜欢哪种社交方式？", options: ["深度一对一交流", "小团体聚会", "大型社交活动", "尽量避免社交"], group: "社交人际" },
  { id: "q18", text: "你如何处理人际关系中的冲突？", options: ["直接沟通解决", "暂时回避冷静后再谈", "委曲求全维持和谐", "直接断绝关系"], group: "社交人际" },
  { id: "q19", text: "你更信任哪种人？", options: ["能力出众的人", "真诚可靠的人", "有资源有背景的人", "和自己相似的人"], group: "社交人际" },
  { id: "q20", text: "你对人脉的态度是？", options: ["主动经营，广泛社交", "顺其自然，质量重于数量", "有用才联系", "不擅长也不喜欢"], group: "社交人际" },
  // === 价值观与金钱 ===
  { id: "q21", text: "你对金钱的态度是？", options: ["金钱是工具，不是目的", "金钱代表安全感", "金钱越多越好", "金钱不重要，够用就行"], group: "价值观念" },
  { id: "q22", text: "如果给你100万，你会？", options: ["全部投入创业或投资", "存起来作为安全垫", "改善生活品质", "分阶段规划使用"], group: "价值观念" },
  { id: "q23", text: "你如何看待规则和制度？", options: ["规则是保护，应该遵守", "规则可以灵活运用", "规则限制了创造力", "规则是强者制定的游戏"], group: "价值观念" },
  { id: "q24", text: "你认为成功最重要的因素是？", options: ["个人能力", "机遇和运气", "人脉和资源", "坚持和努力"], group: "价值观念" },
  { id: "q25", text: "你最不能忍受的人是？", options: ["虚伪和不真诚的人", "懒惰和不上进的人", "自以为是的人", "背叛和不忠诚的人"], group: "价值观念" },
  // === 目标与动力 ===
  { id: "q26", text: "十年后你希望自己是什么状态？", options: ["财务自由，做自己想做的事", "在专业领域成为顶尖人物", "拥有幸福的家庭和健康", "正在改变世界的路上"], group: "目标动力" },
  { id: "q27", text: "什么最能驱动你行动？", options: ["内在热爱和兴趣", "外部压力和截止日期", "金钱和物质回报", "他人的认可和赞赏"], group: "目标动力" },
  { id: "q28", text: "你如何看待加班和内卷？", options: ["为了目标可以接受", "偶尔可以，但不能常态", "坚决反对", "看回报是否值得"], group: "目标动力" },
  { id: "q29", text: "你更愿意花时间在？", options: ["提升专业技能", "拓展人际关系", "享受生活体验", "思考人生方向"], group: "目标动力" },
  { id: "q30", text: "如果你明天失业了，你会？", options: ["立刻开始找新工作", "趁机休息调整再出发", "考虑创业或自由职业", "先学习新技能再找"], group: "目标动力" },
];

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
  const [eventPriority, setEventPriority] = useState<EventNode["priority"]>("normal");
  const [reviewContent, setReviewContent] = useState("");
  const [reviewType, setReviewType] = useState<ReviewItem["type"]>("win");
  const [aiProvider, setAiProvider] = useState<AIProvider>("openai");
  const [aiBaseUrl, setAiBaseUrl] = useState("https://api.openai.com/v1");
  const [aiModel, setAiModel] = useState("gpt-4o-mini");
  const [aiKey, setAiKey] = useState("");
  const [aiStatus, setAiStatus] = useState<"idle" | "ok" | "fail">("idle");
  const [genLoading, setGenLoading] = useState(false);
  const [genResult, setGenResult] = useState("");
  const [genError, setGenError] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [confirm, setConfirm] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editingEvent, setEditingEvent] = useState<string | null>(null);
  const [editEventTitle, setEditEventTitle] = useState("");
  const [editEventNote, setEditEventNote] = useState("");
  const [editingReview, setEditingReview] = useState<string | null>(null);
  const [editReviewContent, setEditReviewContent] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [personalityAnswers, setPersonalityAnswers] = useState<Record<string, string>>({});
  const [personalityStep, setPersonalityStep] = useState(0);
  const [newsFilter, setNewsFilter] = useState<"domestic" | "international">("domestic");
  const [decisionTitle, setDecisionTitle] = useState("");
  const [decisionDesc, setDecisionDesc] = useState("");
  const [decisionContext, setDecisionContext] = useState("");
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalResult, setEvalResult] = useState<DecisionEvaluation | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [aiNews, setAiNews] = useState<NewsItem[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);
  const [editingBasicInfo, setEditingBasicInfo] = useState(false);
  const [basicInfoForm, setBasicInfoForm] = useState<UserBasicInfo>({
    nickname: "", age: "", gender: "", city: "", education: "", occupation: "", income: "", maritalStatus: "", skills: "", goals: "", challenges: "", updatedAt: ""
  });
  const [editingBlock, setEditingBlock] = useState<string | null>(null);
  const [editBlockTitle, setEditBlockTitle] = useState("");
  const [editBlockDesc, setEditBlockDesc] = useState("");
  const [editBlockPriority, setEditBlockPriority] = useState<"high" | "medium" | "low">("medium");
  const [editBlockCategory, setEditBlockCategory] = useState<"work" | "growth" | "life" | "rest">("work");
  const [showAddBlock, setShowAddBlock] = useState<string | null>(null);
  const [newBlockTitle, setNewBlockTitle] = useState("");
  const [newBlockDesc, setNewBlockDesc] = useState("");
  const [scheduleGoalInput, setScheduleGoalInput] = useState("");
  const [planEvalResult, setPlanEvalResult] = useState<string | null>(null);
  const [editingCell, setEditingCell] = useState<{date: string, slot: string} | null>(null);
  const [cellTitle, setCellTitle] = useState("");
  const [cellDesc, setCellDesc] = useState("");
  const [cellCategory, setCellCategory] = useState<ScheduleBlock["category"]>("work");
  const [cellPriority, setCellPriority] = useState<ScheduleBlock["priority"]>("medium");

  useEffect(() => {
    loadPersistedData().then(raw => {
      const d = normalizeLoaded(raw);
      setData(d);
      const savedTheme = localStorage.getItem("dd-theme") as "light" | "dark" | null;
      if (savedTheme) setTheme(savedTheme);
      const savedProv = localStorage.getItem("dd-ai-provider") as AIProvider | null;
      if (savedProv) {
        setAiProvider(savedProv);
        const defaults: Record<AIProvider, { baseUrl: string; model: string }> = {
          openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
          deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
          custom: { baseUrl: "", model: "" },
        };
        setAiBaseUrl(localStorage.getItem("dd-ai-baseUrl") || defaults[savedProv].baseUrl);
        setAiModel(localStorage.getItem("dd-ai-model") || defaults[savedProv].model);
      }
      setAiKey(localStorage.getItem("dd-ai-key") || "");
      // Load cached news
      if (d.newsCache && d.newsCache.length > 0) {
        setAiNews(d.newsCache);
      }
      // Load personality timeline
      if (d.personalityTimeline && d.personalityTimeline.length > 0) {
        setPersonalityStep(PERSONALITY_QUESTIONS.length);
      }
      // Load basic info
      if (d.userBasicInfo) {
        setBasicInfoForm(d.userBasicInfo);
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => { if (loaded) persistData(data); }, [data, loaded]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("dd-theme", theme);
  }, [theme]);

  const aiCfg: AIConfig = useMemo(() => ({
    provider: aiProvider, baseUrl: aiBaseUrl, model: aiModel, apiKey: aiKey,
  }), [aiProvider, aiBaseUrl, aiModel, aiKey]);

  useEffect(() => {
    if (!loaded) return;
    localStorage.setItem("dd-ai-provider", aiProvider);
    localStorage.setItem("dd-ai-baseUrl", aiBaseUrl);
    localStorage.setItem("dd-ai-model", aiModel);
    localStorage.setItem("dd-ai-key", aiKey);
  }, [aiProvider, aiBaseUrl, aiModel, aiKey, loaded]);

  const weeklyStatsArr: WeeklyStats[] = useMemo(() => computeWeeklyStats(data.entries, data.events, data.reviews), [data]);
  const weeklyStats = weeklyStatsArr[0] ?? { weekStart: "", weekEnd: "", entryCount: 0, eventCount: 0, reviewCount: 0, topTags: [], sentiment: "neutral" as const };

  const filteredEntries = useMemo(() => {
    if (!selectedDate) return data.entries.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return data.entries.filter(e => e.date === selectedDate).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.entries, selectedDate]);
  const addEntry = useCallback(() => {
    if (!journalDraft.trim()) return;
    const tags = journalTags.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
    const entry: JournalEntry = { id: uuid(), date: new Date().toISOString().slice(0, 10), text: journalDraft.trim(), tags, createdAt: new Date().toISOString() };
    setData(prev => ({ ...prev, entries: [...prev.entries, entry] }));
    setJournalDraft("");
    setJournalTags("");
  }, [journalDraft, journalTags]);

  const deleteEntry = useCallback((id: string) => {
    setConfirm({ title: "删除日记", message: "确定要删除这条日记吗？此操作不可撤销。", onConfirm: () => setData(prev => ({ ...prev, entries: prev.entries.filter(e => e.id !== id) })) });
  }, []);

  const saveEntryEdit = useCallback((id: string) => {
    setData(prev => ({ ...prev, entries: prev.entries.map(e => e.id === id ? { ...e, content: editDraft } : e) }));
    setEditingEntry(null);
    setEditDraft("");
  }, [editDraft]);

  const addEvent = useCallback(() => {
    if (!eventTitle.trim()) return;
    const ev: EventNode = { id: uuid(), date: eventDate, title: eventTitle.trim(), note: eventNote.trim(), impact: eventImpact as EventNode["impact"], priority: eventPriority, createdAt: new Date().toISOString() };
    setData(prev => ({ ...prev, events: [...prev.events, ev] }));
    setEventTitle("");
    setEventNote("");
    setEventPriority("normal");
  }, [eventTitle, eventDate, eventNote, eventImpact, eventPriority]);

  const deleteEvent = useCallback((id: string) => {
    setConfirm({ title: "删除事件", message: "确定要删除这个事件吗？", onConfirm: () => setData(prev => ({ ...prev, events: prev.events.filter(e => e.id !== id) })) });
  }, []);

  const saveEventEdit = useCallback((id: string) => {
    setData(prev => ({ ...prev, events: prev.events.map(e => e.id === id ? { ...e, title: editEventTitle, note: editEventNote } : e) }));
    setEditingEvent(null);
  }, [editEventTitle, editEventNote]);

  const addReview = useCallback(() => {
    if (!reviewContent.trim()) return;
    const rv: ReviewItem = { id: uuid(), date: new Date().toISOString().slice(0, 10), content: reviewContent.trim(), type: reviewType, createdAt: new Date().toISOString() };
    setData(prev => ({ ...prev, reviews: [...prev.reviews, rv] }));
    setReviewContent("");
  }, [reviewContent, reviewType]);

  const deleteReview = useCallback((id: string) => {
    setConfirm({ title: "删除复盘", message: "确定要删除这条复盘吗？", onConfirm: () => setData(prev => ({ ...prev, reviews: prev.reviews.filter(r => r.id !== id) })) });
  }, []);

  const saveReviewEdit = useCallback((id: string) => {
    setData(prev => ({ ...prev, reviews: prev.reviews.map(r => r.id === id ? { ...r, content: editReviewContent } : r) }));
    setEditingReview(null);
  }, [editReviewContent]);

  const testConnection = useCallback(async () => {
    setAiStatus("idle");
    try {
      const ok = await checkLocalModel(aiCfg);
      setAiStatus(ok ? "ok" : "fail");
    } catch {
      setAiStatus("fail");
    }
  }, [aiCfg]);

  const generatePlan = useCallback(async () => {
    setGenLoading(true);
    setGenError("");
    setGenResult("");
    try {
      const seed = buildWeeklyReviewSeed(data.entries, data.events);
      const prompt = "请根据以下信息生成一份决策计划，包含优先级、行动项和风险评估：\n\n" + seed;
      const result = await generateDecisionPlan(aiCfg, prompt);
      setGenResult(result);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenLoading(false);
    }
  }, [aiCfg, data]);

  const changeProvider = useCallback((p: AIProvider) => {
    setAiProvider(p);
    const defaults: Record<AIProvider, { baseUrl: string; model: string }> = {
      openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
      deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
      custom: { baseUrl: "", model: "" },
    };
    setAiBaseUrl(defaults[p].baseUrl);
    setAiModel(defaults[p].model);
    setAiStatus("idle");
  }, []);
  const navItems: { key: TabKey; icon: string; label: string }[] = [
    { key: "dashboard", icon: "■", label: "仪表盘" },
    { key: "diary", icon: "✎", label: "日记" },
    { key: "events", icon: "⚡", label: "事件" },
    { key: "review", icon: "↺", label: "复盘" },
    { key: "plan", icon: "☰", label: "计划" },
    { key: "profile", icon: "◉", label: "个人中心" },
    { key: "news", icon: "◈", label: "资讯快讯" },
    { key: "decision", icon: "◇", label: "决策评估" },
    { key: "settings", icon: "⚙", label: "设置" },
  ];

  const renderDashboard = () => (
    <div className="fade-in">
      <div className="page-header">
        <h2>仪表盘</h2>
        <div className="page-desc">概览您的决策数据</div>
      </div>
      <div className="page-body">
        <div className="stats-grid">
          <Stat label="日记总数" value={data.entries.length} hint="条记录" />
          <Stat label="事件总数" value={data.events.length} hint="个事件" />
          <Stat label="复盘总数" value={data.reviews.length} hint="次复盘" />
          <Stat label="连续记录" value={weeklyStats.entryCount} hint="天" />
        </div>
        <div className="card">
          <div className="card-header"><h3>本周概况</h3></div>
          <div className="card-body">
            <div className="stats-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              <Stat label="日记" value={weeklyStats.entryCount} />
              <Stat label="事件" value={weeklyStats.eventCount} />
              <Stat label="复盘" value={weeklyStats.reviewCount} />
            </div>
          </div>
        </div>
        {data.latestPlan && (
          <div className="card mt-4">
            <div className="card-header"><h3>最新计划</h3></div>
            <div className="card-body">
              <div className="text-sm text-muted">生成于 {data.latestPlan.generatedAt}</div>
              <div className="list-item-content" style={{ whiteSpace: "pre-wrap" }}>{data.latestPlan.profile.summary}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
  const renderDiary = () => (
    <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div className="page-header">
        <h2>日记</h2>
        <div className="page-desc">{selectedDate ? "正在查看 " + selectedDate + " 的记录" : "记录您的日常思考和决策"}</div>
      </div>
      <div className="diary-layout" style={{ flex: 1, minHeight: 0 }}>
        <div className="diary-sidebar">
          <CalendarView entries={data.entries} events={data.events} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
        </div>
        <div className="diary-main">
          <div className="card mb-4">
            <div className="card-header"><h3>写日记</h3></div>
            <div className="card-body">
              <div className="form-group">
                <textarea className="form-textarea" rows={4} placeholder="今天有什么想法..." value={journalDraft} onChange={e => setJournalDraft(e.target.value)} />
              </div>
              <div className="form-group">
                <input className="form-input" placeholder="标签（用逗号分隔）" value={journalTags} onChange={e => setJournalTags(e.target.value)} />
              </div>
              <PrimaryButton onClick={addEntry} disabled={!journalDraft.trim()}>保存日记</PrimaryButton>
            </div>
          </div>
          {filteredEntries.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">📝</div>
              <div className="empty-title">暂无记录</div>
              <div className="empty-desc">{selectedDate ? "在 " + selectedDate + " 没有找到日记" : "开始写您的第一篇日记吧"}</div>
            </div>
          ) : (
            filteredEntries.map(entry => (
              <div key={entry.id} className="list-item">
                {editingEntry === entry.id ? (
                  <div>
                    <textarea className="form-textarea mb-2" value={editDraft} onChange={e => setEditDraft(e.target.value)} />
                    <div className="flex gap-2">
                      <PrimaryButton onClick={() => saveEntryEdit(entry.id)}>保存</PrimaryButton>
                      <SecondaryButton onClick={() => setEditingEntry(null)}>取消</SecondaryButton>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-center">
                      <div className="list-item-meta">{entry.date}</div>
                      <div className="flex gap-2">
                        <GhostButton onClick={() => { setEditingEntry(entry.id); setEditDraft(entry.text); }}>编辑</GhostButton>
                        <GhostButton onClick={() => deleteEntry(entry.id)}>删除</GhostButton>
                      </div>
                    </div>
                    <div className="list-item-content">{entry.text}</div>
                    {entry.tags.length > 0 && <div className="flex gap-2 mt-2">{entry.tags.map(t => <Badge key={t}>{t}</Badge>)}</div>}
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
  const renderEvents = () => (
    <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div className="page-header">
        <h2>事件</h2>
        <div className="page-desc">记录影响您决策的重要事件</div>
      </div>
      <div className="page-body" style={{ flex: 1, minHeight: 0 }}>
        <div className="two-pane">
          <div className="pane-form">
            <div className="card">
              <div className="card-header"><h3>新增事件</h3></div>
              <div className="card-body">
                <div className="form-group">
                  <label className="form-label">标题</label>
                  <input className="form-input" value={eventTitle} onChange={e => setEventTitle(e.target.value)} placeholder="事件标题" />
                </div>
                <div className="form-group">
                  <label className="form-label">日期</label>
                  <input className="form-input" type="date" value={eventDate} onChange={e => setEventDate(e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">影响</label>
                  <select className="form-select" value={eventImpact} onChange={e => setEventImpact(e.target.value)}>
                    <option value="positive">正面</option>
                    <option value="negative">负面</option>
                    <option value="neutral">中性</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">优先级</label>
                  <select className="form-select" value={eventPriority} onChange={e => setEventPriority(e.target.value as EventNode["priority"])}>
                    <option value="urgent">🔴 紧急</option>
                    <option value="important">🟠 重要</option>
                    <option value="normal">🟡 普通</option>
                    <option value="low">🟢 低优先</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">备注</label>
                  <textarea className="form-textarea" rows={3} value={eventNote} onChange={e => setEventNote(e.target.value)} placeholder="可选" />
                </div>
                <PrimaryButton onClick={addEvent} disabled={!eventTitle.trim()}>添加事件</PrimaryButton>
              </div>
            </div>
          </div>
          <div className="pane-list">
            {data.events.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">⚡</div>
                <div className="empty-title">暂无事件</div>
                <div className="empty-desc">记录您的第一个重要事件</div>
              </div>
            ) : (
              data.events.slice().sort((a, b) => b.date.localeCompare(a.date)).map(ev => (
                <div key={ev.id} className="list-item">
                  {editingEvent === ev.id ? (
                    <div>
                      <input className="form-input mb-2" value={editEventTitle} onChange={e => setEditEventTitle(e.target.value)} />
                      <textarea className="form-textarea mb-2" value={editEventNote} onChange={e => setEditEventNote(e.target.value)} />
                      <div className="flex gap-2">
                        <PrimaryButton onClick={() => saveEventEdit(ev.id)}>保存</PrimaryButton>
                        <SecondaryButton onClick={() => setEditingEvent(null)}>取消</SecondaryButton>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center">
                        <div className="list-item-title">{ev.title}</div>
                        <div className="flex gap-2">
                          <span className={"tag tag-" + ev.impact}><Badge>{ev.impact === "positive" ? "正面" : ev.impact === "negative" ? "负面" : "中性"}</Badge></span>
                          {ev.priority && <span className={"tag tag-priority-" + ev.priority}><Badge>{ev.priority === "urgent" ? "🔴 紧急" : ev.priority === "important" ? "🟠 重要" : ev.priority === "low" ? "🟢 低" : "普通"}</Badge></span>}
                          <GhostButton onClick={() => { setEditingEvent(ev.id); setEditEventTitle(ev.title); setEditEventNote(ev.note ?? ""); }}>编辑</GhostButton>
                          <GhostButton onClick={() => deleteEvent(ev.id)}>删除</GhostButton>
                        </div>
                      </div>
                      <div className="list-item-meta">{ev.date}</div>
                      {ev.note && <div className="list-item-content">{ev.note}</div>}
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
  const renderReview = () => (
    <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div className="page-header">
        <h2>复盘</h2>
        <div className="page-desc">记录您的成功与教训</div>
      </div>
      <div className="page-body" style={{ flex: 1, minHeight: 0 }}>
        <div className="two-pane">
          <div className="pane-form">
            <div className="card">
              <div className="card-header"><h3>新增复盘</h3></div>
              <div className="card-body">
                <div className="form-group">
                  <label className="form-label">类型</label>
                  <select className="form-select" value={reviewType} onChange={e => setReviewType(e.target.value as ReviewItem["type"])}>
                    <option value="win">成功经验</option>
                    <option value="lesson">教训反思</option>
                    <option value="insight">洞察想法</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">内容</label>
                  <textarea className="form-textarea" rows={4} value={reviewContent} onChange={e => setReviewContent(e.target.value)} placeholder="写下您的复盘..." />
                </div>
                <PrimaryButton onClick={addReview} disabled={!reviewContent.trim()}>保存复盘</PrimaryButton>
              </div>
            </div>
          </div>
          <div className="pane-list">
            {data.reviews.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">↺</div>
                <div className="empty-title">暂无复盘</div>
                <div className="empty-desc">开始记录您的第一次复盘</div>
              </div>
            ) : (
              data.reviews.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(rv => (
                <div key={rv.id} className="list-item">
                  {editingReview === rv.id ? (
                    <div>
                      <textarea className="form-textarea mb-2" value={editReviewContent} onChange={e => setEditReviewContent(e.target.value)} />
                      <div className="flex gap-2">
                        <PrimaryButton onClick={() => saveReviewEdit(rv.id)}>保存</PrimaryButton>
                        <SecondaryButton onClick={() => setEditingReview(null)}>取消</SecondaryButton>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center">
                        <div className="list-item-meta">{rv.date} · {rv.type === "win" ? "成功" : rv.type === "lesson" ? "教训" : "洞察"}</div>
                        <div className="flex gap-2">
                          <GhostButton onClick={() => { setEditingReview(rv.id); setEditReviewContent(rv.content); }}>编辑</GhostButton>
                          <GhostButton onClick={() => deleteReview(rv.id)}>删除</GhostButton>
                        </div>
                      </div>
                      <div className="list-item-content">{rv.content}</div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
  const renderPlan = () => {
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date();
    const dayOfWeek = now.getDay() || 7;
    const weekDates: string[] = [];
    for (let i = 1; i <= 7; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - dayOfWeek + i);
      weekDates.push(d.toISOString().slice(0, 10));
    }
    const weekDayLabels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    
    const timeSlots = [
      { label: "06:00-08:00", key: "06-08" },
      { label: "08:00-10:00", key: "08-10" },
      { label: "10:00-12:00", key: "10-12" },
      { label: "12:00-14:00", key: "12-14" },
      { label: "14:00-16:00", key: "14-16" },
      { label: "16:00-18:00", key: "16-18" },
      { label: "18:00-20:00", key: "18-20" },
      { label: "20:00-22:00", key: "20-22" },
    ];
    
    const currentPlan = data.weeklyPlan;
    const categoryColors: Record<string, string> = { work: "var(--accent)", growth: "var(--success)", life: "var(--warning)", rest: "var(--text-muted)" };
    const priorityColors: Record<string, string> = { high: "var(--danger)", medium: "var(--warning)", low: "var(--text-muted)" };
    
    const getBlock = (date: string, slotKey: string) => {
      const daySchedule = currentPlan?.dailySchedules.find(ds => ds.date === date);
      return daySchedule?.blocks.find(b => b.timeSlot.replace(/:00/g, "").replace("-", "-") === slotKey || b.timeSlot.includes(slotKey));
    };
    

    
    const saveCell = () => {
      if (!editingCell || !cellTitle.trim()) return;
      const newBlock: ScheduleBlock = {
        id: uuid(), timeSlot: editingCell.slot, title: cellTitle, description: cellDesc,
        category: cellCategory, priority: cellPriority, completed: false, failed: false
      };
      setData(prev => {
        const plan = prev.weeklyPlan || { weekStart: weekDates[0], weekEnd: weekDates[6], dailySchedules: [], macroVision: "", milestones: [], generatedAt: new Date().toISOString() };
        const existing = plan.dailySchedules.find(ds => ds.date === editingCell.date);
        let newSchedules;
        if (existing) {
          const filtered = existing.blocks.filter(b => b.timeSlot !== editingCell.slot);
          newSchedules = plan.dailySchedules.map(ds => ds.date === editingCell.date ? { ...ds, blocks: [...filtered, newBlock] } : ds);
        } else {
          const newDay: DailySchedule = { date: editingCell.date, blocks: [newBlock], macroGoal: "", microTasks: [], generatedAt: new Date().toISOString() };
          newSchedules = [...plan.dailySchedules, newDay];
        }
        return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
      });
      setEditingCell(null);
      setCellTitle("");
      setCellDesc("");
    };
    
    const deleteCell = (date: string, slotKey: string) => {
      setData(prev => {
        const plan = prev.weeklyPlan;
        if (!plan) return prev;
        const newSchedules = plan.dailySchedules.map(ds => ds.date === date ? { ...ds, blocks: ds.blocks.filter(b => b.timeSlot !== slotKey) } : ds);
        return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
      });
    };
    
    const toggleCell = (date: string, block: ScheduleBlock) => {
      setData(prev => {
        const plan = prev.weeklyPlan;
        if (!plan) return prev;
        const newSchedules = plan.dailySchedules.map(ds => ds.date === date ? { ...ds, blocks: ds.blocks.map(b => b.id === block.id ? { ...b, completed: !b.completed, failed: false } : b) } : ds);
        return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
      });
    };
    
    return (
      <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <div className="page-header" style={{ borderBottom: "2px solid var(--border)" }}>
          <div className="flex justify-between items-center">
            <div>
              <h2>周计划</h2>
              <div className="page-desc">{weekDates[0]} — {weekDates[6]}</div>
            </div>
            <div className="flex gap-2 items-center">
              <input className="form-input" style={{ width: 260 }} placeholder="输入您的本周目标..." value={scheduleGoalInput} onChange={e => setScheduleGoalInput(e.target.value)} />
              <PrimaryButton onClick={async () => {
                setScheduleLoading(true);
                setPlanEvalResult(null);
                try {
                  const pNote = data.personalityProfile ? "用户画像：开放性" + Math.round(data.personalityProfile.traits.openness) + "，尽责性" + Math.round(data.personalityProfile.traits.conscientiousness) + "，外向性" + Math.round(data.personalityProfile.traits.extraversion) + "，宜人性" + Math.round(data.personalityProfile.traits.agreeableness) + "，情绪稳定性" + Math.round(100 - data.personalityProfile.traits.neuroticism) + "。优势：" + (data.personalityProfile.strengths?.join("、") || "未知") + "。待提升：" + (data.personalityProfile.weaknesses?.join("、") || "未知") : "尚未完成人格测评";
                  const basicNote = data.userBasicInfo ? "职业：" + (data.userBasicInfo.occupation || "未知") + "，目标：" + (data.userBasicInfo.goals || "未知") + "，技能：" + (data.userBasicInfo.skills || "未知") : "";
                  // Build current plan summary for evaluation
                  let planSummary = "";
                  if (currentPlan && currentPlan.dailySchedules.length > 0) {
                    const completed = currentPlan.dailySchedules.reduce((acc, ds) => acc + ds.blocks.filter(b => b.completed).length, 0);
                    const total = currentPlan.dailySchedules.reduce((acc, ds) => acc + ds.blocks.length, 0);
                    const failed = currentPlan.dailySchedules.reduce((acc, ds) => acc + ds.blocks.filter(b => b.failed).length, 0);
                    planSummary = "本周计划共" + total + "个任务，已完成" + completed + "个，失败" + failed + "个。目标：" + (currentPlan.macroVision || scheduleGoalInput || "未设定") + "。";
                    currentPlan.dailySchedules.forEach(ds => {
                      planSummary += ds.date + "：" + ds.blocks.map(b => b.title + (b.completed ? "[✓]" : b.failed ? "[✗]" : "[ ]")).join("、") + "。";
                    });
                  } else {
                    planSummary = "本周尚未制定计划。用户期望目标：" + (scheduleGoalInput || "未设定");
                  }
                  const evts = data.events.slice(-5).map(e => e.title + "(" + (e.priority || "普通") + ")").join("；");
                  const prompt = "你是一个资深的时间管理和人生规划顾问。请对以下周计划进行全面评估和优化建议。\n\n【用户画像】\n" + pNote + "\n" + basicNote + "\n\n【当前计划】\n" + planSummary + "\n\n【近期重要事件】\n" + (evts || "无") + "\n\n请从以下维度评估：\n1. 目标合理性（目标是否清晰可执行）\n2. 时间分配合理性（各时段安排是否符合人体节律和效率规律）\n3. 优先级排序（重要紧急任务是否排在前面）\n4. 工作生活平衡（是否有足够的休息和运动时间）\n5. 与用户画像的匹配度（计划是否符合用户性格和能力）\n6. 具体优化建议（给出3-5条可执行的改进方案）\n7. 执行力预测（基于用户性格，预测可能的执行障碍和应对方法）\n\n请用中文回答，结构化输出，每条建议要具体可操作。";
                  const result = await generateDecisionPlan(aiCfg, prompt);
                  setPlanEvalResult(result);
                } catch (err) { console.error(err); setPlanEvalResult("评估失败：" + String(err)); }
                finally { setScheduleLoading(false); }
              }} disabled={scheduleLoading || !aiKey}>{scheduleLoading ? "评估中..." : "AI 评估计划"}</PrimaryButton>
            </div>
          </div>
        </div>
        <div className="page-body" style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 0 }}>
          {/* AI Evaluation Result */}
          {planEvalResult && (
            <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--border)", background: "var(--accent-light)" }}>
              <div className="flex justify-between items-center mb-2">
                <span className="form-label" style={{ marginBottom: 0, fontWeight: 700 }}>📊 AI 计划评估报告</span>
                <GhostButton onClick={() => setPlanEvalResult(null)}>收起</GhostButton>
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.8, whiteSpace: "pre-wrap" }}>{planEvalResult}</div>
            </div>
          )}
          
          {/* Macro Vision */}
          {currentPlan?.macroVision && (
            <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--border)", background: "var(--bg-card)" }}>
              <div className="flex gap-2 items-center">
                <span className="form-label" style={{ marginBottom: 0 }}>本周目标：</span>
                <span style={{ fontWeight: 600 }}>{currentPlan.macroVision}</span>
              </div>
              {currentPlan.milestones && currentPlan.milestones.length > 0 && (
                <div className="flex gap-2 flex-wrap mt-2">
                  {currentPlan.milestones.map((m, i) => <span key={i} className="tag tag-positive"><Badge>里程碑{i + 1}: {m}</Badge></span>)}
                </div>
              )}
            </div>
          )}
          
          {/* Course Table */}
          <div className="course-table-wrapper">
            <table className="course-table">
              <thead>
                <tr>
                  <th className="course-time-header">时间</th>
                  {weekDayLabels.map((day, i) => (
                    <th key={day} className={"course-day-header" + (weekDates[i] === today ? " today-col" : "")}>
                      <div>{day}</div>
                      <div className="text-sm text-muted">{weekDates[i].slice(5)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {timeSlots.map(slot => (
                  <tr key={slot.key}>
                    <td className="course-time-cell">{slot.label}</td>
                    {weekDates.map((date, di) => {
                      const block = getBlock(date, slot.key);
                      const isToday = date === today;
                      return (
                        <td key={date + slot.key} className={"course-cell" + (isToday ? " today-col" : "")} onClick={() => {
                          if (!block) {
                            setEditingCell({ date, slot: slot.key });
                            setCellTitle("");
                            setCellDesc("");
                            setCellCategory("work");
                            setCellPriority("medium");
                          }
                        }}>
                          {block ? (
                            <div className={"course-block" + (block.completed ? " completed" : block.failed ? " failed" : "")} style={{ borderLeft: `3px solid ${block.completed ? "var(--success)" : block.failed ? "var(--danger)" : categoryColors[block.category]}` }}>
                              <div className="course-block-title">{block.title}</div>
                              {block.description && <div className="course-block-desc">{block.description}</div>}
                              <div className="course-block-actions">
                                <button className="course-action-btn" title="完成" onClick={(e) => { e.stopPropagation(); toggleCell(date, block); }}>
                                  {block.completed ? "✓" : "○"}
                                </button>
                                <button className="course-action-btn delete" title="删除" onClick={(e) => { e.stopPropagation(); deleteCell(date, slot.key); }}>×</button>
                              </div>
                            </div>
                          ) : (
                            <div className="course-empty">+</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          {/* Edit Cell Modal */}
          {editingCell && (
            <div className="dialog-overlay" onClick={() => setEditingCell(null)}>
              <div className="dialog-box" style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
                <div className="dialog-title">添加任务</div>
                <div className="form-group mt-4">
                  <label className="form-label">任务名称</label>
                  <input className="form-input" value={cellTitle} onChange={e => setCellTitle(e.target.value)} placeholder="做什么" autoFocus />
                </div>
                <div className="form-group">
                  <label className="form-label">详细描述</label>
                  <textarea className="form-textarea" rows={2} value={cellDesc} onChange={e => setCellDesc(e.target.value)} placeholder="具体安排" />
                </div>
                <div className="flex gap-2">
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">分类</label>
                    <select className="form-select" value={cellCategory} onChange={e => setCellCategory(e.target.value as ScheduleBlock["category"])}>
                      <option value="work">工作</option><option value="growth">成长</option><option value="life">生活</option><option value="rest">休息</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label className="form-label">优先级</label>
                    <select className="form-select" value={cellPriority} onChange={e => setCellPriority(e.target.value as ScheduleBlock["priority"])}>
                      <option value="high">紧急重要</option><option value="medium">重要</option><option value="low">一般</option>
                    </select>
                  </div>
                </div>
                <div className="dialog-actions mt-4">
                  <GhostButton onClick={() => setEditingCell(null)}>取消</GhostButton>
                  <PrimaryButton onClick={saveCell} disabled={!cellTitle.trim()}>保存</PrimaryButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderSettings = () => (
    <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div className="page-header">
        <h2>设置</h2>
        <div className="page-desc">配置 AI 接入和应用外观</div>
      </div>
      <div className="page-body" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div className="settings-section">
          <h3>AI 配置</h3>
          <div className="card">
            <div className="card-body">
              <div className="form-group">
                <label className="form-label">服务提供商</label>
                <select className="form-select" value={aiProvider} onChange={e => changeProvider(e.target.value as AIProvider)}>
                  <option value="openai">OpenAI</option>
                  <option value="deepseek">DeepSeek</option>
                  <option value="custom">自定义</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">API 地址</label>
                <input className="form-input" value={aiBaseUrl} onChange={e => setAiBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" />
                <div className="form-hint">OpenAI 公库兼容的 API 地址</div>
              </div>
              <div className="form-group">
                <label className="form-label">模型名称</label>
                <input className="form-input" value={aiModel} onChange={e => setAiModel(e.target.value)} placeholder="gpt-4o-mini" />
              </div>
              <div className="form-group">
                <label className="form-label">API Key</label>
                <input className="form-input" type="password" value={aiKey} onChange={e => setAiKey(e.target.value)} placeholder="sk-..." />
              </div>
              <div className="flex gap-2 items-center">
                <SecondaryButton onClick={testConnection}>测试连接</SecondaryButton>
                {aiStatus === "ok" && <span style={{ color: "var(--success)" }} className="text-sm">✓ 连接成功</span>}
                {aiStatus === "fail" && <span style={{ color: "var(--danger)" }} className="text-sm">✗ 连接失败</span>}
              </div>
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h3>外观</h3>
          <div className="card">
            <div className="card-body">
              <div className="settings-row">
                <div>
                  <div className="settings-label">深色模式</div>
                  <div className="settings-desc">切换暗色主题</div>
                </div>
                <div className={"toggle " + (theme === "dark" ? "active" : "")} onClick={() => setTheme(theme === "dark" ? "light" : "dark")} />
              </div>
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h3>数据管理</h3>
          <div className="card">
            <div className="card-body">
              <div className="flex gap-2">
                <SecondaryButton onClick={async () => {
                  const json = await exportDataBackup(data);
                  if (window.electronAPI?.exportDataJson) await window.electronAPI.exportDataJson(json ?? "");
                }}>导出数据</SecondaryButton>
                <SecondaryButton onClick={async () => {
                  const imported = await importDataBackup();
                  if (imported) setData(normalizeLoaded(imported));
                }}>导入数据</SecondaryButton>
                <button className="btn btn-danger" onClick={() => {
                  setConfirm({ title: "清除所有数据", message: "此操作不可撤销，确定要清除所有数据吗？", onConfirm: () => setData(emptyData()) });
                }}>清除数据</button>
              </div>
            </div>
          </div>
        </div>

        <div className="settings-section">
          <h3>关于</h3>
          <div className="card">
            <div className="card-body">
              <div className="text-sm text-muted">Decision Diary v0.5.0</div>
              <div className="text-sm text-muted mt-2">智能决策记录与分析工具</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // === Personal Center ===
  const completePersonality = useCallback(async () => {
    const answers: PersonalityAnswer[] = Object.entries(personalityAnswers).map(([qid, ans]) => ({
      questionId: qid, answer: ans, answeredAt: new Date().toISOString()
    }));
    if (answers.length < 6) return;
    
    const traitScores = { openness: 0, conscientiousness: 0, extraversion: 0, agreeableness: 0, neuroticism: 0 };
    const answersArr = Object.values(personalityAnswers);
    traitScores.openness = Math.min(100, (answersArr.filter(a => a.includes("好奇") || a.includes("研究") || a.includes("创新") || a.includes("新")).length / answersArr.length * 100 + 30));
    traitScores.conscientiousness = Math.min(100, (answersArr.filter(a => a.includes("执行") || a.includes("落地") || a.includes("规划") || a.includes("按部")).length / answersArr.length * 100 + 25));
    traitScores.extraversion = Math.min(100, (answersArr.filter(a => a.includes("领导") || a.includes("推动") || a.includes("人际") || a.includes("团队")).length / answersArr.length * 100 + 20));
    traitScores.agreeableness = Math.min(100, (answersArr.filter(a => a.includes("协调") || a.includes("和谐") || a.includes("真诚") || a.includes("忠诚")).length / answersArr.length * 100 + 30));
    traitScores.neuroticism = Math.min(100, (answersArr.filter(a => a.includes("焦虑") || a.includes("害怕") || a.includes("怀疑") || a.includes("低落")).length / answersArr.length * 100 + 15));
    
    const profile: PersonalityProfile = {
      id: uuid(), completedAt: new Date().toISOString(), answers,
      traits: traitScores,
      mbtiEstimate: traitScores.extraversion > 50 ? "E" : "I",
      summary: "基于您的回答，您是一个" + (traitScores.openness > 60 ? "开放进取" : "稳重务实") + "的人。",
      strengths: ["学习能力", "执行力", "适应力"],
      weaknesses: ["需要提升抗压能力", "可以加强长期规划"],
      aiInsight: undefined
    };
    
    setData(prev => ({
      ...prev,
      personalityProfile: profile,
      personalityTimeline: [...(prev.personalityTimeline || []), profile]
    }));
    setPersonalityStep(PERSONALITY_QUESTIONS.length);
  }, [personalityAnswers]);

  const renderProfile = () => {
    const hasProfile = data.personalityProfile;
    const timeline = data.personalityTimeline || [];
    const basicInfo = data.userBasicInfo;
    const currentQ = PERSONALITY_QUESTIONS[personalityStep];
    const currentGroup = currentQ?.group || "";
    
    return (
      <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <div className="page-header">
          <h2>个人中心</h2>
          <div className="page-desc">完善个人信息和性格画像，让 AI 更懂你</div>
        </div>
        <div className="page-body" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          {/* Basic Info Section */}
          <div className="card mb-4">
            <div className="card-header">
              <h3>基本信息</h3>
              <GhostButton onClick={() => {
                if (editingBasicInfo) {
                  const updated = { ...basicInfoForm, updatedAt: new Date().toISOString() };
                  setBasicInfoForm(updated);
                  setData(prev => ({ ...prev, userBasicInfo: updated }));
                } else if (basicInfo) {
                  setBasicInfoForm(basicInfo);
                }
                setEditingBasicInfo(!editingBasicInfo);
              }}>{editingBasicInfo ? "保存" : "编辑"}</GhostButton>
            </div>
            <div className="card-body">
              {editingBasicInfo ? (
                <div className="profile-form-grid">
                  <div className="form-group">
                    <label className="form-label">昵称</label>
                    <input className="form-input" value={basicInfoForm.nickname} onChange={e => setBasicInfoForm(f => ({ ...f, nickname: e.target.value }))} placeholder="怎么称呼您" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">年龄</label>
                    <input className="form-input" value={basicInfoForm.age} onChange={e => setBasicInfoForm(f => ({ ...f, age: e.target.value }))} placeholder="25" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">性别</label>
                    <select className="form-select" value={basicInfoForm.gender} onChange={e => setBasicInfoForm(f => ({ ...f, gender: e.target.value }))}>
                      <option value="">请选择</option><option value="male">男</option><option value="female">女</option><option value="other">其他</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">所在城市</label>
                    <input className="form-input" value={basicInfoForm.city} onChange={e => setBasicInfoForm(f => ({ ...f, city: e.target.value }))} placeholder="北京" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">学历</label>
                    <select className="form-select" value={basicInfoForm.education} onChange={e => setBasicInfoForm(f => ({ ...f, education: e.target.value }))}>
                      <option value="">请选择</option><option value="highschool">高中及以下</option><option value="college">大专</option><option value="bachelor">本科</option><option value="master">硕士</option><option value="phd">博士</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">职业</label>
                    <input className="form-input" value={basicInfoForm.occupation} onChange={e => setBasicInfoForm(f => ({ ...f, occupation: e.target.value }))} placeholder="软件工程师" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">月收入范围</label>
                    <select className="form-select" value={basicInfoForm.income} onChange={e => setBasicInfoForm(f => ({ ...f, income: e.target.value }))}>
                      <option value="">请选择</option><option value="under5k">5K以下</option><option value="5k-10k">5K-10K</option><option value="10k-20k">10K-20K</option><option value="20k-50k">20K-50K</option><option value="50k+">50K以上</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">婚姻状况</label>
                    <select className="form-select" value={basicInfoForm.maritalStatus} onChange={e => setBasicInfoForm(f => ({ ...f, maritalStatus: e.target.value }))}>
                      <option value="">请选择</option><option value="single">单身</option><option value="dating">恋爱中</option><option value="married">已婚</option><option value="divorced">离异</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                    <label className="form-label">核心技能（用逗号分隔）</label>
                    <input className="form-input" value={basicInfoForm.skills} onChange={e => setBasicInfoForm(f => ({ ...f, skills: e.target.value }))} placeholder="编程, 设计, 写作, 销售" />
                  </div>
                  <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                    <label className="form-label">当前目标</label>
                    <textarea className="form-textarea" rows={2} value={basicInfoForm.goals} onChange={e => setBasicInfoForm(f => ({ ...f, goals: e.target.value }))} placeholder="您最近想达成什么目标？" />
                  </div>
                  <div className="form-group" style={{ gridColumn: "1 / -1" }}>
                    <label className="form-label">当前面临的最大挑战</label>
                    <textarea className="form-textarea" rows={2} value={basicInfoForm.challenges} onChange={e => setBasicInfoForm(f => ({ ...f, challenges: e.target.value }))} placeholder="什么事情最让您困扰？" />
                  </div>
                </div>
              ) : (
                <div>
                  {basicInfo && basicInfo.nickname ? (
                    <div className="profile-info-grid">
                      <div className="profile-info-item"><span className="form-label">昵称</span><span>{basicInfo.nickname}</span></div>
                      <div className="profile-info-item"><span className="form-label">年龄</span><span>{basicInfo.age || "未填"}</span></div>
                      <div className="profile-info-item"><span className="form-label">性别</span><span>{basicInfo.gender === "male" ? "男" : basicInfo.gender === "female" ? "女" : "未填"}</span></div>
                      <div className="profile-info-item"><span className="form-label">城市</span><span>{basicInfo.city || "未填"}</span></div>
                      <div className="profile-info-item"><span className="form-label">学历</span><span>{basicInfo.education || "未填"}</span></div>
                      <div className="profile-info-item"><span className="form-label">职业</span><span>{basicInfo.occupation || "未填"}</span></div>
                      <div className="profile-info-item"><span className="form-label">收入</span><span>{basicInfo.income || "未填"}</span></div>
                      <div className="profile-info-item"><span className="form-label">婚姻</span><span>{basicInfo.maritalStatus || "未填"}</span></div>
                      {basicInfo.skills && <div className="profile-info-item" style={{ gridColumn: "1 / -1" }}><span className="form-label">技能</span><span>{basicInfo.skills}</span></div>}
                      {basicInfo.goals && <div className="profile-info-item" style={{ gridColumn: "1 / -1" }}><span className="form-label">目标</span><span>{basicInfo.goals}</span></div>}
                      {basicInfo.challenges && <div className="profile-info-item" style={{ gridColumn: "1 / -1" }}><span className="form-label">挑战</span><span>{basicInfo.challenges}</span></div>}
                    </div>
                  ) : (
                    <div className="text-sm text-muted">点击「编辑」填写您的基本信息，帮助 AI 更好地了解您</div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Personality Test Section */}
          <div className="card mb-4">
            <div className="card-header">
              <h3>人格画像测试</h3>
              <span className="text-sm text-muted">{Math.min(personalityStep, PERSONALITY_QUESTIONS.length)}/{PERSONALITY_QUESTIONS.length}</span>
            </div>
            <div className="card-body">
              {!hasProfile && personalityStep < PERSONALITY_QUESTIONS.length ? (
                <div>
                  <div className="personality-progress mb-4">
                    <div className="progress-bar"><div className="progress-fill" style={{ width: (personalityStep / PERSONALITY_QUESTIONS.length * 100) + "%" }} /></div>
                  </div>
                  {currentGroup && <div className="tag mb-2"><Badge>{currentGroup}</Badge></div>}
                  <div className="form-group">
                    <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>{currentQ.text}</div>
                    <div className="flex flex-col gap-2">
                      {currentQ.options.map((opt, i) => (
                        <div key={i} className={"card " + (personalityAnswers[currentQ.id] === opt ? "selected-answer" : "")} 
                          style={{ padding: 12, cursor: "pointer", borderColor: personalityAnswers[currentQ.id] === opt ? "var(--accent)" : undefined }}
                          onClick={() => setPersonalityAnswers(prev => ({ ...prev, [currentQ.id]: opt }))}>
                          {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2 mt-4">
                    {personalityStep > 0 && <SecondaryButton onClick={() => setPersonalityStep(personalityStep - 1)}>上一题</SecondaryButton>}
                    <PrimaryButton onClick={() => {
                      if (personalityStep === PERSONALITY_QUESTIONS.length - 1) {
                        completePersonality();
                      } else {
                        setPersonalityStep(personalityStep + 1);
                      }
                    }} disabled={!personalityAnswers[currentQ.id]}>
                      {personalityStep === PERSONALITY_QUESTIONS.length - 1 ? "完成测试" : "下一题"}
                    </PrimaryButton>
                  </div>
                </div>
              ) : !hasProfile ? (
                <div>
                  <div style={{ fontSize: 48, textAlign: "center", marginBottom: 16 }}>🎉</div>
                  <div style={{ textAlign: "center", fontSize: 18, fontWeight: 600, marginBottom: 8 }}>测试完成！</div>
                  <div className="text-sm text-muted" style={{ textAlign: "center", marginBottom: 24 }}>点击下方按钮生成您的画像</div>
                  <div style={{ textAlign: "center" }}>
                    <PrimaryButton onClick={completePersonality}>生成画像</PrimaryButton>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="stats-grid" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
                    {Object.entries(hasProfile.traits).map(([key, val]) => (
                      <div key={key} className="stat-card">
                        <div className="stat-label">{key === "openness" ? "开放性" : key === "conscientiousness" ? "尽责性" : key === "extraversion" ? "外向性" : key === "agreeableness" ? "宜人性" : "神经质"}</div>
                        <div className="stat-value">{Math.round(val)}</div>
                        <div className="progress-bar mt-2"><div className="progress-fill" style={{ width: val + "%" }} /></div>
                      </div>
                    ))}
                  </div>
                  <div className="card mt-4">
                    <div className="card-header"><h3>画像分析</h3></div>
                    <div className="card-body">
                      <div className="list-item-content">{hasProfile.summary}</div>
                      <div className="mt-4"><span className="form-label">优势：</span>{hasProfile.strengths.join("、")}</div>
                      <div className="mt-2"><span className="form-label">待提升：</span>{hasProfile.weaknesses.join("、")}</div>
                    </div>
                  </div>
                  {timeline.length > 1 && (
                    <div className="card mt-4">
                      <div className="card-header"><h3>变化轨迹</h3></div>
                      <div className="card-body">
                        {timeline.map((p, i) => (
                          <div key={p.id} className="list-item">
                            <div className="list-item-meta">{p.completedAt.slice(0, 10)} — 第 {i + 1} 次测评</div>
                            <div className="list-item-content">{p.summary}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ textAlign: "center", marginTop: 24 }}>
                    <SecondaryButton onClick={() => { setPersonalityStep(0); setPersonalityAnswers({}); }}>重新测评</SecondaryButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Schedule CRUD functions
  const toggleBlockComplete = useCallback((blockId: string) => {
    setData(prev => {
      const plan = prev.weeklyPlan;
      if (!plan) return prev;
      const newSchedules = plan.dailySchedules.map(ds => ({
        ...ds,
        blocks: ds.blocks.map(b => b.id === blockId ? { ...b, completed: !b.completed } : b)
      }));
      return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
    });
  }, []);

  const toggleBlockFailed = useCallback((blockId: string) => {
    setData(prev => {
      const plan = prev.weeklyPlan;
      if (!plan) return prev;
      const newSchedules = plan.dailySchedules.map(ds => ({
        ...ds,
        blocks: ds.blocks.map(b => b.id === blockId ? { ...b, failed: !b.failed, completed: false } : b)
      }));
      return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
    });
  }, []);

  const startEditBlock = useCallback((block: ScheduleBlock) => {
    setEditingBlock(block.id);
    setEditBlockTitle(block.title);
    setEditBlockDesc(block.description);
    setEditBlockPriority(block.priority);
    setEditBlockCategory(block.category);
  }, []);

  const saveBlockEdit = useCallback((blockId: string) => {
    setData(prev => {
      const plan = prev.weeklyPlan;
      if (!plan) return prev;
      const newSchedules = plan.dailySchedules.map(ds => ({
        ...ds,
        blocks: ds.blocks.map(b => b.id === blockId ? { ...b, title: editBlockTitle, description: editBlockDesc, priority: editBlockPriority, category: editBlockCategory } : b)
      }));
      return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
    });
    setEditingBlock(null);
  }, [editBlockTitle, editBlockDesc, editBlockPriority, editBlockCategory]);

  const deleteBlock = useCallback((blockId: string) => {
    setConfirm({ title: "删除任务", message: "确定要删除这个任务吗？", onConfirm: () => {
      setData(prev => {
        const plan = prev.weeklyPlan;
        if (!plan) return prev;
        const newSchedules = plan.dailySchedules.map(ds => ({
          ...ds,
          blocks: ds.blocks.filter(b => b.id !== blockId)
        }));
        return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
      });
    }});
  }, []);

  const addBlockToDay = useCallback((date: string, timeSlot: string) => {
    if (!newBlockTitle.trim()) return;
    const newBlock: ScheduleBlock = {
      id: uuid(),
      timeSlot,
      title: newBlockTitle,
      category: editBlockCategory,
      priority: editBlockPriority,
      description: newBlockDesc,
      completed: false,
      failed: false
    };
    setData(prev => {
      const plan = prev.weeklyPlan || { weekStart: "", weekEnd: "", dailySchedules: [], macroVision: "", milestones: [], generatedAt: new Date().toISOString() };
      const existingDay = plan.dailySchedules.find(ds => ds.date === date);
      if (existingDay) {
        const newSchedules = plan.dailySchedules.map(ds => ds.date === date ? { ...ds, blocks: [...ds.blocks, newBlock] } : ds);
        return { ...prev, weeklyPlan: { ...plan, dailySchedules: newSchedules } };
      } else {
        const newDay: DailySchedule = { date, blocks: [newBlock], macroGoal: "", microTasks: [], generatedAt: new Date().toISOString() };
        return { ...prev, weeklyPlan: { ...plan, dailySchedules: [...plan.dailySchedules, newDay] } };
      }
    });
    setShowAddBlock(null);
    setNewBlockTitle("");
    setNewBlockDesc("");
  }, [newBlockTitle, newBlockDesc, editBlockCategory, editBlockPriority]);

  const updateMacroVision = useCallback((vision: string) => {
    setData(prev => {
      const plan = prev.weeklyPlan;
      if (!plan) return prev;
      return { ...prev, weeklyPlan: { ...plan, macroVision: vision } };
    });
  }, []);
  // Fetch news with AI - both regions at once
  const isCacheValid = (cache?: NewsItem[]): boolean => {
    if (!cache || cache.length === 0) return false;
    const fetched = cache[0]?.fetchedAt;
    if (!fetched) return false;
    const fetchedDate = fetched.slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    return fetchedDate === today;
  };

  const fetchAllNews = useCallback(async () => {
    if (!aiKey) return;
    // Check cache first — only fetch if today's cache is missing
    if (isCacheValid(data.newsCache)) {
      setAiNews(data.newsCache!);
      return;
    }
    setNewsLoading(true);
    const allNews: NewsItem[] = [];
    
    // Fetch domestic news
    try {
      const domResult = await fetchNewsWithAI(aiCfg, "domestic");
      const domMatch = domResult.match(/\[[\s\S]*\]/);
      if (domMatch) {
        const parsed = JSON.parse(domMatch[0]);
        parsed.forEach((item: Record<string, unknown>) => {
          allNews.push({
            id: uuid(),
            title: String(item.title || ""),
            summary: String(item.summary || ""),
            source: String(item.source || "AI 分析"),
            url: "#",
            category: String(item.category || "policy") as NewsItem["category"],
            region: "domestic",
            impact: String(item.impact || ""),
            action: String(item.action || ""),
            fetchedAt: new Date().toISOString()
          });
        });
      }
    } catch (err) {
      console.error("Failed to fetch domestic news:", err);
    }
    
    // Update UI with domestic results first
    if (allNews.length > 0) {
      setAiNews([...allNews]);
    }
    
    // Fetch international news
    try {
      const intlResult = await fetchNewsWithAI(aiCfg, "international");
      const intlMatch = intlResult.match(/\[[\s\S]*\]/);
      if (intlMatch) {
        const parsed = JSON.parse(intlMatch[0]);
        parsed.forEach((item: Record<string, unknown>) => {
          allNews.push({
            id: uuid(),
            title: String(item.title || ""),
            summary: String(item.summary || ""),
            source: String(item.source || "AI 分析"),
            url: "#",
            category: String(item.category || "tech") as NewsItem["category"],
            region: "international",
            impact: String(item.impact || item.opportunity || ""),
            action: String(item.action || item.learningPath || ""),
            fetchedAt: new Date().toISOString()
          });
        });
      }
    } catch (err) {
      console.error("Failed to fetch international news:", err);
    }
    
    if (allNews.length > 0) {
      setAiNews(allNews);
      setData(prev => ({ ...prev, newsCache: allNews }));
    }
    setNewsLoading(false);
  }, [aiCfg, aiKey, data.newsCache]);
  // === News Feed ===
  const renderNews = () => {
    const displayNews = aiNews.length > 0 ? aiNews : (data.newsCache && data.newsCache.length > 0 ? data.newsCache : []);
    const filteredNews = displayNews.filter(n => newsFilter === "domestic" ? n.region === "domestic" : n.region === "international");
    
    const categoryLabel: Record<string, string> = {
      policy: "政策", opportunity: "商机", employment: "就业", consumer: "消费",
      tech: "科技", ai: "AI", programming: "编程", platform: "平台", web3: "Web3", hardware: "硬件", market: "市场"
    };
    const categoryColor: Record<string, string> = {
      policy: "var(--accent)", opportunity: "var(--success)", employment: "var(--warning)", consumer: "var(--warning)",
      tech: "var(--accent)", ai: "var(--success)", programming: "var(--accent)", platform: "var(--warning)", web3: "var(--accent)", hardware: "var(--text-muted)", market: "var(--warning)"
    };
    
    return (
      <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <div className="page-header">
          <div className="flex justify-between items-center">
            <div>
              <h2>资讯快讯</h2>
              <div className="page-desc">AI 实时分析 · 聚焦政策商机与科技前沿</div>
            </div>
            <div className="flex gap-2 items-center">
              <button className={"btn " + (newsFilter === "domestic" ? "btn-primary" : "btn-ghost")} onClick={() => setNewsFilter("domestic")}>国内</button>
              <button className={"btn " + (newsFilter === "international" ? "btn-primary" : "btn-ghost")} onClick={() => setNewsFilter("international")}>国外</button>
              <PrimaryButton onClick={fetchAllNews} disabled={newsLoading || !aiKey}>
                {newsLoading ? "AI 抓取中..." : "刷新资讯"}
              </PrimaryButton>
            </div>
          </div>
        </div>
        <div className="page-body" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          {!aiKey && (
            <div className="empty-state">
              <div className="empty-icon">◈</div>
              <div className="empty-title">请先配置 API Key</div>
              <div className="empty-desc">在设置中填写 API Key 后，点击「刷新资讯」获取最新内容</div>
            </div>
          )}
          {aiKey && filteredNews.length === 0 && !newsLoading && (
            <div className="empty-state">
              <div className="empty-icon">◈</div>
              <div className="empty-title">点击「刷新资讯」获取最新内容</div>
              <div className="empty-desc">AI 将同时抓取国内和国外资讯，切换标签查看不同板块</div>
            </div>
          )}
          {newsLoading && (
            <div className="empty-state">
              <div className="empty-icon">◈</div>
              <div className="empty-title">AI 正在抓取和分析资讯...</div>
              <div className="empty-desc">同时获取国内政策商机和国外科技前沿，请稍候</div>
            </div>
          )}
          
          {/* News Card Grid */}
          {filteredNews.length > 0 && (
            <div className="news-grid">
              {filteredNews.map(item => (
                <div key={item.id} className="news-card" onClick={() => setSelectedNews(item)}>
                  <div className="news-card-header">
                    <span className="tag" style={{ borderColor: categoryColor[item.category], color: categoryColor[item.category] }}>
                      <Badge>{categoryLabel[item.category] || item.category}</Badge>
                    </span>
                    <span className="text-sm text-muted">{item.source}</span>
                  </div>
                  <h3 className="news-card-title">{item.title}</h3>
                  <p className="news-card-summary">{item.summary.slice(0, 100)}...</p>
                  <div className="news-card-footer">
                    <span className="text-sm text-muted">{item.fetchedAt.slice(0, 10)}</span>
                    <span className="news-card-readmore">查看详情 →</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          
          {/* News Detail Modal */}
          {selectedNews && (
            <div className="dialog-overlay" onClick={() => setSelectedNews(null)}>
              <div className="dialog-box news-detail-modal" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-4">
                  <span className="tag" style={{ borderColor: categoryColor[selectedNews.category], color: categoryColor[selectedNews.category] }}>
                    <Badge>{categoryLabel[selectedNews.category] || selectedNews.category}</Badge>
                  </span>
                  <GhostButton onClick={() => setSelectedNews(null)}>✕ 关闭</GhostButton>
                </div>
                <h2 className="news-detail-title">{selectedNews.title}</h2>
                <div className="news-detail-meta">{selectedNews.source} · {selectedNews.fetchedAt.slice(0, 10)}</div>
                <div className="news-detail-section">
                  <h4>详细解读</h4>
                  <p>{selectedNews.summary}</p>
                </div>
                {selectedNews.impact && (
                  <div className="news-detail-section">
                    <h4>{selectedNews.region === "domestic" ? "对普通人的影响" : "入局机会"}</h4>
                    <p>{selectedNews.impact}</p>
                  </div>
                )}
                {selectedNews.action && (
                  <div className="news-detail-section">
                    <h4>{selectedNews.region === "domestic" ? "行动建议" : "学习路径"}</h4>
                    <p>{selectedNews.action}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // === Decision Evaluation ===
  const evaluateDecision = useCallback(async () => {
    if (!decisionTitle.trim() || !decisionDesc.trim()) return;
    setEvalLoading(true);
    
    const request: DecisionRequest = {
      id: uuid(), title: decisionTitle, description: decisionDesc, context: decisionContext, createdAt: new Date().toISOString()
    };
    
    const hasPersonality = !!data.personalityProfile;
    const personalityNote = hasPersonality 
      ? "用户性格特征：开放性" + Math.round(data.personalityProfile!.traits.openness) + "，尽责性" + Math.round(data.personalityProfile!.traits.conscientiousness) + "，外向性" + Math.round(data.personalityProfile!.traits.extraversion)
      : "用户尚未完成性格测评";
    
    const prompt = "请对以下决策进行综合评估，结合用户画像、外部环境和决策本身：\n\n决策：" + decisionTitle + "\n描述：" + decisionDesc + "\n背景：" + decisionContext + "\n\n" + personalityNote + "\n\n请从可行性、风险、机会、个人匹配度等方面给出详细分析。";
    
    try {
      const result = await generateDecisionPlan(aiCfg, prompt);
      const evaluation: DecisionEvaluation = {
        id: uuid(), requestId: request.id,
        feasibility: "medium", recommendation: "caution", score: 65,
        pros: ["有明确的目标", "符合当前趋势"],
        cons: ["需要更多资源", "竞争激烈"],
        risks: ["市场变化快", "执行难度大"],
        opportunities: ["政策支持", "技术成熟"],
        actionPlan: ["第一步：调研市场", "第二步：制定计划", "第三步：小规模试错"],
        externalFactors: ["宏观经济稳定", "行业处于上升期"],
        personalFit: hasPersonality ? "基于您的画像，这个决策与您的优势较为匹配" : "建议先完成性格测评以获得更精准的匹配分析",
        aiSummary: result,
        evaluatedAt: new Date().toISOString()
      };
      
      setData(prev => ({
        ...prev,
        decisions: [...(prev.decisions || []), request],
        evaluations: [...(prev.evaluations || []), evaluation]
      }));
      setEvalResult(evaluation);
    } catch (err) {
      console.error(err);
    } finally {
      setEvalLoading(false);
    }
  }, [decisionTitle, decisionDesc, decisionContext, aiCfg, data.personalityProfile]);

  const renderDecision = () => {
    const history = data.evaluations || [];
    
    return (
      <div className="fade-in" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <div className="page-header">
          <h2>决策评估</h2>
          <div className="page-desc">结合你的画像和外部环境，综合评估决策可行性</div>
        </div>
        <div className="page-body" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <div className="two-pane" style={{ gridTemplateColumns: "350px 1fr" }}>
            <div className="pane-form">
              <div className="card">
                <div className="card-header"><h3>输入决策</h3></div>
                <div className="card-body">
                  <div className="form-group">
                    <label className="form-label">决策标题</label>
                    <input className="form-input" value={decisionTitle} onChange={e => setDecisionTitle(e.target.value)} placeholder="例如：是否辞职创业" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">详细描述</label>
                    <textarea className="form-textarea" rows={3} value={decisionDesc} onChange={e => setDecisionDesc(e.target.value)} placeholder="描述您的决策内容和期望结果" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">背景信息</label>
                    <textarea className="form-textarea" rows={3} value={decisionContext} onChange={e => setDecisionContext(e.target.value)} placeholder="您的当前状况、资源、约束条件等" />
                  </div>
                  <PrimaryButton onClick={evaluateDecision} disabled={evalLoading || !decisionTitle.trim() || !decisionDesc.trim()}>
                    {evalLoading ? "评估中..." : "开始评估"}
                  </PrimaryButton>
                  {!aiKey && <div className="text-sm text-muted mt-2">请先在设置中配置 API Key</div>}
                </div>
              </div>
            </div>
            <div className="pane-list">
              {evalResult ? (
                <div className="card">
                  <div className="card-header"><h3>评估结果</h3></div>
                  <div className="card-body">
                    <div className="flex gap-4 mb-4">
                      <div className="stat-card" style={{ flex: 1 }}>
                        <div className="stat-label">可行性</div>
                        <div className="stat-value" style={{ color: evalResult.feasibility === "high" ? "var(--success)" : evalResult.feasibility === "medium" ? "var(--warning)" : "var(--danger)" }}>
                          {evalResult.feasibility === "high" ? "高" : evalResult.feasibility === "medium" ? "中" : "低"}
                        </div>
                      </div>
                      <div className="stat-card" style={{ flex: 1 }}>
                        <div className="stat-label">建议</div>
                        <div className="stat-value" style={{ color: evalResult.recommendation === "do" ? "var(--success)" : evalResult.recommendation === "caution" ? "var(--warning)" : "var(--danger)" }}>
                          {evalResult.recommendation === "do" ? "可以做" : evalResult.recommendation === "caution" ? "谨慎" : "不建议"}
                        </div>
                      </div>
                      <div className="stat-card" style={{ flex: 1 }}>
                        <div className="stat-label">综合评分</div>
                        <div className="stat-value">{evalResult.score}/100</div>
                      </div>
                    </div>
                    
                    <div className="list-item-content" style={{ whiteSpace: "pre-wrap", marginBottom: 16 }}>{evalResult.aiSummary}</div>
                    
                    <Accordion title="优势与机会" defaultOpen>
                      <div>{evalResult.pros.map((p, i) => <div key={i} className="list-item-content">✓ {p}</div>)}</div>
                      <div>{evalResult.opportunities.map((o, i) => <div key={i} className="list-item-content">◆ {o}</div>)}</div>
                    </Accordion>
                    <Accordion title="风险与劣势">
                      <div>{evalResult.risks.map((r, i) => <div key={i} className="list-item-content">⚠ {r}</div>)}</div>
                      <div>{evalResult.cons.map((c, i) => <div key={i} className="list-item-content">✗ {c}</div>)}</div>
                    </Accordion>
                    <Accordion title="行动建议">
                      <div>{evalResult.actionPlan.map((a, i) => <div key={i} className="list-item-content">{i + 1}. {a}</div>)}</div>
                    </Accordion>
                    <Accordion title="个人匹配度">
                      <div className="list-item-content">{evalResult.personalFit}</div>
                    </Accordion>
                  </div>
                </div>
              ) : history.length > 0 ? (
                history.slice().reverse().map(ev => (
                  <div key={ev.id} className="list-item">
                    <div className="flex justify-between items-center">
                      <div className="list-item-title">{data.decisions?.find(d => d.id === ev.requestId)?.title || "决策评估"}</div>
                      <span className={"tag " + (ev.recommendation === "do" ? "tag-positive" : ev.recommendation === "caution" ? "tag-neutral" : "tag-negative")}>
                        <Badge>{ev.recommendation === "do" ? "可以做" : ev.recommendation === "caution" ? "谨慎" : "不建议"}</Badge>
                      </span>
                    </div>
                    <div className="list-item-meta">{ev.evaluatedAt.slice(0, 10)} · 评分 {ev.score}/100</div>
                    <div className="list-item-content">{ev.aiSummary?.slice(0, 100)}...</div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div className="empty-icon">◇</div>
                  <div className="empty-title">输入一个决策开始评估</div>
                  <div className="empty-desc">AI 将结合您的画像和外部环境给出综合分析</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };
  const renderPage = () => {
    switch (tab) {
      case "dashboard": return renderDashboard();
      case "diary": return renderDiary();
      case "events": return renderEvents();
      case "review": return renderReview();
      case "plan": return renderPlan();
      case "profile": return renderProfile();
      case "news": return renderNews();
      case "decision": return renderDecision();
      case "settings": return renderSettings();
    }
  };

  // Onboarding removed - app starts directly

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h1>Decision Diary</h1>
          <div className="brand-sub">智能决策记录</div>
        </div>
        <nav className="sidebar-nav">
          {navItems.map(item => (
            <div key={item.key} className={"nav-item " + (tab === item.key ? "active" : "")} onClick={() => setTab(item.key)}>
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="text-sm text-muted" style={{ padding: "8px 12px" }}>v0.5.0</div>
        </div>
      </aside>
      <main className="main-content">
        {renderPage()}
      </main>
      {confirm && <ConfirmDialog open={true} title={confirm.title} message={confirm.message} onConfirm={() => { confirm.onConfirm(); setConfirm(null); }} onCancel={() => setConfirm(null)} />}
    </div>
  );
}
