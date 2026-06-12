export type AIProvider = "openai" | "deepseek" | "custom";

export interface AIConfig {
  provider: AIProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
}

const PROVIDER_DEFAULTS: Record<AIProvider, { baseUrl: string; model: string }> = {
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  custom: { baseUrl: "", model: "" },
};

export function defaultAIConfig(provider: AIProvider): AIConfig {
  const d = PROVIDER_DEFAULTS[provider];
  return { provider, baseUrl: d.baseUrl, model: d.model, apiKey: "" };
}

const TIMEOUT_MS = 120_000;

function chatUrl(cfg: AIConfig): string {
  return cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions";
}

export async function checkLocalModel(cfg: AIConfig): Promise<boolean> {
  if (!cfg.apiKey || !cfg.baseUrl) return false;
  try {
    const res = await fetch(chatUrl(cfg), {
      method: "GET",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok || res.status === 405 || res.status === 401;
  } catch {
    return false;
  }
}

async function callAI(cfg: AIConfig, prompt: string, maxTokens: number = 4096): Promise<string> {
  if (!cfg.apiKey) throw new Error("请先在设置中填写 API Key");
  const body = JSON.stringify({
    model: cfg.model,
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
    max_tokens: maxTokens,
  });
  const res = await fetch(chatUrl(cfg), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`AI 请求失败 (${res.status}): ${txt.slice(0, 300)}`);
  }
  const json: unknown = await res.json();
  const obj = json as Record<string, unknown>;
  const choices = obj.choices as Array<{ message?: { content?: string } }> | undefined;
  return choices?.[0]?.message?.content ?? "";
}

export async function generateDecisionPlan(cfg: AIConfig, prompt: string): Promise<string> {
  return callAI(cfg, prompt);
}

// === News fetching with AI ===
export async function fetchNewsWithAI(cfg: AIConfig, region: "domestic" | "international"): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const prompt = region === "domestic" 
    ? `你是一个专业的中国政策和商业分析师。请生成今天的国内资讯快讯（日期：${today}），要求：

1. 提供 15 条最新的、对普通人有直接影响的资讯
2. 聚焦以下领域：
   - 国家最新政策（税收、住房、教育、医疗、社保、创业扶持）
   - 普通人可以把握的商业机会（创业、副业、投资）
   - 就业市场变化和薪资趋势
   - 消费政策和补贴信息

3. 每条资讯必须包含：
   - 标题（简洁有力）
   - 详细解读（200-300字，说明政策/机会的具体内容）
   - 对普通人的影响（100字，直接说明对个人的影响）
   - 行动建议（100字，普通人可以采取的具体行动）
   - 来源（模拟真实媒体来源）

请用 JSON 数组格式返回，每条包含：title, summary, impact, action, source, category
category 取值：policy（政策）、opportunity（商机）、employment（就业）、consumer（消费）

确保内容贴近2024-2025年的真实政策环境和经济形势。`
    : `你是一个国际科技和商业趋势分析师。请生成今天的国际科技资讯（日期：${today}），要求：

1. 提供 15 条最新的科技动态，聚焦普通人可以入局的领域
2. 聚焦以下领域：
   - AI/大模型最新进展和应用机会
   - 编程语言和技术栈趋势
   - 新兴平台和商业模式
   - 远程工作和数字游民机会
   - Web3/加密货币/DeFi 动态
   - 硬件和消费电子趋势

3. 每条资讯必须包含：
   - 标题（简洁有力）
   - 详细解读（200-300字，说明技术/趋势的具体内容）
   - 入局机会（150字，普通人如何参与或利用这个趋势）
   - 学习路径（100字，如果想入局应该学什么）
   - 来源（模拟真实科技媒体来源）

请用 JSON 数组格式返回，每条包含：title, summary, opportunity, learningPath, source, category
category 取值：ai（AI）、programming（编程）、platform（平台）、web3（Web3）、hardware（硬件）

确保内容贴近2024-2025年的真实科技发展状况。必须返回完整的JSON数组。`;

  return callAI(cfg, prompt, 16384);
}

// === Decision evaluation with AI ===
export async function evaluateDecisionWithAI(
  cfg: AIConfig,
  title: string,
  description: string,
  context: string,
  personalityNote: string
): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `你是一个资深的决策顾问和商业分析师。请对以下决策进行全面评估（日期：${today}）。

【决策信息】
标题：${title}
描述：${description}
背景：${context}

【用户画像】
${personalityNote}

请从以下维度进行全面分析，每个维度都要有具体、可操作的内容：

1. **可行性分析**（300字）
   - 技术/能力可行性
   - 资源可行性（资金、人脉、时间）
   - 市场可行性

2. **外部环境分析**（300字）
   - 当前政策环境是否支持
   - 市场趋势是否有利
   - 竞争格局分析

3. **个人匹配度**（200字）
   - 与用户性格特征的匹配程度
   - 与用户现有技能的匹配程度
   - 需要补齐的能力差距

4. **风险评估**（200字）
   - 主要风险点
   - 风险发生概率
   - 风险应对策略

5. **机会分析**（200字）
   - 潜在机会
   - 机会窗口期
   - 如何抓住机会

6. **综合建议**（200字）
   - 明确的行动建议（做/不做/有条件地做）
   - 如果做，第一步应该做什么
   - 时间规划建议

7. **评分**
   - 可行性评分（1-100）
   - 推荐指数（1-100）
   - 风险等级（低/中/高）

请用 JSON 格式返回，包含：feasibility, recommendation, score, riskLevel, pros, cons, risks, opportunities, actionPlan, externalFactors, personalFit, aiSummary`;

  return callAI(cfg, prompt, 16384);
}

// === Personality analysis with AI ===
export async function analyzePersonalityWithAI(
  cfg: AIConfig,
  answers: Array<{ question: string; answer: string }>
): Promise<string> {
  const answerText = answers.map((a, i) => `${i + 1}. ${a.question}\n   回答：${a.answer}`).join("\n\n");
  
  const prompt = `你是一个专业的心理学家和人才评估专家。请根据以下测评回答，生成一份详细的人格画像分析。

【测评回答】
${answerText}

请从以下维度进行分析：

1. **五维人格评估**（每个维度 0-100 分）
   - 开放性（Openness）：对新事物的接受程度
   - 尽责性（Conscientiousness）：自律和责任感
   - 外向性（Extraversion）：社交能量来源
   - 宜人性（Agreeableness）：合作和同理心
   - 神经质（Neuroticism）：情绪稳定性

2. **MBTI 倾向推测**（给出最可能的类型和解释）

3. **核心优势**（3-5 个）

4. **待提升领域**（2-3 个）

5. **决策风格分析**（200字）

6. **职业发展建议**（200字）

7. **个人成长建议**（200字）

请用 JSON 格式返回，包含：traits（五维分数）, mbti, strengths, weaknesses, decisionStyle, careerAdvice, growthAdvice, summary`;

  return callAI(cfg, prompt, 4096);
}

// === Generate weekly schedule with AI ===
export async function generateScheduleWithAI(
  cfg: AIConfig,
  personalityNote: string,
  goals: string,
  currentEvents: string
): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const dayOfWeek = new Date().toLocaleDateString("zh-CN", { weekday: "long" });
  
  const prompt = `你是一个专业的时间管理和人生规划教练。请为用户生成一份详细的周计划（今天是${today} ${dayOfWeek}）。

【用户画像】
${personalityNote}

【用户目标】
${goals}

【近期事件】
${currentEvents}

请生成以下内容：

1. **宏观愿景**（本周的核心目标，100字）

2. **里程碑**（本周要达成的 3 个关键成果）

3. **每日详细日程**（周一到周日）
   每天分为 9 个时段：
   - 06:00-07:00 晨间
   - 07:00-08:00 早餐
   - 08:00-10:00 深度工作
   - 10:00-12:00 协作
   - 12:00-14:00 午休
   - 14:00-16:00 项目推进
   - 16:00-18:00 学习
   - 18:00-20:00 运动/社交
   - 20:00-22:00 复盘

   每个时段包含：
   - title（任务名称）
   - description（具体做什么，50字）
   - category（work/growth/life/rest）
   - priority（high/medium/low）

4. **执行建议**（200字，如何坚持执行这个计划）

请用 JSON 格式返回，包含：macroVision, milestones, dailySchedules（7天数组，每天包含 blocks 数组）, advice`;

  return callAI(cfg, prompt, 16384);
}