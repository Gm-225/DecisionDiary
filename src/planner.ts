import { v4 as uuid } from "uuid";
import type {
  AppData,
  DecisionPlan,
  EventNode,
  FutureSignal,
  JournalEntry,
  PlanBlock,
  ProfileSnapshot,
  ReviewItem,
  UserProfile,
  WeeklyStats,
} from "./types";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoWeekStart(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  return d.toISOString().slice(0, 10);
}

function isoWeekEnd(dateStr: string): string {
  const start = new Date(isoWeekStart(dateStr) + "T00:00:00");
  start.setDate(start.getDate() + 6);
  return start.toISOString().slice(0, 10);
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return map;
}

function topKeys(map: Map<string, number>, limit: number): string[] {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, limit);
}

function inferStyle(entries: JournalEntry[], events: EventNode[]): string {
  const text = [...entries.map((e) => e.text), ...events.map((e) => `${e.title} ${e.note ?? ""} ${e.impact ?? ""}`)].join("\n");
  if (/会议|协调|团队|合作|沟通|管理/.test(text)) {
    return "偏协作型执行者，擅长在组织与推进中推动结果落地。";
  }
  if (/学习|研究|阅读|分析|实验|设计|代码|开发|论文/.test(text)) {
    return "偏研究型行动者，善于通过输入驱动高质量输出。";
  }
  if (/销售|增长|运营|客户|成交|市场|业绩/.test(text)) {
    return "偏增长型经营者，关注市场机会与结果回报。";
  }
  if (/创作|写作|内容|视频|文案|品牌/.test(text)) {
    return "偏创意型输出者，善于将想法转化为可传播的内容资产。";
  }
  return "综合型行动者，在探索与稳定执行之间保持平衡。";
}

function inferStrengths(entries: JournalEntry[], events: EventNode[]): string[] {
  const map = countBy([...entries.flatMap((e) => e.tags), ...events.map((e) => e.title)], (x) => x);
  const ranked = topKeys(map, 5);
  const defaults = ["持续记录习惯", "目标意识", "复盘能力", "行动导向"];
  return Array.from(new Set([...ranked, ...defaults])).slice(0, 5);
}

function inferRisks(entries: JournalEntry[], events: EventNode[], reviews: ReviewItem[]): string[] {
  const risks: string[] = [];
  if (events.filter((e) => e.impact === "negative").length >= 2) {
    risks.push("近期负面事件密度较高，需建立缓冲机制");
  }
  const uniqueDates = new Set(events.map((e) => e.date));
  if (events.length > 2 && uniqueDates.size === 1) {
    risks.push("关键事件集中在同一时间段，节奏管理有待优化");
  }
  if (reviews.filter((r) => r.type === "risk").length >= 2) {
    risks.push("复盘中已识别出重复风险，需要建立更稳定对策");
  }
  const recentEntries = entries.slice(-7);
  if (recentEntries.length >= 3 && new Set(recentEntries.map((e) => e.date)).size <= 2) {
    risks.push("近期记录频率下降，需保持记录节奏");
  }
  risks.push("需要持续把长期目标拆分为可执行小步");
  return risks.slice(0, 4);
}

function inferFocus(entries: JournalEntry[], reviews: ReviewItem[]): string[] {
  const tagLike = [...entries.flatMap((e) => e.tags), ...reviews.filter((r) => r.type === "next").map((r) => r.content)];
  const unique = Array.from(new Set(tagLike));
  return unique.length > 0 ? unique.slice(0, 4) : ["目标拆解", "能力建设", "机会探索", "健康管理"];
}

function buildProfile(entries: JournalEntry[], events: EventNode[], reviews: ReviewItem[]): UserProfile {
  return {
    strengths: inferStrengths(entries, events),
    risks: inferRisks(entries, events, reviews),
    style: inferStyle(entries, events),
    focusAreas: inferFocus(entries, reviews),
    summary:
      entries.length === 0
        ? "当前用户画像数据较少，建议先补充 7-14 天高质量日记和关键事件。"
        : entries.length < 7
          ? `已记录 ${entries.length} 天日记，画像初步成型。建议继续记录至 7 天以上以获得更精准的分析。`
          : `基于 ${entries.length} 天日记、${events.length} 个关键事件和 ${reviews.length} 条复盘，已提炼出完整的行动画像。`,
  };
}

function buildDailyPlan(entries: JournalEntry[], reviews: ReviewItem[]): PlanBlock[] {
  const baseDate = today();
  const tags = entries.flatMap((e) => e.tags).slice(-6);
  const nextItems = reviews.filter((r) => r.type === "next").map((r) => r.content);
  const anchors = Array.from(new Set([...nextItems.slice(0, 2), ...tags])).slice(0, 5);
  const finalAnchors = anchors.length > 0 ? anchors.slice(0, 4) : ["深度工作", "能力建设", "复盘", "休息"];
  return finalAnchors.map((anchor, index) => ({
    id: uuid(),
    title: `${index + 1}. ${anchor}`,
    date: baseDate,
    category: index === finalAnchors.length - 1 ? ("routine" as const) : ("task" as const),
    priority: index === 0 ? ("high" as const) : index === 1 ? ("medium" as const) : ("low" as const),
    description: `围绕「${anchor}」安排高质量时段，避免低价值耗散。`,
    rationale: index === 0 ? "优先保证当天最重要的增量事项完成。" : "辅助形成稳定节奏与能力建设闭环。",
  }));
}

function buildCareerPlan(entries: JournalEntry[], events: EventNode[]): PlanBlock[] {
  const anchorDate = today();
  const highImpact = events.filter((e) => e.impact === "positive").slice(-2);
  const recentThemes = entries.flatMap((e) => e.tags).slice(-5);
  const blocks: PlanBlock[] = [
    {
      id: uuid(),
      title: "目标岗位定义",
      date: anchorDate,
      category: "milestone",
      priority: "high",
      description: "明确 3-6 个月最有价值的职业方向，避免资源分散。",
      rationale: "用户需要先形成清晰主轴，再叠加行动。",
    },
    {
      id: uuid(),
      title: "能力栈补齐",
      date: anchorDate,
      category: "task",
      priority: "high",
      description: "拆解目标岗位关键能力，补齐 2-3 个核心差距。",
      rationale: "以结果岗位倒推能力缺口，比泛学习更有效。",
    },
    {
      id: uuid(),
      title: "作品与证明物",
      date: anchorDate,
      category: "task",
      priority: "medium",
      description: "输出可展示的案例、项目或成果，用事实证明能力。",
      rationale: "职业路径推进更依赖证明物，而不是单纯描述。",
    },
    {
      id: uuid(),
      title: "曝光与机会网络",
      date: anchorDate,
      category: "task",
      priority: "medium",
      description: "每周主动链接 3-5 个相关机会来源。",
      rationale: "职业选择质量来自信息差与机会池。",
    },
    {
      id: uuid(),
      title: "复盘与修正",
      date: anchorDate,
      category: "routine",
      priority: "low",
      description: "每周检查一次方向偏差，并做小步修正。",
      rationale: "小周期修正可以避免长期偏离。",
    },
  ];

  if (highImpact.length > 0) {
    blocks[2].description += ` 近期可优先复用事件「${highImpact[highImpact.length - 1].title}」做案例提炼。`;
  }
  if (recentThemes.length > 0) {
    blocks[1].description += ` 当前高频主题：${Array.from(new Set(recentThemes)).join("、")}。`;
  }

  return blocks;
}

function summarizeRecentText(entries: JournalEntry[], events: EventNode[], reviews: ReviewItem[]): string {
  const parts = [
    ...entries.slice(-7).map((e) => e.text),
    ...events.slice(-7).map((e) => `${e.title} ${e.note ?? ""}`),
    ...reviews.slice(-5).map((r) => r.content),
  ];
  return parts.join("\n");
}

function buildFutureSignals(entries: JournalEntry[], events: EventNode[], reviews: ReviewItem[]): FutureSignal[] {
  const recentText = summarizeRecentText(entries, events, reviews);
  const negativeCount = events.filter((e) => e.impact === "negative").length;
  const positiveCount = events.filter((e) => e.impact === "positive").length;
  const dataRichness = entries.length >= 14 && events.length >= 5 ? "high" : entries.length >= 7 ? "medium" : "low";

  const signals: FutureSignal[] = [
    {
      id: uuid(),
      source: "行为模式推断",
      summary:
        dataRichness === "high"
          ? "你已积累足够数据，当前高频行为正在固化为稳定优势领域。"
          : dataRichness === "medium"
            ? "如果当前高频行为持续 30 天，可能形成稳定优势领域。"
            : "数据量不足，建议持续记录 14 天以上以获得更精准的行为预测。",
      likelihood: dataRichness === "high" ? "high" : dataRichness === "medium" ? "medium" : "low",
      window: "未来 30-90 天",
      impact: "正向职业积累",
      action: "把高频主题固定为每周主攻方向。",
    },
    {
      id: uuid(),
      source: "事件风险外推",
      summary:
        negativeCount >= 3
          ? "近期负面事件密度高，若不建立缓冲机制，未来 2-4 周可能出现连续消耗。"
          : negativeCount >= 1
            ? "存在负面事件，若未复盘可能在未来 2-4 周继续消耗注意力。"
            : "当前未检测到明显风险信号，保持良好节奏。",
      likelihood: negativeCount >= 3 ? "high" : negativeCount >= 1 ? "medium" : "low",
      window: "未来 14-28 天",
      impact: "执行力影响",
      action: "为高损耗事件补上复盘和应对模板。",
    },
    {
      id: uuid(),
      source: "机会窗口预测",
      summary:
        positiveCount >= 3
          ? "正向事件连续出现，未来 30-60 天很可能叠加出推荐、合作或晋升窗口。"
          : positiveCount >= 1
            ? "已有正向事件积累，当输出稳定后，未来 60 天内可能出现机会窗口。"
            : "建议先制造正向事件（完成作品、建立连接），为未来机会窗口创造条件。",
      likelihood: positiveCount >= 3 ? "high" : positiveCount >= 1 ? "medium" : "low",
      window: "未来 30-60 天",
      impact: "职业突破",
      action: "提前准备作品集、项目摘要和个人叙事。",
    },
  ];

  if (/焦虑|疲惫|拖延|倦怠|失眠|压力|低落/.test(recentText)) {
    signals.push({
      id: uuid(),
      source: "状态信号推断",
      summary: "近期记录中出现明显消耗信号，若不调整节奏，未来 1-3 周可能影响执行质量。",
      likelihood: "high",
      window: "未来 7-21 天",
      impact: "专注力下降",
      action: "把高强度事项压缩到上午，并设置每日最低完成标准。",
    });
  }

  if (reviews.filter((r) => r.type === "lesson").length >= 3) {
    signals.push({
      id: uuid(),
      source: "复盘知识外推",
      summary: "你已积累足够多的经验教训，未来 30 天适合把这些教训固化成清单或模板。",
      likelihood: "high",
      window: "未来 14-30 天",
      impact: "执行效率提升",
      action: "把前 3 条经验教训转成可直接复用的工作模板。",
    });
  }

  if (events.length > 0) {
    const lastEvent = events[events.length - 1];
    signals.push({
      id: uuid(),
      source: "近端事件外推",
      summary: `最近记录的事件「${lastEvent.title}」可能衍生出新的跟进事项。`,
      likelihood: "medium",
      window: "未来 7-21 天",
      impact: "任务连续性",
      action: "为该事件拆解 3 个后续动作并设定检查点。",
    });
  }

  return signals;
}

function buildRecommendations(entries: JournalEntry[], events: EventNode[], reviews: ReviewItem[], mode: "career" | "daily"): string[] {
  const recs: string[] = [];
  if (entries.length < 3) {
    recs.push("先把日记补齐到 3 天以上，系统就能给出初步画像。");
  } else if (entries.length < 7) {
    recs.push("继续记录到 7 天，画像与规划会明显更准。");
  } else if (entries.length < 14) {
    recs.push("坚持记录到 14 天，可以获得更稳定的趋势预测。");
  }
  if (events.length < 3) {
    recs.push("补充更多关键事件节点，系统才能做更合理的因果外推。");
  }
  if (reviews.length === 0) {
    recs.push("每周补一次复盘，系统可以把经验教训直接转成下一周计划。");
  }
  recs.push(mode === "career" ? "建议先做职业方向收敛，再做执行计划。" : "建议把当天计划压到 3-5 个关键事项。");
  recs.push("每周至少做一次回顾，把事实转化为长期优势。");
  return recs.slice(0, 5);
}

export function computeWeeklyStats(entries: JournalEntry[], events: EventNode[], reviews: ReviewItem[]): WeeklyStats[] {
  const weeks = new Map<string, { entries: JournalEntry[]; events: EventNode[]; reviews: ReviewItem[] }>();

  for (const entry of entries) {
    const week = isoWeekStart(entry.date);
    if (!weeks.has(week)) weeks.set(week, { entries: [], events: [], reviews: [] });
    weeks.get(week)!.entries.push(entry);
  }
  for (const event of events) {
    const week = isoWeekStart(event.date);
    if (!weeks.has(week)) weeks.set(week, { entries: [], events: [], reviews: [] });
    weeks.get(week)!.events.push(event);
  }
  for (const review of reviews) {
    const week = isoWeekStart(review.date);
    if (!weeks.has(week)) weeks.set(week, { entries: [], events: [], reviews: [] });
    weeks.get(week)!.reviews.push(review);
  }

  return [...weeks.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 8)
    .map(([weekStart, data]) => {
      const allTags = data.entries.flatMap((e) => e.tags);
      const tagMap = countBy(allTags, (t) => t);
      const negCount = data.events.filter((e) => e.impact === "negative").length;
      const posCount = data.events.filter((e) => e.impact === "positive").length;
      return {
        weekStart,
        weekEnd: isoWeekEnd(weekStart),
        entryCount: data.entries.length,
        eventCount: data.events.length,
        reviewCount: data.reviews.length,
        topTags: topKeys(tagMap, 3),
        sentiment: posCount > negCount ? ("positive" as const) : negCount > posCount ? ("negative" as const) : ("neutral" as const),
      };
    });
}

export function buildWeeklyReviewSeed(entries: JournalEntry[], events: EventNode[]): ReviewItem[] {
  const baseDate = today();
  const wins = entries.slice(-3).map((entry) => ({
    id: uuid(),
    date: baseDate,
    type: "win" as const,
    content: `近期记录显示你在持续推进：${entry.text.slice(0, 50)}`,
    createdAt: new Date().toISOString(),
  }));

  const lessons = events.filter((e) => e.impact === "negative").slice(-2).map((event) => ({
    id: uuid(),
    date: baseDate,
    type: "lesson" as const,
    content: `从事件「${event.title}」中得到提醒：需要提前准备应变方案。`,
    createdAt: new Date().toISOString(),
  }));

  return [...wins, ...lessons].slice(0, 4);
}

export function buildLocalPlan(data: AppData, mode: "career" | "daily"): DecisionPlan {
  const profile = buildProfile(data.entries, data.events, data.reviews);
  const plan = mode === "daily" ? buildDailyPlan(data.entries, data.reviews) : buildCareerPlan(data.entries, data.events);
  return {
    mode,
    generatedAt: new Date().toISOString(),
    profile,
    horizon: mode === "daily" ? "未来 1 天" : "未来 90 天",
    plan,
    futureSignals: buildFutureSignals(data.entries, data.events, data.reviews),
    recommendations: buildRecommendations(data.entries, data.events, data.reviews, mode),
  };
}


