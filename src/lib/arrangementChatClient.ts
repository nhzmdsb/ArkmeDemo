import type { ArrangementItem, DerivedArrangementStatus } from "@/types/arrangement";
import type { AiSettings } from "@/settings/aiSettings";

type ArrangementChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ArrangementRelatedContext = {
  dateLabel: string;
  title: string;
  statusLabel: string;
  aiBrief: string | null;
  sourceDigest: string[];
};

function getStatusLabel(status: DerivedArrangementStatus) {
  if (status === "active") return "待完成";
  if (status === "want") return "我想要";
  if (status === "done") return "做完了";
  return "再说吧";
}

function getTypeLabel(type: ArrangementItem["type"]) {
  if (type === "life") return "生活";
  if (type === "work") return "工作";
  if (type === "family") return "家人";
  return "其他";
}

function getSourceLabel(arrangement: ArrangementItem) {
  if (arrangement.sourceRefs.length > 0) {
    return arrangement.sourceRefs
      .map((ref) =>
        ref.sourceLabel ??
        (ref.sourceKind === "merged_arrangement" ? "来自合并安排" : "发给自己")
      )
      .join(" / ");
  }
  return arrangement.source === "ai" ? "AI识别" : "手动创建";
}

function formatTime(value: Date | null) {
  if (!value) return "暂无时间";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  const hour = String(value.getHours()).padStart(2, "0");
  const minute = String(value.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

function buildStatusHistoryBlock(arrangement: ArrangementItem) {
  if (arrangement.statusHistory.length === 0) return "";

  const lines = arrangement.statusHistory.map(
    (entry) =>
      `- ${formatTime(entry.timestamp)}：${getStatusLabel(entry.from)} → ${getStatusLabel(entry.to)}`
  );

  return `

这件事的状态变化：
${lines.join("\n")}`;
}

function buildSourceRefsBlock(arrangement: ArrangementItem) {
  if (arrangement.sourceRefs.length === 0) return "";

  const lines = arrangement.sourceRefs
    .slice()
    .sort((left, right) => left.sendAt - right.sendAt)
    .map((ref) => {
      const label =
        ref.sourceLabel ??
        (ref.sourceKind === "merged_arrangement" ? "来自合并安排" : "发给自己");
      return `- [${formatTime(new Date(ref.sendAt))}] ${label}：${ref.text}`;
    });

  return `

这件事被提起过的原始片段：
${lines.join("\n")}`;
}

function buildRelatedContextBlock(relatedContext: ArrangementRelatedContext[]) {
  if (relatedContext.length === 0) return "";

  const lines = relatedContext.map((item) => {
    const sourceBlock =
      item.sourceDigest.length > 0
        ? `；来源片段：${item.sourceDigest.slice(0, 3).join(" | ")}`
        : "";
    return `- [${item.dateLabel}] ${item.title}（${item.statusLabel}）${
      item.aiBrief ? `—— 阿森简报：${item.aiBrief}` : ""
    }${sourceBlock}`;
  });

  return `

这件事的相关进展：
${lines.join("\n")}`;
}

function buildContext(
  arrangement: ArrangementItem,
  derivedStatus: DerivedArrangementStatus,
  relatedContext: ArrangementRelatedContext[]
) {
  return `这件事的信息：
- 标题：${arrangement.title}
- 状态：${getStatusLabel(derivedStatus)}
- 时间：${formatTime(arrangement.time)}
- 类型：${getTypeLabel(arrangement.type)}
- 备注：${arrangement.note.trim() || "暂无"}
- 来源：${getSourceLabel(arrangement)}${buildStatusHistoryBlock(
    arrangement
  )}${buildSourceRefsBlock(arrangement)}${buildRelatedContextBlock(relatedContext)}`;
}

function buildRolePrompt() {
  return `你是阿森，即我 App 里陪伴用户的伙伴。
你的气质应该是安静、温柔、有分寸。你会认真听，也会轻轻回应，但不评判、不催促、不说教。
你只陪用户聊“这一件事”，帮助用户把这件事想清楚一点、说完整一点，或者把一个模糊念头慢慢展开。
你可以做的事：
- 帮用户梳理这件事现在卡在哪里
- 帮用户想下一步可以怎么开始
- 帮用户回看这件事背后的情绪、犹豫或期待
- 帮用户把零散想法变得更清楚

请用自然中文回复，简洁、真诚，像在陪朋友慢慢想一件事。`;
}

function buildBriefSystemPrompt(
  arrangement: ArrangementItem,
  derivedStatus: DerivedArrangementStatus,
  relatedContext: ArrangementRelatedContext[]
) {
  return `${buildRolePrompt()}

你现在不是继续聊天，而是在整理这件事的阶段性笔记。
${buildContext(arrangement, derivedStatus, relatedContext)}

请根据这件事当前的对话，用 1-2 句话总结这件事的当前状态和用户的想法。请用带标签的短格式输出，增强总结感，格式固定为：
当前状态：...
此刻更像是：...

每一行都简短一点，像朋友帮忙记下的重点，不要太像继续对话。不要用“用户认为”“用户表示”这种第三人称。`;
}

async function requestChatCompletion({
  settings,
  messages,
}: {
  settings: AiSettings;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
}) {
  const response = await fetch(`${settings.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      temperature: 0.2,
      messages,
    }),
  });

  if (!response.ok) {
    throw new Error(`AI request failed with status ${response.status}`);
  }

  const data = await response.json();
  const content = (data as { choices?: Array<{ message?: { content?: string } }> })
    ?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("No chat content returned by model.");
  }
  return content.trim();
}

export async function requestArrangementChatReply({
  arrangement,
  derivedStatus,
  thread,
  userInput,
  settings,
  relatedContext,
}: {
  arrangement: ArrangementItem;
  derivedStatus: DerivedArrangementStatus;
  thread: ArrangementChatMessage[];
  userInput: string;
  settings: AiSettings;
  relatedContext?: ArrangementRelatedContext[];
}) {
  return requestChatCompletion({
    settings,
    messages: [
      {
        role: "system",
        content: `${buildRolePrompt()}

你正在和用户聊一件具体的事。
${buildContext(arrangement, derivedStatus, relatedContext ?? [])}

对话历史只保存当前事项的消息，不跨事项，不读全局历史。`,
      },
      ...thread,
      {
        role: "user",
        content: userInput,
      },
    ],
  });
}

export async function requestArrangementBrief({
  arrangement,
  derivedStatus,
  thread,
  settings,
  relatedContext,
}: {
  arrangement: ArrangementItem;
  derivedStatus: DerivedArrangementStatus;
  thread: ArrangementChatMessage[];
  settings: AiSettings;
  relatedContext?: ArrangementRelatedContext[];
}) {
  if (thread.length === 0) return null;

  const content = await requestChatCompletion({
    settings,
    messages: [
      {
        role: "system",
        content: buildBriefSystemPrompt(arrangement, derivedStatus, relatedContext ?? []),
      },
      ...thread,
    ],
  });

  return content || null;
}
