import type {
  ArrangementAiThreadMessage,
  ArrangementItem,
  ArrangementRelatedPerson,
  ArrangementSourceRecordRef,
  ArrangementSourceSplitSnapshot,
  ArrangementStatus,
  ArrangementStatusHistoryEntry,
  ArrangementType,
  DerivedArrangementStatus,
} from "@/types/arrangement";

export const arrangementsStorageKey = "arkme-demo.arrangements.v1";
export const arrangementComposerDraftStorageKey = "arkme-demo.arrangementComposerDraft";

type StoredArrangementItem = {
  id: string;
  title: string;
  time: string | null;
  type: ArrangementType;
  note: string;
  status: ArrangementStatus;
  source: "manual" | "ai";
  createdAt: string;
  updatedAt: string;
  relatedPeople: ArrangementRelatedPerson[];
  relatedArrangements?: string[];
  sourceRefs: ArrangementSourceRecordRef[];
  statusHistory?: Array<{
    from: DerivedArrangementStatus;
    to: DerivedArrangementStatus;
    timestamp: string;
  }>;
  aiThread?: Array<{
    role: "user" | "assistant";
    content: string;
    timestamp: string;
  }>;
  aiBrief?: string | null;
};

export function deriveArrangementStatus(
  arrangement: ArrangementItem,
  nowMs: number
): DerivedArrangementStatus {
  if (arrangement.status === "done") return "done";
  if (arrangement.status === "later") return "later";
  if (!arrangement.time) return "want";
  if (arrangement.time.getTime() < nowMs) return "later";
  return "active";
}

export function serializeArrangement(
  arrangement: ArrangementItem
): StoredArrangementItem {
  return {
    ...arrangement,
    time: arrangement.time ? arrangement.time.toISOString() : null,
    createdAt: arrangement.createdAt.toISOString(),
    updatedAt: arrangement.updatedAt.toISOString(),
    statusHistory: arrangement.statusHistory.map((entry) => ({
      ...entry,
      timestamp: entry.timestamp.toISOString(),
    })),
    aiThread: arrangement.aiThread.map((message) => ({
      ...message,
      timestamp: message.timestamp.toISOString(),
    })),
    aiBrief: arrangement.aiBrief,
  };
}

export function deserializeArrangement(
  value: StoredArrangementItem
): ArrangementItem | null {
  const createdAt = new Date(value.createdAt);
  const updatedAt = new Date(value.updatedAt);
  const time = value.time ? new Date(value.time) : null;

  if (
    !value.id ||
    !value.title ||
    Number.isNaN(createdAt.getTime()) ||
    Number.isNaN(updatedAt.getTime()) ||
    (time !== null && Number.isNaN(time.getTime()))
  ) {
    return null;
  }

  return {
    ...value,
    time,
    createdAt,
    updatedAt,
    relatedPeople: Array.isArray(value.relatedPeople)
      ? value.relatedPeople.filter(
          (person): person is ArrangementRelatedPerson =>
            Boolean(person) && typeof person.label === "string" && person.label.trim().length > 0
        )
      : [],
    relatedArrangements: Array.isArray(value.relatedArrangements)
      ? value.relatedArrangements.filter(
          (item): item is string => typeof item === "string" && item.trim().length > 0
        )
      : [],
    sourceRefs: Array.isArray(value.sourceRefs)
      ? value.sourceRefs.filter(
          (ref): ref is ArrangementSourceRecordRef =>
            Boolean(ref) &&
            typeof ref.recordUid === "string" &&
            typeof ref.text === "string" &&
            typeof ref.sendAt === "number" &&
            Number.isFinite(ref.sendAt) &&
            (ref.sourceType === "self" || ref.sourceType === "test" || ref.sourceType === "ai")
        )
      : [],
    statusHistory: normalizeStatusHistory(value.statusHistory),
    aiThread: normalizeAiThread(value.aiThread),
    aiBrief: typeof value.aiBrief === "string" ? value.aiBrief : null,
  };
}

function makeDate(base: Date, dayOffset: number, hour: number, minute: number) {
  const date = new Date(base);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

function normalizeAiThread(value: StoredArrangementItem["aiThread"]): ArrangementAiThreadMessage[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (
        !item ||
        (item.role !== "user" && item.role !== "assistant") ||
        typeof item.content !== "string" ||
        typeof item.timestamp !== "string"
      ) {
        return null;
      }

      const timestamp = new Date(item.timestamp);
      if (Number.isNaN(timestamp.getTime())) return null;

      return {
        role: item.role,
        content: item.content,
        timestamp,
      };
    })
    .filter((item): item is ArrangementAiThreadMessage => Boolean(item));
}

function normalizeStatusHistory(
  value: StoredArrangementItem["statusHistory"]
): ArrangementStatusHistoryEntry[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (
        !item ||
        typeof item.timestamp !== "string" ||
        (item.from !== "active" &&
          item.from !== "want" &&
          item.from !== "done" &&
          item.from !== "later") ||
        (item.to !== "active" &&
          item.to !== "want" &&
          item.to !== "done" &&
          item.to !== "later")
      ) {
        return null;
      }

      const timestamp = new Date(item.timestamp);
      if (Number.isNaN(timestamp.getTime())) return null;

      return {
        from: item.from,
        to: item.to,
        timestamp,
      };
    })
    .filter((item): item is ArrangementStatusHistoryEntry => Boolean(item));
}

export function createSeedArrangements(now = new Date()): ArrangementItem[] {
  const createdBase = new Date(now);
  createdBase.setSeconds(0, 0);

  return [
    {
      id: "arrangement-seed-1",
      title: "去公园慢跑二十分钟",
      time: makeDate(createdBase, 0, Math.min(createdBase.getHours() + 1, 22), 10),
      type: "life",
      note: "",
      status: "active",
      source: "manual",
      createdAt: new Date(createdBase.getTime() - 1000 * 60 * 90),
      updatedAt: new Date(createdBase.getTime() - 1000 * 60 * 10),
      relatedPeople: [],
      relatedArrangements: [],
      sourceRefs: [],
      statusHistory: [],
      aiThread: [],
      aiBrief: null,
    },
    {
      id: "arrangement-seed-2",
      title: "把方案发给小李过一遍",
      time: makeDate(createdBase, 0, Math.min(createdBase.getHours() + 3, 23), 40),
      type: "work",
      note: "",
      status: "active",
      source: "manual",
      createdAt: new Date(createdBase.getTime() - 1000 * 60 * 75),
      updatedAt: new Date(createdBase.getTime() - 1000 * 60 * 25),
      relatedPeople: [{ id: "user-xiaoli", label: "小李" }],
      relatedArrangements: [],
      sourceRefs: [],
      statusHistory: [],
      aiThread: [],
      aiBrief: null,
    },
    {
      id: "arrangement-seed-3",
      title: "周末陪妈妈去做检查预约",
      time: makeDate(createdBase, 1, 10, 30),
      type: "family",
      note: "",
      status: "active",
      source: "manual",
      createdAt: new Date(createdBase.getTime() - 1000 * 60 * 60 * 4),
      updatedAt: new Date(createdBase.getTime() - 1000 * 60 * 35),
      relatedPeople: [{ label: "妈妈" }],
      relatedArrangements: [],
      sourceRefs: [],
      statusHistory: [],
      aiThread: [],
      aiBrief: null,
    },
    {
      id: "arrangement-seed-4",
      title: "找一个海边城市住上几天",
      time: null,
      type: "life",
      note: "",
      status: "active",
      source: "manual",
      createdAt: new Date(createdBase.getTime() - 1000 * 60 * 60 * 12),
      updatedAt: new Date(createdBase.getTime() - 1000 * 60 * 60 * 2),
      relatedPeople: [{ label: "朋友" }],
      relatedArrangements: [],
      sourceRefs: [],
      statusHistory: [],
      aiThread: [],
      aiBrief: null,
    },
    {
      id: "arrangement-seed-5",
      title: "把聊天里的旅行照片整理出来",
      time: makeDate(createdBase, -1, 21, 15),
      type: "other",
      note: "",
      status: "active",
      source: "ai",
      createdAt: new Date(createdBase.getTime() - 1000 * 60 * 60 * 18),
      updatedAt: new Date(createdBase.getTime() - 1000 * 60 * 50),
      relatedPeople: [{ label: "阿青" }],
      relatedArrangements: [],
      sourceRefs: [],
      statusHistory: [],
      aiThread: [],
      aiBrief: null,
    },
    {
      id: "arrangement-seed-6",
      title: "回复爸爸上周发来的体检结果",
      time: makeDate(createdBase, -2, 18, 0),
      type: "family",
      note: "",
      status: "done",
      source: "manual",
      createdAt: new Date(createdBase.getTime() - 1000 * 60 * 60 * 30),
      updatedAt: new Date(createdBase.getTime() - 1000 * 60 * 30),
      relatedPeople: [{ label: "爸爸" }],
      relatedArrangements: [],
      sourceRefs: [],
      statusHistory: [],
      aiThread: [],
      aiBrief: null,
    },
  ];
}

export function loadArrangements(): ArrangementItem[] {
  if (typeof window === "undefined") {
    return createSeedArrangements();
  }

  try {
    const rawValue = window.localStorage.getItem(arrangementsStorageKey);
    if (!rawValue) {
      const seed = createSeedArrangements();
      saveArrangements(seed);
      return seed;
    }

    const parsedValue = JSON.parse(rawValue);
    if (!Array.isArray(parsedValue)) {
      const seed = createSeedArrangements();
      saveArrangements(seed);
      return seed;
    }

    const arrangements = parsedValue
      .map((item) => deserializeArrangement(item as StoredArrangementItem))
      .filter((item): item is ArrangementItem => Boolean(item));

    if (arrangements.length === 0) {
      const seed = createSeedArrangements();
      saveArrangements(seed);
      return seed;
    }

    return arrangements;
  } catch {
    return createSeedArrangements();
  }
}

export function saveArrangements(arrangements: ArrangementItem[]) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(
      arrangementsStorageKey,
      JSON.stringify(arrangements.map(serializeArrangement))
    );
  } catch {
    // Keep in-memory state if localStorage is unavailable.
  }
}

export function mergeArrangementIntoTarget({
  source,
  target,
}: {
  source: ArrangementItem;
  target: ArrangementItem;
}): ArrangementItem {
  const now = new Date();
  const mergedBrief =
    [target.aiBrief, source.aiBrief ? `合并进展：${source.aiBrief}` : ""]
      .filter(Boolean)
      .join("\n") || null;
  const sourceAsRef: ArrangementSourceRecordRef = {
    recordUid: `arrangement:${source.id}`,
    text: source.title,
    sendAt: source.updatedAt.getTime(),
    sourceType: source.source === "ai" ? "ai" : "self",
    sourceLabel: "来自合并安排",
    sourceKind: "merged_arrangement",
    splitSnapshot: makeSplitSnapshot(source),
  };

  return {
    ...target,
    note: mergeTextParts(target.note, source.note),
    relatedPeople: dedupeByKey(
      [...target.relatedPeople, ...source.relatedPeople],
      (person) => person.id || person.label
    ),
    relatedArrangements: Array.from(
      new Set(
        [...target.relatedArrangements, ...source.relatedArrangements].filter(
          (id) => id !== target.id && id !== source.id
        )
      )
    ),
    sourceRefs: dedupeByKey(
      [...target.sourceRefs, ...source.sourceRefs, sourceAsRef],
      (ref) => ref.recordUid
    ),
    statusHistory: [...target.statusHistory, ...source.statusHistory].sort(
      (left, right) => left.timestamp.getTime() - right.timestamp.getTime()
    ),
    aiThread: [...target.aiThread, ...source.aiThread],
    aiBrief: mergedBrief,
    updatedAt: now,
  };
}

export function mergeArrangementsById(
  arrangements: ArrangementItem[],
  sourceId: string,
  targetId: string
): ArrangementItem[] {
  if (sourceId === targetId) return arrangements;
  const source = arrangements.find((item) => item.id === sourceId);
  const target = arrangements.find((item) => item.id === targetId);
  if (!source || !target) return arrangements;

  const mergedTarget = mergeArrangementIntoTarget({ source, target });
  return arrangements
    .filter((item) => item.id !== sourceId)
    .map((item) => {
      if (item.id === targetId) return mergedTarget;
      return {
        ...item,
        relatedArrangements: item.relatedArrangements
          .map((id) => (id === sourceId ? targetId : id))
          .filter((id, index, ids) => id !== item.id && ids.indexOf(id) === index),
      };
    });
}

export function appendArrangement(arrangement: ArrangementItem) {
  const current = loadArrangements();
  saveArrangements([arrangement, ...current]);
}

export function persistUpdatedArrangement(arrangement: ArrangementItem) {
  const current = loadArrangements();
  saveArrangements(current.map((item) => (item.id === arrangement.id ? arrangement : item)));
}

export function mergeArrangementIntoExisting(source: ArrangementItem, targetId: string) {
  const current = loadArrangements();
  saveArrangements(mergeArrangementsById([source, ...current], source.id, targetId));
}

export function saveArrangementComposerDraft(draft: {
  kind: "timed" | "want";
  title: string;
  note: string;
}) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(arrangementComposerDraftStorageKey, JSON.stringify(draft));
  } catch {
    // Ignore localStorage failures for draft state.
  }
}

function mergeTextParts(...parts: Array<string | null | undefined>) {
  return Array.from(
    new Set(parts.map((part) => part?.trim()).filter((part): part is string => Boolean(part)))
  ).join("\n");
}

function dedupeByKey<T>(items: T[], getKey: (item: T) => string) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = getKey(item).trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function makeSplitSnapshot(source: ArrangementItem): ArrangementSourceSplitSnapshot {
  return {
    title: source.title,
    time: source.time ? source.time.toISOString() : null,
    type: source.type,
    note: source.note,
    status: source.status,
    source: source.source,
    relatedPeople: source.relatedPeople,
    sourceRefs: source.sourceRefs.map((ref) => ({
      recordUid: ref.recordUid,
      text: ref.text,
      sendAt: ref.sendAt,
      sourceType: ref.sourceType,
      ...(ref.sourceLabel ? { sourceLabel: ref.sourceLabel } : {}),
    })),
    statusHistory: source.statusHistory.map((entry) => ({
      from: entry.from,
      to: entry.to,
      timestamp: entry.timestamp.toISOString(),
    })),
    aiThread: source.aiThread.map((message) => ({
      role: message.role,
      content: message.content,
      timestamp: message.timestamp.toISOString(),
    })),
    aiBrief: source.aiBrief,
  };
}

export function consumeArrangementComposerDraft():
  | { kind: "timed" | "want"; title: string; note: string }
  | null {
  if (typeof window === "undefined") return null;
  try {
    const rawValue = window.localStorage.getItem(arrangementComposerDraftStorageKey);
    if (!rawValue) return null;
    window.localStorage.removeItem(arrangementComposerDraftStorageKey);
    const parsed = JSON.parse(rawValue);
    if (
      parsed &&
      (parsed.kind === "timed" || parsed.kind === "want") &&
      typeof parsed.title === "string" &&
      typeof parsed.note === "string"
    ) {
      return parsed;
    }
  } catch {
    // ignore parse failures
  }
  return null;
}
