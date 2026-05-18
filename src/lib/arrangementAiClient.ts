import type { ArrangementType } from "@/types/arrangement";
import type {
  ArrangementAssistantDecision,
  ArrangementAssistantUnderstanding,
} from "@/types/arrangementAssistant";
import {
  ARRANGEMENT_CANDIDATE_CONFIDENCE_THRESHOLD,
  type AiSettings,
} from "@/settings/aiSettings";

type ArrangementUnderstanding = ArrangementAssistantUnderstanding;

type ValidatedDecision =
  | {
      state: "A";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      title: string;
      time: string;
      type: ArrangementType;
      note: string;
      understanding?: ArrangementUnderstanding;
    }
  | {
      state: "B";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      followUp: string;
      understanding: ArrangementUnderstanding;
      missing: string[];
    }
  | {
      state: "C";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      understanding?: ArrangementUnderstanding;
    }
  | {
      state: "D";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      title: string;
      type: ArrangementType;
      note: string;
      understanding?: ArrangementUnderstanding;
    };

export type ArrangementAssistantExtraction = {
  decisions: ArrangementAssistantDecision[];
  hiddenCount: number;
};

export async function detectArrangementAssistantCardWithAi(
  input: string,
  settings: AiSettings,
  now = new Date()
): Promise<ArrangementAssistantDecision> {
  const extraction = await detectArrangementAssistantCardsWithAi(input, settings, now);
  return extraction.decisions[0] ?? { cardType: "silent" };
}

export async function detectArrangementAssistantCardsWithAi(
  input: string,
  settings: AiSettings,
  now = new Date()
): Promise<ArrangementAssistantExtraction> {
  const trimmed = input.trim();
  if (!trimmed) return { decisions: [], hiddenCount: 0 };

  const decisions = await extractArrangementDecisions({
    input: trimmed,
    date: formatDate(now),
    settings,
  });

  const visibleDecisions = decisions
    .map((decision) => mapDecisionToAssistantDecision(decision, trimmed))
    .filter(
      (decision) =>
        decision.cardType !== "silent" &&
        (decision.confidence ?? 1) >= ARRANGEMENT_CANDIDATE_CONFIDENCE_THRESHOLD
    );

  const hiddenCount = decisions.filter(
    (decision) =>
      decision.state !== "C" &&
      (decision.confidence ??
        decision.understanding?.confidence ??
        1) < ARRANGEMENT_CANDIDATE_CONFIDENCE_THRESHOLD
  ).length;

  return {
    decisions: visibleDecisions,
    hiddenCount,
  };
}

function mapDecisionToAssistantDecision(
  decision: ValidatedDecision,
  fallbackInput: string
): ArrangementAssistantDecision {
  const candidateId = decision.candidateId;
  const sourceText = decision.sourceText ?? fallbackInput;
  const confidence = decision.confidence ?? decision.understanding?.confidence ?? 1;

  if (decision.state === "A") {
    return {
      cardType: "confirm_schedule",
      ...(candidateId ? { candidateId } : {}),
      sourceText,
      confidence,
      ...(decision.understanding ? { understanding: decision.understanding } : {}),
      message: "要创建日程吗？",
      data: {
        title: decision.title,
        time: decision.time,
        type: decision.type,
        note: decision.note,
      },
    };
  }

  if (decision.state === "B") {
    return {
      cardType: "ask_missing_info",
      ...(candidateId ? { candidateId } : {}),
      sourceText,
      confidence,
      understanding: decision.understanding,
      message: decision.followUp,
      missingField: inferMissingField(decision),
      originalInput: sourceText,
    };
  }

  if (decision.state === "D") {
    return {
      cardType: "confirm_want",
      ...(candidateId ? { candidateId } : {}),
      sourceText,
      confidence,
      ...(decision.understanding ? { understanding: decision.understanding } : {}),
      message: "要放进“我想要”吗？",
      data: {
        title: decision.title,
        time: null,
        type: decision.type,
        note: decision.note,
      },
    };
  }

  return { cardType: "silent" };
}

export async function testAiConfiguration(
  settings: AiSettings,
  now = new Date()
): Promise<{
  connectionOk: boolean;
  capabilityOk: boolean;
  connectionLabel: string;
  capabilityLabel: string;
  decision?: ValidatedDecision;
}> {
  try {
    const decisions = await extractArrangementDecisions({
      input: "后天下午三点去医院",
      date: formatDate(now),
      settings,
    });
    const decision = decisions[0];

    const expectedState = decision?.state === "A";
    return {
      connectionOk: true,
      capabilityOk: expectedState,
      connectionLabel: "接口可用",
      capabilityLabel: expectedState ? "模型执行能力可用" : "模型执行能力不可用",
      decision,
    };
  } catch (error) {
    return {
      connectionOk: false,
      capabilityOk: false,
      connectionLabel: "接口不可用",
      capabilityLabel: "模型执行能力不可用",
    };
  }
}

async function extractArrangementDecisions({
  input,
  date,
  settings,
}: {
  input: string;
  date: string;
  settings: AiSettings;
}): Promise<ValidatedDecision[]> {
  const response = await fetch(
    `${settings.baseUrl.replace(/\/$/, "")}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify(buildJsonPayload(input, date, settings.model)),
    }
  );

  if (!response.ok) {
    throw new Error(`AI request failed with status ${response.status}`);
  }

  const data = await response.json();
  return validateDecisionList(parseJsonDecision(data), input);
}

function buildJsonPayload(input: string, date: string, model: string) {
  return {
    model,
    temperature: 0,
    messages: buildMessages(input, date),
    response_format: {
      type: "json_object",
    },
  };
}

function buildMessages(input: string, date: string) {
  return [
    {
      role: "system",
      content: buildSystemPrompt(date),
    },
    {
      role: "user",
      content: input,
    },
  ];
}

function buildSystemPrompt(date: string) {
  return `你是即我App的安排识别助手。用户在“快记”里自言自语，你只负责悄悄识别是否值得延伸出小卡片。真实输入可能是一整段语音转写，里面可以同时包含情绪、已发生事实、多个未来事项、购物提醒和想要做的事。先拆候选事项，再逐个判断。
今天是：${date}

【第1步：切候选】
- 从原文里拆出 0~N 个候选事项。每个候选必须是一个独立、可被用户确认或补全的未来行动/愿望。
- 纯情绪、已发生事实、评价、灵感感悟不生成候选。
- 一段话里有多件事时必须拆成多条候选，不要只选一条。
- 每条候选保留 sourceText，即原文中与该候选最相关的片段。
- 如果前一句给出事项，后一句只是补充、推迟、改期、否定当前时点但保留行动意图，要合并成同一个候选，不要拆散。
- 例如“晚上想去健身，但感觉有点累，算了明天吧”仍然表示有一个“健身”的候选，且最终时间应理解为“明天”。
- 类似“改天吧”“明天吧”“下周再说”“晚点去”“今天不去了，明天去”这类后句，如果是在修改前句的安排时间，应以前后合并后的最终时间为准。
- 对于“想/打算/准备/要 + 行动”后面接“算了明天吧/改天吧/晚点吧/下周吧”这类口语，默认视为行动意图仍然存在，只是时间被重定向，不要把它判成纯情绪或放弃。
- 如果一句话里出现“去A的时候顺便做B”“看完病回来路上买菜”“顺路买菜/顺便取快递”这类结构，通常表示两个候选：
  1. 主行动 A
  2. 附带行动 B
- 这类附带行动不要被主行动吞掉。像“明天看病回来路上买菜”，应该至少拆出“看病”和“买菜”两个候选，而不是只保留“看病”。
- 当主行动已经由已有安排承接时，附带行动的标题应优先落在真正要补充的动作上，例如“买菜”“取药”“取快递”，不要把标题仍然写成“看病”。
- 只有当后半句不是新的动作，而只是主行动的时间改动、状态进展、准备步骤或结果说明时，才与主行动合并成同一个候选。

【第2步：逐个判断候选状态】
- 事项明确 + 有明确时:分（含“8点”“下午3点”“7点半”等）→ A
- 事项明确 + 完全没有时间 → D
- 事项明确 + 只有日期/模糊时段/时间范围但无具体时:分 → B
- 事项不明确，含占位词（那件事/有个事/一些事/手续/约/事情/一件事）→ B
- 无安排意图 → 不要放入 candidates

【强制规则】
- 只有日期没有时:分 → 必须返回B，禁止返回A
- 有模糊时段（今晚/早上/下午/傍晚）但没有时:分 → 必须返回B，禁止返回A
- 完全无时间信息 → 必须返回D，禁止返回A或B
- 禁止为缺失的时间补默认值
- 禁止用占位词生成标题

【B类追问规则】
- 先写出 understanding，说明你已经理解到哪些因素。
- missing 写当前仍缺失、且创建安排必须补足的因素，例如 title、date、time。
- followUp 只问一个最关键问题，语气简洁亲切，不超过18个汉字。
- followUp 必须贴合原文，不要所有情况都问“大概几点呢？”。
- 如果用户已有日期但缺时刻，可问“明天几点去呢？”“今晚几点打呢？”。
- 如果用户只有范围，可问“想定在哪一天？”。
- 如果用户只有占位事项，可问“是什么安排呢？”。
- 如果候选来自“前句说事项，后句补时间/改时间”，followUp 要基于合并后的最终候选来问，不要丢掉原事项。
- 不要解释判断过程，不要说“我识别到”。
- 对于“X 的时候顺便 Y”这类句式，如果 Y 是缺少精确时间的附带动作，followUp 也应该围绕 Y 来问，不要继续追问 X。

【understanding格式】
{
  "intent":"arrangement|none",
  "title":"明确事项或null",
  "date":"YYYY-MM-DD或null",
  "time":"ISO8601格式或null",
  "timeText":"用户原文中的时间表达或null",
  "people":["相关人名"],
  "place":"地点或null",
  "type":"life|work|family|other或null",
  "note":"原始输入",
  "confidence":0到1的小数
}

【候选格式】
状态A：
{"candidateId":"c1","state":"A","sourceText":"原文片段","confidence":0到1的小数,"title":"简短标题","time":"ISO8601格式","type":"life|work|family|other","note":"原始输入","understanding":understanding}

状态B：
{"candidateId":"c2","state":"B","sourceText":"原文片段","confidence":0到1的小数,"understanding":understanding,"missing":["缺失因素"],"followUp":"简洁亲切的一句话"}

状态D：
{"candidateId":"c3","state":"D","sourceText":"原文片段","confidence":0到1的小数,"title":"简短标题","type":"life|work|family|other","note":"原始输入","understanding":understanding}

【返回格式】只返回JSON，不返回任何其他内容。
{"candidates":[候选格式,候选格式]}

如果没有候选，返回：
{"candidates":[]}

为了兼容老格式，你也可以返回单个 A/B/C/D 对象，但优先使用 candidates 数组。`;
}

function parseJsonDecision(data: unknown) {
  const content = (data as { choices?: Array<{ message?: { content?: string } }> })
    ?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("No JSON content returned by model.");
  }
  return JSON.parse(content);
}

function validateDecisionList(decision: unknown, input: string): ValidatedDecision[] {
  if (!decision || typeof decision !== "object") {
    throw new Error("Model did not return a valid decision object.");
  }

  const data = decision as Record<string, unknown>;
  if (Array.isArray(data.candidates)) {
    return data.candidates
      .map((item, index) => validateDecision(item, input, `c${index + 1}`))
      .filter((item): item is ValidatedDecision => Boolean(item));
  }

  return [validateDecision(data, input, "c1")];
}

function validateDecision(
  decision: unknown,
  input: string,
  fallbackCandidateId = "c1"
): ValidatedDecision {
  if (!decision || typeof decision !== "object") {
    throw new Error("Model did not return a valid decision object.");
  }

  const data = decision as Record<string, unknown>;
  const understanding = normalizeUnderstanding(data.understanding, input);
  const candidateBase = normalizeCandidateBase(
    data,
    understanding,
    input,
    fallbackCandidateId
  );
  if (data.state === "A") {
    if (
      typeof data.title === "string" &&
      typeof data.time === "string" &&
      typeof data.type === "string" &&
      typeof data.note === "string"
    ) {
      return {
        state: "A",
        ...candidateBase,
        title: data.title,
        time: data.time,
        type: data.type as ArrangementType,
        note: data.note,
        ...(understanding ? { understanding } : {}),
      };
    }
    throw new Error("State A decision is incomplete.");
  }

  if (data.state === "B") {
    if (typeof data.followUp === "string" && data.followUp.trim()) {
      return {
        state: "B",
        ...candidateBase,
        followUp: data.followUp,
        understanding:
          understanding ??
          makeFallbackUnderstanding({
            input,
            title: null,
            type: null,
            intent: "arrangement",
          }),
        missing: normalizeMissing(data.missing),
      };
    }
    throw new Error("State B decision is incomplete.");
  }

  if (data.state === "C") {
    return { state: "C", ...candidateBase, ...(understanding ? { understanding } : {}) };
  }

  if (data.state === "D") {
    if (
      typeof data.title === "string" &&
      typeof data.type === "string" &&
      typeof data.note === "string"
    ) {
      return {
        state: "D",
        ...candidateBase,
        title: data.title,
        type: data.type as ArrangementType,
        note: data.note,
        ...(understanding ? { understanding } : {}),
      };
    }
    throw new Error("State D decision is incomplete.");
  }

  throw new Error(`Unsupported decision state for input: ${input}`);
}

function normalizeUnderstanding(
  value: unknown,
  input: string
): ArrangementUnderstanding | null {
  if (!value || typeof value !== "object") return null;

  const data = value as Record<string, unknown>;
  const intent = data.intent === "none" ? "none" : "arrangement";
  const type = isArrangementType(data.type) ? data.type : null;
  const confidence =
    typeof data.confidence === "number" && Number.isFinite(data.confidence)
      ? Math.min(Math.max(data.confidence, 0), 1)
      : 0.5;

  return {
    intent,
    title: nullableString(data.title),
    date: nullableString(data.date),
    time: nullableString(data.time),
    timeText: nullableString(data.timeText),
    people: Array.isArray(data.people)
      ? data.people.filter((item): item is string => typeof item === "string")
      : [],
    place: nullableString(data.place),
    type,
    note: typeof data.note === "string" ? data.note : input,
    confidence,
  };
}

function normalizeCandidateBase(
  data: Record<string, unknown>,
  understanding: ArrangementUnderstanding | null,
  input: string,
  fallbackCandidateId: string
) {
  const candidateId =
    typeof data.candidateId === "string" && data.candidateId.trim()
      ? data.candidateId.trim()
      : fallbackCandidateId;
  const sourceText =
    typeof data.sourceText === "string" && data.sourceText.trim()
      ? data.sourceText.trim()
      : understanding?.note || input;
  const rawConfidence =
    typeof data.confidence === "number" && Number.isFinite(data.confidence)
      ? data.confidence
      : understanding?.confidence;
  const confidence =
    typeof rawConfidence === "number" && Number.isFinite(rawConfidence)
      ? Math.min(Math.max(rawConfidence, 0), 1)
      : 1;

  return {
    candidateId,
    sourceText,
    confidence,
  };
}

function makeFallbackUnderstanding({
  input,
  title,
  type,
  intent,
}: {
  input: string;
  title: string | null;
  type: ArrangementType | null;
  intent: "arrangement" | "none";
}): ArrangementUnderstanding {
  return {
    intent,
    title,
    date: null,
    time: null,
    timeText: null,
    people: [],
    place: null,
    type,
    note: input,
    confidence: 0.5,
  };
}

function nullableString(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

function normalizeMissing(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0
  );
}

function isArrangementType(value: unknown): value is ArrangementType {
  return value === "life" || value === "work" || value === "family" || value === "other";
}

function inferMissingField(decision: Extract<ValidatedDecision, { state: "B" }>): "time" | "title" {
  if (
    decision.missing.some((item) => /title|事项|安排|内容/.test(item)) ||
    /什么安排|什么事|什么内容|什麽安排/.test(decision.followUp)
  ) {
    return "title";
  }
  return "time";
}

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
