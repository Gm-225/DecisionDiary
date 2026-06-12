# 📊 Decision Diary — AI 智能决策日记

> 融合日记记录、人格画像、AI 咨询、智能规划于一体的个人决策辅助工具

## ✨ 功能概览

### 🏠 仪表盘
- 数据总览：日记、事件、复盘统计
- 日历视图，直观标记每日记录

### 📝 决策日记
- 快速记录每日想法与决策
- 标签分类，便于回顾检索

### ⚡ 事件管理
- 记录影响决策的重要事件
- **四级优先级标识**：🔴 紧急 / 🟠 重要 / 🟡 普通 / 🟢 低优先
- 正面/负面/中性影响标记

### 🔄 复盘系统
- 记录成功经验与教训
- 记录风险洞察与下一步计划

### 📅 周计划（课程表）
- **7 天 × 8 时段**课程表布局
- 自由编辑每天各时段任务
- 轻重缓急标记 + 完成/失败打勾
- **AI 评估计划**：综合用户画像、目标、事件，给出结构化评估报告

### 👤 个人中心
- **30 道人格测评题**（6 大维度：自我认知、决策风格、情绪管理、社交人际、价值观念、目标动力）
- 基本信息表单（11 项：昵称、年龄、性别、城市、学历、职业、收入、婚姻、技能、目标、挑战）
- **人格画像时间线**：记录每次测评变化，AI 解读成长轨迹

### 📰 资讯快讯
- **国内板块**：聚焦国家政策、商机、就业、消费
- **国外板块**：聚焦 AI、编程、平台、Web3、硬件等科技前沿
- 每日缓存，一天生成一次，不重复请求
- 卡片布局 + 详情弹窗，信息完整解读与行动建议

### 🤖 决策评估
- 输入决策标题、描述、背景
- AI 综合分析：可行性、外部环境、个人匹配度、风险、机会
- 结合用户真实数据与性格画像，非简单 Yes/No

### ⚙️ 设置
- AI 接口配置（支持 OpenAI / DeepSeek / 自定义 API）
- 数据管理（导出/导入备份）

## 🛠️ 技术栈

| 层 | 技术 |
|---|---|
| 框架 | Electron + React 18 |
| 语言 | TypeScript |
| 构建 | Vite |
| 样式 | CSS 变量主题系统（亮色/暗色） |
| 数据 | 本地 JSON 持久化（Electron IPC） |
| AI | OpenAI-compatible API（`/chat/completions`） |

## 🚀 快速开始

### 环境要求
- Node.js ≥ 18
- npm ≥ 9

### 安装与运行

```bash
# 克隆项目
git clone https://github.com/YOUR_USERNAME/DecisionDiary.git
cd DecisionDiary

# 安装依赖
npm install

# 开发模式
npm run dev

# 构建
npm run build

# 打包为 Windows exe
npx electron-packager . DecisionDiary --platform=win32 --arch=x64 --out=release --overwrite
```

### AI 配置
1. 打开应用 → 设置
2. 选择 AI 提供商（OpenAI / DeepSeek / 自定义）
3. 填入 API Key 和 Base URL
4. 即可使用所有 AI 功能

## 📁 项目结构

```
DecisionDiary/
├── electron/          # Electron 主进程
│   ├── main.ts        # 主进程入口
│   └── preload.js     # 预加载脚本
├── src/
│   ├── App.tsx        # 主应用组件
│   ├── aiClient.ts    # AI 接口封装
│   ├── types.ts       # TypeScript 类型定义
│   ├── storage.ts     # 数据持久化
│   ├── styles.css     # 全局样式
│   ├── ui.tsx         # UI 组件库
│   ├── exporters.ts   # 导出功能
│   ├── planner.ts     # 规划算法
│   └── main.tsx       # React 入口
├── scripts/           # 构建脚本
├── index.html         # HTML 入口
├── vite.config.ts     # Vite 配置
└── package.json
```

## 🎯 核心理念

> **不是简单的日记本，而是你的私人决策顾问。**

Decision Diary 帮助你：
- 📌 记录每一个重要决策的来龙去脉
- 🧠 深入了解自己的决策风格和人格特征
- 📊 用数据追踪自己的成长变化
- 🤖 获得 AI 驱动的决策评估和计划优化
- 📰 把握最新政策动向和科技商机

## 📄 License

MIT
