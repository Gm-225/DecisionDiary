export type PlanningMode = "career" | "daily";

export interface JournalEntry {
  id: string;
  date: string;
  text: string;
  tags: string[];
  createdAt: string;
}

export interface EventNode {
  id: string;
  date: string;
  title: string;
  note?: string;
  impact?: "positive" | "neutral" | "negative";
  priority?: "urgent" | "important" | "normal" | "low";
  createdAt: string;
}

export interface PlanBlock {
  id: string;
  title: string;
  date: string;
  category: "routine" | "task" | "milestone";
  priority: "low" | "medium" | "high";
  description: string;
  rationale?: string;
}

export interface FutureSignal {
  id: string;
  source: string;
  summary: string;
  likelihood: "low" | "medium" | "high";
  window?: string;
  impact?: string;
  action?: string;
}

export interface UserProfile {
  strengths: string[];
  risks: string[];
  style: string;
  focusAreas: string[];
  summary: string;
}

export interface DecisionPlan {
  mode: PlanningMode;
  generatedAt: string;
  profile: UserProfile;
  horizon: string;
  plan: PlanBlock[];
  futureSignals: FutureSignal[];
  recommendations: string[];
}

export interface ReviewItem {
  id: string;
  date: string;
  type: "win" | "lesson" | "risk" | "next";
  content: string;
  createdAt: string;
}

export interface ProfileSnapshot {
  date: string;
  profile: UserProfile;
}

export interface WeeklyStats {
  weekStart: string;
  weekEnd: string;
  entryCount: number;
  eventCount: number;
  reviewCount: number;
  topTags: string[];
  sentiment: "positive" | "neutral" | "negative";
}

// === Personal Profile ===
export interface PersonalityAnswer {
  questionId: string;
  answer: string;
  score?: number;
  answeredAt: string;
}

export interface UserBasicInfo {
  nickname: string;
  age: string;
  gender: string;
  city: string;
  education: string;
  occupation: string;
  income: string;
  maritalStatus: string;
  skills: string;
  goals: string;
  challenges: string;
  updatedAt: string;
}

export interface PersonalityProfile {
  id: string;
  completedAt: string;
  answers: PersonalityAnswer[];
  traits: {
    openness: number;
    conscientiousness: number;
    extraversion: number;
    agreeableness: number;
    neuroticism: number;
  };
  mbtiEstimate: string;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  aiInsight?: string;
}

export interface ProfileTimeline {
  profiles: PersonalityProfile[];
  latestGoal?: string;
  latestSkills?: string[];
}

// === News Feed ===
export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  category: "policy" | "opportunity" | "tech" | "market" | "employment" | "consumer" | "ai" | "programming" | "platform" | "web3" | "hardware";
  region: "domestic" | "international";
  impact?: string;
  action?: string;
  fetchedAt: string;
}

// === Decision Evaluation ===
export interface DecisionRequest {
  id: string;
  title: string;
  description: string;
  context: string;
  createdAt: string;
}

export interface DecisionEvaluation {
  id: string;
  requestId: string;
  feasibility: "high" | "medium" | "low";
  recommendation: "do" | "caution" | "avoid";
  score: number;
  pros: string[];
  cons: string[];
  risks: string[];
  opportunities: string[];
  actionPlan: string[];
  externalFactors: string[];
  personalFit: string;
  aiSummary: string;
  evaluatedAt: string;
}

// === Daily Schedule ===
export interface ScheduleBlock {
  id: string;
  timeSlot: string;
  title: string;
  category: "work" | "life" | "growth" | "rest";
  priority: "high" | "medium" | "low";
  description: string;
  completed?: boolean;
  failed?: boolean;
}

export interface DailySchedule {
  date: string;
  blocks: ScheduleBlock[];
  macroGoal: string;
  microTasks: string[];
  generatedAt: string;
}

export interface WeeklyPlan {
  weekStart: string;
  weekEnd: string;
  dailySchedules: DailySchedule[];
  macroVision: string;
  milestones: string[];
  generatedAt: string;
}

// === Extended AppData ===
export interface AppData {
  entries: JournalEntry[];
  events: EventNode[];
  reviews: ReviewItem[];
  profileHistory: ProfileSnapshot[];
  latestPlan?: DecisionPlan;
  userBasicInfo?: UserBasicInfo;
  personalityProfile?: PersonalityProfile;
  personalityTimeline?: PersonalityProfile[];
  newsCache?: NewsItem[];
  decisions?: DecisionRequest[];
  evaluations?: DecisionEvaluation[];
  weeklyPlan?: WeeklyPlan;
  onboardingDone?: boolean;
}