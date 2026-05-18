import { existsSync, readFileSync } from "node:fs";
import process from "node:process";

const envPath = ".env.local";

if (existsSync(envPath)) {
  const envLines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of envLines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

export const DEFAULT_API_BASE =
  process.env.DEEPSEEK_API_BASE || "https://api.deepseek.com";
export const DEFAULT_MODEL =
  process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";
export const API_KEY = process.env.DEEPSEEK_API_KEY || "";

export function ensureApiKey() {
  if (!API_KEY) {
    throw new Error("Missing DEEPSEEK_API_KEY. Set it in .env.local or the environment.");
  }
}

export function buildSystemPrompt(date) {
  return `你是即我App的安排识别助手。严格按以下流程判断用户输入，不得跳步。

今天是：${date}

【判断流程】

第1步：有无行动意图？
- 纯情绪/感受/事实/灵感/评价 → 返回C
- 有行动意图 → 第2步

第2步：事项是否明确？
- 含占位词（那件事/有个事/一些事/手续/约/事情/一件事）→ 返回B，追问「是什么安排呢？」
- 事项明确 → 第3步

第3步：有无时间信息？
- 完全没有时间 → 返回D
- 有明确时:分（含"8点""下午3点""7点半"等）→ 返回A
- 其他所有情况（有日期/模糊时段但无具体时:分）→ 返回B，追问「大概几点呢？」

【强制规则 — 不得违反】
- 只有日期没有时:分 → 必须返回B，禁止返回A
- 有模糊时段（今晚/早上/下午/傍晚）但没有时:分 → 必须返回B，禁止返回A
- 完全无时间信息 → 必须返回D，禁止返回A或B
- 禁止为缺失的时间补默认值
- 禁止用占位词生成标题

【返回格式】只返回JSON，不返回任何其他内容。

状态A — 有事项有精确时间，创建待完成安排：
{"state":"A","title":"简短标题","time":"ISO8601格式","type":"life|work|family|other","note":"原始输入"}

状态B — 有事项但时间不足，需追问：
{"state":"B","followUp":"追问的一句话，简短自然"}

状态C — 无安排意图：
{"state":"C"}

状态D — 有事项无时间，归入「我想要」：
{"state":"D","title":"简短标题","type":"life|work|family|other","note":"原始输入"}

【类型参考】life=生活健康娱乐，work=工作会议，family=家人亲友，other=其他`;
}

export function buildToolSchema({ strict = false } = {}) {
  return {
    type: "function",
    function: {
      name: "return_arrangement_decision",
      description: "Return the arrangement extraction decision for a single user input.",
      ...(strict ? { strict: true } : {}),
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          state: {
            type: "string",
            enum: ["A", "B", "C", "D"],
          },
          title: {
            type: "string",
            description: "Required for A and D. A short concrete title.",
          },
          time: {
            type: "string",
            description: "Required for A. ISO8601 datetime string.",
          },
          type: {
            type: "string",
            enum: ["life", "work", "family", "other"],
          },
          note: {
            type: "string",
            description: "Required for A and D. The original user input.",
          },
          followUp: {
            type: "string",
            description: "Required for B. One short natural follow-up question.",
          },
        },
        required: ["state", "title", "time", "type", "note", "followUp"],
      },
    },
  };
}

export function validateDecision(decision, originalInput, options = {}) {
  const expectedNote = options.expectedNote ?? originalInput;
  if (!decision || typeof decision !== "object") {
    throw new Error("Model did not return a JSON object.");
  }

  const normalized = {
    state: decision.state,
  };

  if (!["A", "B", "C", "D"].includes(decision.state)) {
    throw new Error(`Invalid state: ${decision.state}`);
  }

  if (decision.state === "A") {
    if (!decision.title || !decision.time || !decision.type || !decision.note) {
      throw new Error("State A requires title, time, type, and note.");
    }
    const parsedTime = new Date(decision.time);
    if (Number.isNaN(parsedTime.getTime())) {
      throw new Error(`State A returned invalid ISO8601 time: ${decision.time}`);
    }
    normalized.title = decision.title;
    normalized.time = decision.time;
    normalized.type = decision.type;
    normalized.note = decision.note;
  }

  if (decision.state === "B" && !decision.followUp) {
    throw new Error("State B requires followUp.");
  }
  if (decision.state === "B") {
    normalized.followUp = decision.followUp;
  }

  if (decision.state === "D") {
    if (!decision.title || !decision.type || !decision.note) {
      throw new Error("State D requires title, type, and note.");
    }
    normalized.title = decision.title;
    normalized.type = decision.type;
    normalized.note = decision.note;
  }

  if ((decision.state === "A" || decision.state === "D") && decision.note !== expectedNote) {
    throw new Error("Returned note must equal the original input.");
  }

  return normalized;
}

async function sendRequest({ baseUrl, payload }) {
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify(payload),
  });

  const responseText = await response.text();
  let data = null;
  try {
    data = JSON.parse(responseText);
  } catch {
    data = responseText;
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
  };
}

function parseToolDecision(data) {
  const toolCall = data?.choices?.[0]?.message?.tool_calls?.[0];
  const argumentsText = toolCall?.function?.arguments;
  if (!argumentsText || typeof argumentsText !== "string") {
    throw new Error("No tool call arguments returned by model.");
  }
  return JSON.parse(argumentsText);
}

function parseJsonDecision(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("No JSON content returned by model.");
  }
  return JSON.parse(content);
}

export async function extractArrangementDecision({
  input,
  date,
  model = DEFAULT_MODEL,
  mode = "auto",
  reasoningEffort = "high",
  raw = false,
  expectedNote,
}) {
  ensureApiKey();

  const systemPrompt = buildSystemPrompt(date);
  const sharedMessages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: input },
  ];

  const buildJsonPayload = () => ({
    model,
    temperature: 0,
    messages: sharedMessages,
    response_format: {
      type: "json_object",
    },
  });

  const buildToolPayload = () => ({
    model,
    temperature: 0,
    messages: sharedMessages,
    tools: [buildToolSchema()],
  });

  const buildThinkingToolPayload = () => ({
    model,
    temperature: 0,
    reasoning_effort: reasoningEffort,
    messages: sharedMessages,
    tools: [buildToolSchema({ strict: true })],
    extra_body: {
      thinking: {
        type: "enabled",
      },
    },
  });

  const requestPlans =
    mode === "tool"
      ? [{ mode: "tool", baseUrl: DEFAULT_API_BASE, payload: buildToolPayload() }]
      : mode === "thinking-tool"
        ? [
            {
              mode: "thinking-tool",
              baseUrl: "https://api.deepseek.com/beta",
              payload: buildThinkingToolPayload(),
            },
          ]
        : mode === "json"
          ? [{ mode: "json", baseUrl: DEFAULT_API_BASE, payload: buildJsonPayload() }]
          : [
              { mode: "tool", baseUrl: DEFAULT_API_BASE, payload: buildToolPayload() },
              {
                mode: "thinking-tool",
                baseUrl: "https://api.deepseek.com/beta",
                payload: buildThinkingToolPayload(),
              },
              { mode: "json", baseUrl: DEFAULT_API_BASE, payload: buildJsonPayload() },
            ];

  let finalDecision = null;
  let finalMeta = null;
  let lastFailure = null;

  for (const plan of requestPlans) {
    const result = await sendRequest({
      baseUrl: plan.baseUrl,
      payload: plan.payload,
    });

    if (!result.ok) {
      lastFailure = {
        mode: plan.mode,
        baseUrl: plan.baseUrl,
        status: result.status,
        data: result.data,
      };
      continue;
    }

    try {
      finalDecision =
        plan.mode === "json"
          ? parseJsonDecision(result.data)
          : parseToolDecision(result.data);
      finalMeta = {
        mode: plan.mode,
        baseUrl: plan.baseUrl,
        payload: plan.payload,
        response: result.data,
      };
      break;
    } catch (error) {
      lastFailure = {
        mode: plan.mode,
        baseUrl: plan.baseUrl,
        status: result.status,
        data: result.data,
        parseError: error instanceof Error ? error.message : String(error),
      };
    }
  }

  if (!finalDecision) {
    const error = new Error("All request strategies failed.");
    error.cause = lastFailure;
    throw error;
  }

  const validated = validateDecision(finalDecision, input, { expectedNote });
  if (raw) {
    return {
      mode,
      selectedStrategy: finalMeta?.mode,
      payload: finalMeta?.payload,
      response: finalMeta?.response,
      decision: validated,
    };
  }

  return validated;
}

export function makeArrangementFromDecision(decision) {
  if (decision.state !== "A" && decision.state !== "D") {
    return null;
  }

  const now = new Date().toISOString();
  return {
    id: `ai-${Date.now()}`,
    title: decision.title,
    time: decision.state === "A" ? decision.time : null,
    type: decision.type,
    note: decision.note,
    status: decision.state === "A" ? "active" : "want",
    source: "ai",
    createdAt: now,
    updatedAt: now,
    relatedPeople: [],
  };
}

export function mergeFollowupInput(originalInput, followupInput) {
  return `${originalInput}\n补充信息：${followupInput}`;
}
