import type { DecisionPlan } from "./types";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildPlanHtml(plan: DecisionPlan): string {
  const profile = plan.profile;
  const rows = plan.plan
    .map(
      (block) => `
        <tr>
          <td>${escapeHtml(block.title)}</td>
          <td>${escapeHtml(block.category)}</td>
          <td>${escapeHtml(block.priority)}</td>
          <td>${escapeHtml(block.description)}</td>
          <td>${escapeHtml(block.rationale ?? "")}</td>
        </tr>`
    )
    .join("\n");

  const signals = plan.futureSignals
    .map(
      (signal) => `
        <div class="card">
          <h3>${escapeHtml(signal.summary)}</h3>
          <p><b>来源：</b>${escapeHtml(signal.source)} &nbsp; <b>可能性：</b>${escapeHtml(signal.likelihood)}</p>
          <p><b>窗口期：</b>${escapeHtml(signal.window ?? "")} &nbsp; <b>影响：</b>${escapeHtml(signal.impact ?? "")}</p>
          <p><b>建议动作：</b>${escapeHtml(signal.action ?? "")}</p>
        </div>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>Decision Plan</title>
  <style>
    body { font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #111827; margin: 24px; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    h2 { font-size: 18px; margin-top: 24px; margin-bottom: 8px; }
    .muted { color: #6b7280; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { border: 1px solid #e5e7eb; padding: 10px; vertical-align: top; }
    th { background: #f8fafc; text-align: left; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(240px, 1fr)); gap: 12px; }
    .card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; background: #fcfdff; }
  </style>
</head>
<body>
  <h1>Decision Diary 计划书</h1>
  <div class="muted">生成时间：${escapeHtml(plan.generatedAt)} &nbsp; 模式：${escapeHtml(plan.mode)} &nbsp; 时间范围：${escapeHtml(plan.horizon)}</div>

  <h2>用户画像</h2>
  <p>${escapeHtml(profile.summary)}</p>
  <p><b>行动风格：</b>${escapeHtml(profile.style)}</p>
  <p><b>优势：</b>${escapeHtml(profile.strengths.join("、"))}</p>
  <p><b>风险：</b>${escapeHtml(profile.risks.join("、"))}</p>
  <p><b>当前聚焦：</b>${escapeHtml(profile.focusAreas.join("、"))}</p>

  <h2>规划主轴</h2>
  <table>
    <thead>
      <tr>
        <th>标题</th>
        <th>类型</th>
        <th>优先级</th>
        <th>说明</th>
        <th>理由</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>

  <h2>未来预测与信号</h2>
  <div class="grid">
    ${signals}
  </div>

  <h2>执行建议</h2>
  <ul>
    ${plan.recommendations.map((rec) => `<li>${escapeHtml(rec)}</li>`).join("\n")}
  </ul>
</body>
</html>`;
}

export function buildPlanPlainText(plan: DecisionPlan): string {
  const lines: string[] = [];
  lines.push("Decision Diary 计划书");
  lines.push(`生成时间：${plan.generatedAt}`);
  lines.push(`模式：${plan.mode}`);
  lines.push(`时间范围：${plan.horizon}`);
  lines.push("");
  lines.push("【用户画像】");
  lines.push(plan.profile.summary);
  lines.push(`行动风格：${plan.profile.style}`);
  lines.push(`优势：${plan.profile.strengths.join("、")}`);
  lines.push(`风险：${plan.profile.risks.join("、")}`);
  lines.push(`当前聚焦：${plan.profile.focusAreas.join("、")}`);
  lines.push("");
  lines.push("【规划主轴】");
  for (const block of plan.plan) {
    lines.push(`- ${block.title} [${block.category}] [${block.priority}]：${block.description}`);
  }
  lines.push("");
  lines.push("【未来预测与信号】");
  for (const signal of plan.futureSignals) {
    lines.push(`- ${signal.summary}（来源：${signal.source}，可能性：${signal.likelihood}，窗口：${signal.window ?? "未标注"}，动作：${signal.action ?? "未标注"}）`);
  }
  lines.push("");
  lines.push("【执行建议】");
  for (const rec of plan.recommendations) {
    lines.push(`- ${rec}`);
  }
  return lines.join("\n");
}
