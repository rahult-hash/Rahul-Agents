import { LLMClient } from './llm-client';
import {
  AnalysisScores,
  AnalysisInsights,
  CompetitorSource,
  RecommendedChange,
  UniqueElement,
} from './types';
import {
  runInformationGainAgent,
  runKeywordPlacementAgent,
  runHumanizationAgent,
  runContentDepthAgent,
  runReadabilityAgent,
  runSeoOptimizationAgent,
  runUniqueElementsAgent,
  runMissingTopicsAgent,
  runRecommendationsAgent,
  runRecommendedChangesAgent,
  runOverallSummaryAgent,
  InformationGainResult,
} from './agents';

type InsightKind =
  | 'uniqueElements'
  | 'missingTopics'
  | 'recommendations'
  | 'recommendedChanges'
  | 'overallSummary';

export type AnalyzerEvent =
  | { kind: 'score'; key: keyof AnalysisScores; value: number }
  | { kind: 'informationGainDetail'; value: InformationGainResult }
  | { kind: 'uniqueElements'; value: UniqueElement[] }
  | { kind: 'missingTopics'; value: string[] }
  | { kind: 'recommendations'; value: string[] }
  | { kind: 'recommendedChanges'; value: RecommendedChange[] }
  | { kind: 'overallSummary'; value: string };

export class ContentAnalyzer {
  private llm: LLMClient;

  constructor(llm: LLMClient) {
    this.llm = llm;
  }

  async analyzeContent(
    userContent: string,
    topic: string,
    competitors: CompetitorSource[],
    onSection?: (event: AnalyzerEvent) => void
  ): Promise<{
    scores: AnalysisScores;
    insights: Omit<AnalysisInsights, 'yourWordCount' | 'competitorAvgWordCount'>;
    informationGainDetail: InformationGainResult;
  }> {
    const competitorTexts = competitors
      .filter((c) => c.content)
      .map((c, i) => `### Competitor ${i + 1}: ${c.title}\n${c.content!}`)
      .join('\n\n---\n\n');

    const wrapInsight = <T,>(kind: InsightKind, p: Promise<T>): Promise<T> =>
      p.then((v) => {
        onSection?.({ kind, value: v } as AnalyzerEvent);
        return v;
      });

    const informationGainPromise = runInformationGainAgent(this.llm, {
      userContent,
      competitorTexts,
      topic,
    }).then((detail) => {
      onSection?.({ kind: 'score', key: 'informationGain', value: detail.score });
      onSection?.({ kind: 'informationGainDetail', value: detail });
      return detail;
    });

    const scoreOnly = <T extends { score: number }>(
      key: keyof AnalysisScores,
      p: Promise<T>
    ): Promise<number> =>
      p.then((v) => {
        onSection?.({ kind: 'score', key, value: v.score });
        return v.score;
      });

    const [
      informationGainDetail,
      keywordPlacement,
      humanization,
      contentDepth,
      readability,
      seoOptimization,
      uniqueElements,
      missingTopics,
      recommendations,
      recommendedChanges,
      overallSummary,
    ] = await Promise.all([
      informationGainPromise,
      scoreOnly('keywordPlacement', runKeywordPlacementAgent(this.llm, { userContent, topic })),
      scoreOnly('humanization', runHumanizationAgent(this.llm, { userContent })),
      scoreOnly('contentDepth', runContentDepthAgent(this.llm, { userContent, competitorTexts })),
      scoreOnly('readability', runReadabilityAgent(this.llm, { userContent })),
      scoreOnly('seoOptimization', runSeoOptimizationAgent(this.llm, { userContent, topic })),
      wrapInsight('uniqueElements', runUniqueElementsAgent(this.llm, { userContent, competitorTexts, topic })),
      wrapInsight('missingTopics', runMissingTopicsAgent(this.llm, { userContent, competitorTexts, topic })),
      wrapInsight('recommendations', runRecommendationsAgent(this.llm, { userContent, competitorTexts, topic })),
      wrapInsight('recommendedChanges', runRecommendedChangesAgent(this.llm, { userContent, competitorTexts, topic })),
      wrapInsight('overallSummary', runOverallSummaryAgent(this.llm, { userContent, competitorTexts, topic })),
    ]);

    return {
      scores: {
        informationGain: informationGainDetail.score,
        keywordPlacement,
        humanization,
        contentDepth,
        readability,
        seoOptimization,
      },
      insights: {
        uniqueElements,
        missingTopics,
        recommendations,
        recommendedChanges,
        overallSummary,
      },
      informationGainDetail,
    };
  }
}
