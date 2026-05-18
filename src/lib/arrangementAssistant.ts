import type { ArrangementItem, ArrangementType } from "@/types/arrangement";
import type { ArrangementAssistantDecision } from "@/types/arrangementAssistant";
import type { RecordAssistantCard } from "@/types/record";

const placeholderPattern = /(那件事|有个事|一些事|手续|约|事情|一件事)/;
const preciseTimePattern =
  /((早上|上午|中午|下午|晚上|今晚)?\s*\d{1,2}\s*点(\s*半|\s*\d{1,2}\s*分)?)/;
const fuzzyTimePattern = /(今晚|早上|上午|中午|下午|傍晚|明早|今早)/;
const datePattern =
  /(今天|明天|后天|下周[一二三四五六日天]?|周[一二三四五六日天]|这周内|本周内)/;
const actionIntentPattern =
  /(去|要|想|打算|准备|记得|出发|办理|还书|开会|面试|吃饭|接|看|学|整理|买|取|发|剪|跑步|看望|报|换)/;
const noIntentPattern =
  /(好累|心情|压力|天气|感冒|看完|吃了|刚到家|刚和|走了|想到|感觉|不错|仪式感)/;

function inferType(input: string): ArrangementType {
  if (/(妈妈|爸爸|外婆|家人|孩子|朋友|导师)/.test(input)) return "family";
  if (/(老板|组会|面试|报告|会议|车管所|银行|业务)/.test(input)) return "work";
  if (/(健身|跑步|吃饭|爬山|游泳|吉他|医院|牙医|图书馆|机场)/.test(input)) return "life";
  return "other";
}

function extractTitle(input: string) {
  return input
    .replace(/^(今天|明天|后天|今晚|下周[一二三四五六日天]?|周[一二三四五六日天])/, "")
    .replace(/(早上|上午|中午|下午|晚上|今晚)?\s*\d{1,2}\s*点(\s*半|\s*\d{1,2}\s*分)?/, "")
    .replace(/[，。！？,.!?\s]+/g, " ")
    .trim()
    .slice(0, 18) || input.trim().slice(0, 18);
}

function parseTimeToIso(input: string, now = new Date()) {
  const match = input.match(/(\d{1,2})\s*点(\s*半|\s*(\d{1,2})\s*分)?/);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = match[2]?.includes("半") ? 30 : Number(match[3] || 0);

  if (/下午|晚上|今晚/.test(input) && hour < 12) hour += 12;
  if (/中午/.test(input) && hour < 11) hour += 12;

  const date = new Date(now);
  if (/后天/.test(input)) date.setDate(date.getDate() + 2);
  else if (/明天/.test(input)) date.setDate(date.getDate() + 1);
  else if (/下周一/.test(input)) date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7));
  else if (/下周二/.test(input)) date.setDate(date.getDate() + ((9 - date.getDay()) % 7 || 7));
  else if (/下周三/.test(input)) date.setDate(date.getDate() + ((10 - date.getDay()) % 7 || 7));
  else if (/下周四/.test(input)) date.setDate(date.getDate() + ((11 - date.getDay()) % 7 || 7));
  else if (/下周五/.test(input)) date.setDate(date.getDate() + ((12 - date.getDay()) % 7 || 7));
  else if (/下周六/.test(input)) date.setDate(date.getDate() + ((13 - date.getDay()) % 7 || 7));
  else if (/下周日|下周天/.test(input)) date.setDate(date.getDate() + ((14 - date.getDay()) % 7 || 7));

  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

export function detectArrangementAssistantCard(
  input: string
): ArrangementAssistantDecision {
  const trimmed = input.trim();
  if (!trimmed) return { cardType: "silent" };

  if (!actionIntentPattern.test(trimmed) || noIntentPattern.test(trimmed)) {
    return { cardType: "silent" };
  }

  if (placeholderPattern.test(trimmed)) {
    return {
      cardType: "ask_missing_info",
      message: "是什么安排呢？",
      missingField: "title",
      originalInput: trimmed,
    };
  }

  if (preciseTimePattern.test(trimmed)) {
    const time = parseTimeToIso(trimmed);
    if (!time) {
      return {
        cardType: "ask_missing_info",
        message: "大概几点呢？",
        missingField: "time",
        originalInput: trimmed,
      };
    }

    return {
      cardType: "confirm_schedule",
      message: "要创建日程吗？",
      data: {
        title: extractTitle(trimmed),
        time,
        type: inferType(trimmed),
        note: trimmed,
      },
    };
  }

  if (datePattern.test(trimmed) || fuzzyTimePattern.test(trimmed)) {
    return {
      cardType: "ask_missing_info",
      message: "大概几点呢？",
      missingField: "time",
      originalInput: trimmed,
    };
  }

  return {
    cardType: "confirm_want",
    message: "要放进“我想要”吗？",
    data: {
      title: extractTitle(trimmed),
      time: null,
      type: inferType(trimmed),
      note: trimmed,
    },
  };
}

export function makeArrangementFromAssistantDecision(
  decision: Extract<
    ArrangementAssistantDecision,
    { cardType: "confirm_schedule" | "confirm_want" }
  >
): ArrangementItem {
  const now = new Date();
  return {
    id: `arrangement-ai-${now.getTime()}`,
    title: decision.data.title,
    time: decision.cardType === "confirm_schedule" ? new Date(decision.data.time) : null,
    type: decision.data.type,
    note: decision.data.note,
    status: "active",
    source: "ai",
    createdAt: now,
    updatedAt: now,
    relatedPeople: [],
    relatedArrangements: [],
    sourceRefs: [],
    statusHistory: [],
    aiThread: [],
    aiBrief: null,
  };
}

export function makeManualArrangementDraft(
  input: string,
  card: RecordAssistantCard
) {
  return {
    kind: card.cardType === "confirm_want" ? "want" : "timed",
    title:
      card.cardType === "confirm_schedule" || card.cardType === "confirm_want"
        ? card.title
        : "",
    note: input,
  } as const;
}

export function makeRecordAssistantCard(
  decision: ArrangementAssistantDecision
): RecordAssistantCard | undefined {
  if (decision.cardType === "silent") return undefined;
  const candidateId = decision.candidateId ?? `candidate-${Date.now()}`;
  const sourceText = decision.sourceText ?? "";
  const confidence = decision.confidence ?? 1;

  if (decision.cardType === "confirm_schedule") {
    return {
      cardType: "confirm_schedule",
      candidateId,
      sourceText,
      confidence,
      message: decision.message,
      originalInput: decision.data.note,
      title: decision.data.title,
      time: decision.data.time,
      timeLabel: formatTimeLabel(decision.data.time),
      type: decision.data.type,
      typeLabel: formatTypeLabel(decision.data.type),
    };
  }

  if (decision.cardType === "confirm_want") {
    return {
      cardType: "confirm_want",
      candidateId,
      sourceText,
      confidence,
      message: decision.message,
      originalInput: decision.data.note,
      title: decision.data.title,
      type: decision.data.type,
      typeLabel: formatTypeLabel(decision.data.type),
    };
  }

  return {
    cardType: "ask_missing_info",
    candidateId,
    sourceText,
    confidence,
    message: decision.message,
    missingField: decision.missingField,
    originalInput: decision.originalInput,
  };
}

function formatTypeLabel(type: ArrangementType) {
  if (type === "life") return "生活";
  if (type === "work") return "工作";
  if (type === "family") return "家人";
  return "其他";
}

function formatTimeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}月${day}日 ${hour}:${minute}`;
}
