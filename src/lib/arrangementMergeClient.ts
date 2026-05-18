import type { ArrangementItem } from "@/types/arrangement";
import type { AiSettings } from "@/settings/aiSettings";

export type ArrangementMergeRelation =
  | "same_action"
  | "evolution"
  | "related_topic"
  | "none";

export type ArrangementMergeDecision = {
  relation: ArrangementMergeRelation;
  mergeTargetId: string | null;
  relationTargetIds: string[];
  confidence: number;
  reason: string;
};

export type ArrangementMergeCandidate = {
  id: string;
  title: string;
  time: string | null;
  status: string;
  type: string;
  people: string[];
  note: string;
  sourceSummaries: string[];
  aiBrief: string | null;
};

const defaultMergeDecision: ArrangementMergeDecision = {
  relation: "none",
  mergeTargetId: null,
  relationTargetIds: [],
  confidence: 0,
  reason: "",
};

export async function suggestArrangementMerge({
  source,
  candidates,
  settings,
}: {
  source: ArrangementItem;
  candidates: ArrangementItem[];
  settings: AiSettings;
}): Promise<ArrangementMergeDecision> {
  if (candidates.length === 0) return defaultMergeDecision;

  const response = await fetch(
    `${settings.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: buildMergePrompt(),
          },
          {
            role: "user",
            content: JSON.stringify(
              {
                source: summarizeArrangement(source),
                candidates: candidates.map(summarizeArrangement),
              },
              null,
              2
            ),
          },
        ],
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`AI merge request failed with status ${response.status}`);
  }

  const data = await response.json();
  const content = (data as { choices?: Array<{ message?: { content?: string } }> })
    ?.choices?.[0]?.message?.content;
  if (!content) return defaultMergeDecision;

  return normalizeMergeDecision(JSON.parse(content), candidates);
}

export function summarizeArrangement(item: ArrangementItem): ArrangementMergeCandidate {
  return {
    id: item.id,
    title: item.title,
    time: item.time ? item.time.toISOString() : null,
    status: item.status,
    type: item.type,
    people: item.relatedPeople.map((person) => person.label),
    note: item.note,
    sourceSummaries: item.sourceRefs.slice(-4).map((ref) => ref.text),
    aiBrief: item.aiBrief,
  };
}

function buildMergePrompt() {
  return `你是即我App的安排归并判断助手。你只判断 source 这件安排和 candidates 里的已有安排是什么关系。

关系定义：
- same_action：同一次行动，应该归并成一张安排卡。例如“明天去医院”和“明天去看病的时候把药买了”。
- evolution：同一件持续演化的事，后者是前者的进展、补充、改期、准备或状态变化，也应该归并。例如“周五交报告”和“资料已经整理完毕”。
- related_topic：主题相关但不是同一次行动，应该保留两张卡并互相关联。例如“明天去医院”和“下周复查”。
- none：无明显关系。

判断原则：
- 不要只看标题字面相似，要结合时间、人物、地点、来源摘要和阿森简报。
- 如果是同一次行动或同一件事的进展，优先返回 same_action 或 evolution。
- 如果只是同一主题下的另一次行动，返回 related_topic。
- 如果不确定，不要强行归并，返回 related_topic 或 none。
- 只返回 JSON，不要输出解释之外的文本。

返回格式：
{
  "relation": "same_action|evolution|related_topic|none",
  "mergeTargetId": "应归并到的 candidate id 或 null",
  "relationTargetIds": ["可关联的 candidate id"],
  "confidence": 0到1的小数,
  "reason": "一句简短原因"
}`;
}

function normalizeMergeDecision(
  value: unknown,
  candidates: ArrangementItem[]
): ArrangementMergeDecision {
  if (!value || typeof value !== "object") return defaultMergeDecision;
  const data = value as Record<string, unknown>;
  const candidateIds = new Set(candidates.map((item) => item.id));
  const relation = isMergeRelation(data.relation) ? data.relation : "none";
  const rawTarget = typeof data.mergeTargetId === "string" ? data.mergeTargetId : null;
  const mergeTargetId = rawTarget && candidateIds.has(rawTarget) ? rawTarget : null;
  const confidence =
    typeof data.confidence === "number" && Number.isFinite(data.confidence)
      ? Math.min(Math.max(data.confidence, 0), 1)
      : 0;
  const relationTargetIds = Array.isArray(data.relationTargetIds)
    ? data.relationTargetIds.filter(
        (id): id is string => typeof id === "string" && candidateIds.has(id)
      )
    : [];

  return {
    relation,
    mergeTargetId,
    relationTargetIds,
    confidence,
    reason: typeof data.reason === "string" ? data.reason : "",
  };
}

function isMergeRelation(value: unknown): value is ArrangementMergeRelation {
  return (
    value === "same_action" ||
    value === "evolution" ||
    value === "related_topic" ||
    value === "none"
  );
}
