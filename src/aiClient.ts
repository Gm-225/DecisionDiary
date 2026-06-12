import type { AppData, DecisionPlan, PlanningMode } from "./types";
import { buildLocalPlan } from "./planner";

export type AIProvider = "ollama" | "openai" | "deepseek" | "custom";

export interface AIConfig {
  provider: AIProvider;
  host: string;
  model: string;
  apiKey: string;
}

const DEFAULT_CONFIG: AIConfig = { provider: "ollama", host: "http://localhost:11434", model: "qwen3:8b", apiKey: "" };

const SYSTEM_PROMPT = "你是一位偏实操的职业规划与决策教练。要求：\n1) 根据用户日记、关键事件、复盘记录和目标，输出结构化计划；\n2) 先给用户画像，再给行动计划，再给未来预测；\n3) 强调小步快跑、优先级排序、结果导向；\n4) 输出中文，尽量使用条目，避免空泛鼓励；\n5) 给出可执行且有先后顺序的行动；\n6) 根据用户近期状态，识别未来7-90天的潜在风险和机会窗口。";

function toUserPrompt(data: AppData, mode: PlanningMode): string {
  const lastEntries = data.entries.slice(-12);
  const lastEvents = data.events.slice(-12);
  const lastReviews = data.reviews.slice(-8);
  return [
    "【任务】基于以下用户数据生成一份决策计划。",
    `【模式】${mode === "daily" ? "每日日程" : "职业路径"}`,
    `【当前日期】${new Date().toISOString().slice(0, 10)}`,
    "【要求】输出 JSON，字段包含：profile、horizon、plan、futureSignals、recommendations。",
    "【plan 字段】每项包含 title、date、category、priority、description、rationale。",
    "【futureSignals 字段】每项包含 source、summary、likelihood、window、impact、action。",
    "【额外要求】futureSignals 至少 3 条，最好包含风险、机会、状态信号。",
    "",
    "【近期日记】",
    ...lastEntries.map((e) => `- ${e.date}: ${e.text} [${e.tags.join(",")}]`),
    "",
    "【关键事件】",
    ...lastEvents.map((e) => `- ${e.date}: ${e.title} / ${e.note ?? ""} / 影响:${e.impact ?? "unknown"}`),
    "",
    "【复盘记录】",
    ...lastReviews.map((r) => `- ${r.date} [${r.type}]: ${r.content}`),
  ].join("\n");
}

function normalizeJsonLikeText(text: string): string {
  const match = text.match(/\{[\s\S]*\}/);
  return match ? match[0] : text;
}

function extractJsonFromModelText(text: string): DecisionPlan | null {
  try {
    const parsed = JSON.parse(normalizeJsonLikeText(text));
    if (parsed && parsed.profile && Array.isArray(parsed.plan) && Array.isArray(parsed.futureSignals)) {
      return parsed as DecisionPlan;
    }
  } catch { /* ignore */ }
  return null;
}

function getProviderConfig(config: AIConfig): { host: string; model: string; headers: Record<string, string> } {
  const cfg = config;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  switch (cfg.provider) {
    case "openai":
      return { host: cfg.host || "https://api.openai.com", model: cfg.model || "gpt-4o-mini", headers: { ...headers, Authorization: `Bearer ${cfg.apiKey}` } };
    case "deepseek":
      return { host: cfg.host || "https://api.deepseek.com", model: cfg.model || "deepseek-chat", headers: { ...headers, Authorization: `Bearer ${cfg.apiKey}` } };
    case "custom":
      return { host: cfg.host, model: cfg.model, headers: cfg.apiKey ? { ...headers, Authorization: `Bearer ${cfg.apiKey}` } : headers };
    case "ollama":
    default:
      return { host: cfg.host || "http://localhost:11434", model: cfg.model || "qwen3:8b", headers };
  }
}

export async function checkLocalModel(config?: AIConfig): Promise<{ ok: boolean; mode: "remote-model" | "local-fallback"; message: string }> {
  const cfg = config || DEFAULT_CONFIG;
  const pc = getProviderConfig(cfg);
  try {
    if (cfg.provider === "ollama") {
      const r = await fetch(`${pc.host}/api/tags`, { method: "GET", signal: AbortSignal.timeout(3000) });
      if (!r.ok) return { ok: false, mode: "local-fallback", message: "本地模型未就绪，已启用内置规则引擎。" };
      return { ok: true, mode: "remote-model", message: `已连接 Ollama，使用 ${pc.model}。` };
    } else {
      if (!cfg.apiKey) return { ok: false, mode: "local-fallback", message: "未设置 API Key，已启用内置规则引擎。" };
      return { ok: true, mode: "remote-model", message: `已配置 ${cfg.provider}，使用 ${pc.model}。` };
    }
  } catch {
    return { ok: false, mode: "local-fallback", message: "无法连接模型服务，已启用内置规则引擎。" };
  }
}

export async function generateDecisionPlan(
  data: AppData, mode: PlanningMode, config?: AIConfig
): Promise<{ plan: DecisionPlan; modelMode: "remote-model" | "local-fallback" }> {
  const basePlan = buildLocalPlan(data, mode);
  const cfg = config || DEFAULT_CONFIG;
  const pc = getProviderConfig(cfg);
  try {
    const status = await checkLocalModel(cfg);
    if (!status.ok) return { plan: basePlan, modelMode: "local-fallback" };
    const userPrompt = toUserPrompt(data, mode);
    let url: string;
    let body: Record<string, unknown>;
    if (cfg.provider === "ollama") {
      url = `${pc.host}/api/chat`;
      body = { model: pc.model, stream: false, messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userPrompt }] };
    } else {
      url = `${pc.host.replace(/\/$/, "")}/v1/chat/completions`;
      body = { model: pc.model, messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userPrompt }], temperature: 0.7 };
    }
    const response = await fetch(url, { method: "POST", headers: pc.headers, signal: AbortSignal.timeout(120000), body: JSON.stringify(body) });
    if (!response.ok) return { plan: basePlan, modelMode: "local-fallback" };
    const result = await response.json();
    const content: string | undefined = result?.message?.content ?? result?.choices?.[0]?.message?.content;
    if (!content) return { plan: basePlan, modelMode: "local-fallback" };
    const parsed = extractJsonFromModelText(content);
    if (!parsed) return { plan: { ...basePlan, recommendations: [...basePlan.recommendations, "AI 输出为自然语言建议，保留本地规则兜底。"] }, modelMode: "remote-model" };
    return { plan: { ...parsed, mode, generatedAt: new Date().toISOString() }, modelMode: "remote-model" };
  } catch {
    return { plan: basePlan, modelMode: "local-fallback" };
  }
}
