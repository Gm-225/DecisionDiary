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

export interface AppData {
  entries: JournalEntry[];
  events: EventNode[];
  reviews: ReviewItem[];
  profileHistory: ProfileSnapshot[];
  latestPlan?: DecisionPlan;
  onboardingDone?: boolean;
}
