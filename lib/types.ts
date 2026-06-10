export interface AnalysisRequest {
  topic: string;
  content?: string;
  contentUrl?: string;
  country?: string;
}

export interface CompetitorSource {
  url: string;
  title: string;
  snippet: string;
  content?: string;
}

export interface CompetitorSummary {
  url: string;
  title: string;
  wordCount: number;
  snippet: string;
}

export interface AnalysisScores {
  informationGain: number;        // 0-100: How much unique info vs competitors
  keywordPlacement: number;       // 0-100: Strategic keyword usage
  humanization: number;           // 0-100: Natural writing style
  contentDepth: number;           // 0-100: Topic comprehensiveness
  readability: number;            // 0-100: Easy to read and understand
  seoOptimization: number;        // 0-100: Headers, structure, meta
}

export interface UniqueElement {
  type: 'topic' | 'insight' | 'angle';
  content: string;
  confidence: number;
}

export interface RecommendedChange {
  priority: 'high' | 'medium' | 'low';
  category: 'content' | 'keyword' | 'structure' | 'style' | 'seo';
  title: string;
  description: string;
  action: string;
}

export interface AnalysisInsights {
  uniqueElements: UniqueElement[];
  missingTopics: string[];
  recommendations: string[];
  recommendedChanges: RecommendedChange[];
  competitorAvgWordCount: number;
  yourWordCount: number;
  overallSummary: string;
}

export interface TokenUsageReport {
  sections: Record<string, { inputTokens: number; outputTokens: number }>;
  totalInputTokens: number;
  totalOutputTokens: number;
  model: string;
}

export interface AnalysisResult {
  scores: AnalysisScores;
  insights: AnalysisInsights;
  competitors: CompetitorSummary[];
  competitorCount: number;
  processingTime: number;
  sourceUrl?: string;
  tokenUsage?: TokenUsageReport;
  informationGainDetail?: import('./agents/information-gain').InformationGainResult;
}

export interface RewriteChange {
  type: 'rewrite' | 'addition' | 'removal' | 'restructure';
  originalText?: string;
  newText?: string;
  paragraphIndex?: number;
  reason: string;
}

export interface RewriteResult {
  rewrittenContent: string;
  changes: RewriteChange[];
  summary: string;
  originalWordCount: number;
  rewrittenWordCount: number;
  processingTime: number;
  tokenUsage?: TokenUsageReport;
}
