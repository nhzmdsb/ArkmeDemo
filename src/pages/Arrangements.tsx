import React from "react";
import { cn } from "@/lib/utils";
import {
  consumeArrangementComposerDraft,
  deriveArrangementStatus,
  loadArrangements,
  mergeArrangementsById,
  persistUpdatedArrangement,
  saveArrangements,
} from "@/data/arrangements";
import { requestArrangementBrief, requestArrangementChatReply } from "@/lib/arrangementChatClient";
import ChatBubble from "@/components/ChatBubble";
import ChatInput from "@/components/ChatInput";
import { loadAiSettings, hasUsableAiSettings } from "@/settings/aiSettings";
import type {
  ArrangementAiThreadMessage,
  ArrangementItem,
  ArrangementRelatedPerson,
  ArrangementSourceRecordRef,
  ArrangementStatusHistoryEntry,
  ArrangementType,
  DerivedArrangementStatus,
} from "@/types/arrangement";

type ArchiveView = "main" | "want" | "done" | "later";

type FormMode = "create" | "edit";
type FormKind = "timed" | "want";

type FormState = {
  id: string | null;
  mode: FormMode;
  kind: FormKind;
  title: string;
  type: ArrangementType;
  note: string;
  relatedPeopleInput: string;
  pickerValue: PickerValue;
};

type PickerValue = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

type SwipeCardAction = "done" | "later";

type ArrangementChatState = {
  arrangementId: string;
  messages: ArrangementAiThreadMessage[];
  startedWithIntro: boolean;
};

type RelationshipPickerState = {
  arrangementId: string;
};

type MergePickerState = {
  arrangementId: string;
};

type RecordLikeMessage = {
  uid: string;
  text_content: string;
  send_at: number;
  create_at: number;
  update_at: number;
  role: "user" | "assistant";
};

type ArrangementsPageProps = {
  targetArrangementId?: string | null;
  suggestedRelationshipTargetId?: string | null;
  onOpenRecordSource?: (recordUid: string) => void;
  onOpenArrangement?: (arrangementId: string) => void;
};

const arrangementTypeMeta: Record<
  ArrangementType,
  { label: string; dotClassName: string; softClassName: string }
> = {
  life: {
    label: "生活",
    dotClassName: "bg-[#6BBE7B]",
    softClassName: "bg-[#EEF8F0] text-[#3B8150]",
  },
  work: {
    label: "工作",
    dotClassName: "bg-[#63A4FF]",
    softClassName: "bg-[#EDF4FF] text-[#4569B2]",
  },
  family: {
    label: "家人",
    dotClassName: "bg-[#F3A36F]",
    softClassName: "bg-[#FFF3EA] text-[#B46A39]",
  },
  other: {
    label: "其他",
    dotClassName: "bg-[#B3A6D9]",
    softClassName: "bg-[#F3F0FB] text-[#6E6198]",
  },
};

const archiveCardMeta: Record<
  Exclude<ArchiveView, "main">,
  { title: string; tintClassName: string; buttonClassName: string }
> = {
  want: {
    title: "我想要",
    tintClassName: "from-[#E6F2FF] to-[#F2F8FF] text-[#446B9D] dark:from-[#162B46] dark:to-[#12243A] dark:text-[#9DC5F1]",
    buttonClassName: "bg-[#E5F0FF] text-[#5479A9] dark:bg-[#203854] dark:text-[#A7CCF4]",
  },
  done: {
    title: "做完了",
    tintClassName: "from-[#EBF8EE] to-[#F4FBF5] text-[#4A8453] dark:from-[#173321] dark:to-[#122519] dark:text-[#9CD5A5]",
    buttonClassName: "bg-[#EAF7ED] text-[#4A8453] dark:bg-[#203A27] dark:text-[#A7DDB0]",
  },
  later: {
    title: "再说吧",
    tintClassName: "from-[#F0F1F4] to-[#F8F8FA] text-[#727785] dark:from-[#2A2D34] dark:to-[#202329] dark:text-[#B7BCC8]",
    buttonClassName: "bg-[#EDEFF3] text-[#6F7481] dark:bg-[#343844] dark:text-[#C1C6D2]",
  },
};

const pickerRowHeight = 40;
const pickerVisibleRows = 5;
const sheetExitDurationMs = 220;

function getArrangementChatIntro(
  arrangement: ArrangementItem,
  status: ReturnType<typeof deriveArrangementStatus>
) {
  if (status === "active") {
    return `这件事定在了${arrangement.time ? formatArrangementDetailTime(arrangement.time) : "现在"}，你现在有什么想法？`;
  }
  if (status === "want") {
    return `你提到想${arrangement.title}，想聊聊怎么开始吗？`;
  }
  if (status === "later") {
    return "这件事暂时放下了，想聊聊为什么吗？";
  }
  return "这件事完成了，回头看感觉怎么样？";
}

export default function ArrangementsPage({
  targetArrangementId = null,
  suggestedRelationshipTargetId = null,
  onOpenRecordSource,
  onOpenArrangement,
}: ArrangementsPageProps) {
  const [arrangements, setArrangements] = React.useState<ArrangementItem[]>(loadArrangements);
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const [archiveView, setArchiveView] = React.useState<ArchiveView>("main");
  const [formState, setFormState] = React.useState<FormState | null>(null);
  const [closingFormState, setClosingFormState] = React.useState<FormState | null>(null);
  const [rescheduleTargetId, setRescheduleTargetId] = React.useState<string | null>(null);
  const [detailArrangementId, setDetailArrangementId] = React.useState<string | null>(null);
  const [chatState, setChatState] = React.useState<ArrangementChatState | null>(null);
  const [relationshipPickerState, setRelationshipPickerState] =
    React.useState<RelationshipPickerState | null>(null);
  const [mergePickerState, setMergePickerState] =
    React.useState<MergePickerState | null>(null);
  const [chatLoading, setChatLoading] = React.useState(false);
  const [briefGenerating, setBriefGenerating] = React.useState(false);
  const [encouragement, setEncouragement] = React.useState<{
    arrangementId: string;
    text: string;
  } | null>(null);
  const [relationshipSuggestion, setRelationshipSuggestion] = React.useState<{
    arrangementId: string;
    targetId: string;
  } | null>(null);
  const [sourceRefsExpanded, setSourceRefsExpanded] = React.useState(false);
  const [collapsedGroups, setCollapsedGroups] = React.useState({
    tomorrow: true,
    dayAfterTomorrow: true,
    future: true,
  });

  React.useEffect(() => {
    saveArrangements(arrangements);
  }, [arrangements]);

  React.useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000 * 30);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    const draft = consumeArrangementComposerDraft();
    if (!draft) return;

    setArchiveView("main");
    setFormState({
      ...makeDefaultFormState(draft.kind),
      title: draft.title,
      note: draft.note,
    });
  }, []);

  React.useEffect(() => {
    if (!encouragement) return;
    const timer = window.setTimeout(() => setEncouragement(null), 1500);
    return () => window.clearTimeout(timer);
  }, [encouragement]);

  React.useEffect(() => {
    if (!targetArrangementId) return;
    setArchiveView("main");
    setDetailArrangementId(targetArrangementId);
  }, [targetArrangementId]);

  React.useEffect(() => {
    setSourceRefsExpanded(false);
  }, [detailArrangementId]);

  React.useEffect(() => {
    if (!targetArrangementId || !suggestedRelationshipTargetId) return;
    const arrangement = arrangements.find((item) => item.id === targetArrangementId);
    const target = arrangements.find((item) => item.id === suggestedRelationshipTargetId);
    if (!arrangement || !target || arrangement.relatedArrangements.includes(target.id)) return;
    setRelationshipSuggestion({
      arrangementId: arrangement.id,
      targetId: target.id,
    });
  }, [arrangements, suggestedRelationshipTargetId, targetArrangementId]);

  const arrangementMetaList = React.useMemo(
    () =>
      arrangements
        .map((item) => ({
          item,
          derivedStatus: deriveArrangementStatus(item, nowMs),
          eventTime: item.time?.getTime() ?? null,
        }))
        .sort((left, right) => {
          const leftTime = left.eventTime ?? Number.MAX_SAFE_INTEGER;
          const rightTime = right.eventTime ?? Number.MAX_SAFE_INTEGER;
          if (leftTime !== rightTime) return leftTime - rightTime;
          return right.item.updatedAt.getTime() - left.item.updatedAt.getTime();
        }),
    [arrangements, nowMs]
  );

  const mainItems = arrangementMetaList.filter((entry) => entry.derivedStatus === "active");
  const wantItems = arrangementMetaList.filter((entry) => entry.derivedStatus === "want");
  const doneItems = arrangementMetaList.filter((entry) => entry.derivedStatus === "done");
  const laterItems = arrangementMetaList.filter((entry) => entry.derivedStatus === "later");

  const todayItems = mainItems.filter((entry) => entry.item.time && isToday(entry.item.time, nowMs));
  const tomorrowItems = mainItems.filter(
    (entry) => entry.item.time && isTomorrow(entry.item.time, nowMs)
  );
  const dayAfterTomorrowItems = mainItems.filter(
    (entry) => entry.item.time && isDayAfterTomorrow(entry.item.time, nowMs)
  );
  const futureItems = mainItems.filter(
    (entry) =>
      entry.item.time &&
      !isToday(entry.item.time, nowMs) &&
      !isTomorrow(entry.item.time, nowMs) &&
      !isDayAfterTomorrow(entry.item.time, nowMs)
  );

  const heroItem = todayItems[0] ?? null;
  const todaySecondaryItems = heroItem ? todayItems.slice(1) : todayItems;

  const visibleArchiveMeta =
    archiveView === "want"
      ? wantItems
      : archiveView === "done"
        ? doneItems
        : archiveView === "later"
          ? laterItems
          : [];

  const detailArrangement =
    arrangements.find((item) => item.id === detailArrangementId) ?? null;
  const chatArrangement =
    chatState ? arrangements.find((item) => item.id === chatState.arrangementId) ?? null : null;
  const relationshipPickerArrangement =
    relationshipPickerState
      ? arrangements.find((item) => item.id === relationshipPickerState.arrangementId) ?? null
      : null;
  const mergePickerArrangement =
    mergePickerState
      ? arrangements.find((item) => item.id === mergePickerState.arrangementId) ?? null
      : null;

  const createTimedArrangement = () => {
    setFormState(makeDefaultFormState("timed"));
  };

  const openEditForm = (arrangement: ArrangementItem) => {
    setFormState(makeFormStateFromArrangement(arrangement));
  };

  const buildRelatedContext = React.useCallback(
    (arrangement: ArrangementItem) =>
      arrangement.relatedArrangements
        .map((id) => arrangements.find((item) => item.id === id) ?? null)
        .filter((item): item is ArrangementItem => Boolean(item))
        .map((item) => ({
          dateLabel: item.time ? formatArrangementDetailTime(item.time) : "暂无时间",
          title: item.title,
          statusLabel: formatDerivedStatusLabel(deriveArrangementStatus(item, Date.now())),
          aiBrief: item.aiBrief,
          sourceDigest: buildArrangementSourceDigest(item),
        })),
    [arrangements]
  );

  const openArrangementChat = React.useCallback(
    (arrangement: ArrangementItem) => {
      const derivedStatus = deriveArrangementStatus(arrangement, Date.now());
      const existingMessages = arrangement.aiThread;
      if (existingMessages.length > 0) {
        setChatState({
          arrangementId: arrangement.id,
          messages: existingMessages,
          startedWithIntro: true,
        });
        return;
      }

      const introMessage: ArrangementAiThreadMessage = {
        role: "assistant",
        content: getArrangementChatIntro(arrangement, derivedStatus),
        timestamp: new Date(),
      };

      const nextArrangement = {
        ...arrangement,
        aiThread: [introMessage],
        updatedAt: new Date(),
      };
      persistUpdatedArrangement(nextArrangement);
      setArrangements((current) =>
        current.map((item) => (item.id === arrangement.id ? nextArrangement : item))
      );
      setChatState({
        arrangementId: arrangement.id,
        messages: [introMessage],
        startedWithIntro: true,
      });
    },
    []
  );

  const closeForm = React.useCallback(() => {
    if (!formState) return;
    setClosingFormState(formState);
    setFormState(null);
  }, [formState]);

  React.useEffect(() => {
    if (!closingFormState) return;
    const timer = window.setTimeout(() => setClosingFormState(null), sheetExitDurationMs);
    return () => window.clearTimeout(timer);
  }, [closingFormState]);

  const closeReschedule = () => setRescheduleTargetId(null);

  const updateArrangement = React.useCallback(
    (id: string, updater: (item: ArrangementItem) => ArrangementItem) => {
      setArrangements((current) =>
        current.map((item) => (item.id === id ? updater(item) : item))
      );
    },
    []
  );

  const connectArrangements = React.useCallback((leftId: string, rightId: string) => {
    if (leftId === rightId) return;
    setArrangements((current) =>
      current.map((item) => {
        if (item.id === leftId) {
          return {
            ...item,
            relatedArrangements: Array.from(new Set([...item.relatedArrangements, rightId])),
            updatedAt: new Date(),
          };
        }
        if (item.id === rightId) {
          return {
            ...item,
            relatedArrangements: Array.from(new Set([...item.relatedArrangements, leftId])),
            updatedAt: new Date(),
          };
        }
        return item;
      })
    );
  }, []);

  const disconnectArrangements = React.useCallback((leftId: string, rightId: string) => {
    setArrangements((current) =>
      current.map((item) => {
        if (item.id === leftId || item.id === rightId) {
          return {
            ...item,
            relatedArrangements: item.relatedArrangements.filter(
              (relatedId) => relatedId !== (item.id === leftId ? rightId : leftId)
            ),
            updatedAt: new Date(),
          };
        }
        return item;
      })
    );
  }, []);

  const mergeIntoArrangement = React.useCallback((sourceId: string, targetId: string) => {
    setArrangements((current) => mergeArrangementsById(current, sourceId, targetId));
    setDetailArrangementId(targetId);
    setMergePickerState(null);
    setRelationshipPickerState((current) =>
      current?.arrangementId === sourceId ? null : current
    );
    setRelationshipSuggestion((current) =>
      current && (current.arrangementId === sourceId || current.targetId === sourceId)
        ? null
        : current
    );
  }, []);

  const removeSourceRef = React.useCallback((arrangementId: string, recordUid: string) => {
    setArrangements((current) =>
      current.map((item) =>
        item.id === arrangementId
          ? {
              ...item,
              sourceRefs: item.sourceRefs.filter((ref) => ref.recordUid !== recordUid),
              updatedAt: new Date(),
            }
          : item
      )
    );
  }, []);

  const splitSourceRefIntoArrangement = React.useCallback(
    (arrangementId: string, sourceRef: ArrangementSourceRecordRef) => {
      if (!sourceRef.splitSnapshot) return;
      const snapshot = sourceRef.splitSnapshot;
      const restored: ArrangementItem = {
        id: `arrangement-split-${Date.now()}`,
        title: snapshot.title,
        time: snapshot.time ? new Date(snapshot.time) : null,
        type: snapshot.type,
        note: snapshot.note,
        status: snapshot.status,
        source: snapshot.source,
        createdAt: new Date(),
        updatedAt: new Date(),
        relatedPeople: snapshot.relatedPeople,
        relatedArrangements: [],
        sourceRefs: snapshot.sourceRefs.map((ref) => ({
          ...ref,
          sourceKind: "record",
          splitSnapshot: null,
        })),
        statusHistory: snapshot.statusHistory.map((entry) => ({
          from: entry.from,
          to: entry.to,
          timestamp: new Date(entry.timestamp),
        })),
        aiThread: snapshot.aiThread.map((message) => ({
          role: message.role,
          content: message.content,
          timestamp: new Date(message.timestamp),
        })),
        aiBrief: snapshot.aiBrief,
      };

      setArrangements((current) => {
        const sourceRecordUids = new Set([
          sourceRef.recordUid,
          ...snapshot.sourceRefs.map((ref) => ref.recordUid),
        ]);
        const withoutRef = current.map((item) =>
          item.id === arrangementId
            ? {
                ...item,
                sourceRefs: item.sourceRefs.filter((ref) => !sourceRecordUids.has(ref.recordUid)),
                updatedAt: new Date(),
              }
            : item
        );
        return [restored, ...withoutRef];
      });
      setDetailArrangementId(restored.id);
    },
    []
  );

  const moveToDone = (arrangement: ArrangementItem, showSoftText = false) => {
      updateArrangement(arrangement.id, (item) => ({
        ...item,
        status: "done",
        statusHistory: appendStatusHistoryEntry(item, "done"),
        updatedAt: new Date(),
      }));
    if (showSoftText) {
      setEncouragement({
        arrangementId: arrangement.id,
        text: "这件事终究还是完成了",
      });
    }
  };

  const moveToLater = (arrangement: ArrangementItem) => {
      updateArrangement(arrangement.id, (item) => ({
        ...item,
        status: "later",
        statusHistory: appendStatusHistoryEntry(item, "later"),
        updatedAt: new Date(),
      }));
  };

  const deleteArrangement = React.useCallback((arrangementId: string) => {
    setArrangements((current) =>
      current
        .filter((item) => item.id !== arrangementId)
        .map((item) => ({
          ...item,
          relatedArrangements: item.relatedArrangements.filter(
            (relatedId) => relatedId !== arrangementId
          ),
        }))
    );
    setDetailArrangementId((current) => (current === arrangementId ? null : current));
    setRelationshipSuggestion((current) =>
      current &&
      (current.arrangementId === arrangementId || current.targetId === arrangementId)
        ? null
        : current
    );
    setRelationshipPickerState((current) =>
      current?.arrangementId === arrangementId ? null : current
    );
    setMergePickerState((current) =>
      current?.arrangementId === arrangementId ? null : current
    );
  }, []);

  const findSuggestedRelatedArrangement = React.useCallback(
    (arrangement: ArrangementItem) => {
      const keywords = arrangement.title
        .split(/[，,、\s]+/)
        .map((item) => item.trim())
        .filter((item) => item.length >= 2);
      if (keywords.length === 0) return null;

      return (
        arrangements.find(
          (item) =>
            item.id !== arrangement.id &&
            keywords.some((keyword) => item.title.includes(keyword))
        ) ?? null
      );
    },
    [arrangements]
  );

  const submitForm = () => {
    if (!formState) return;
    const title = formState.title.trim();
    if (!title) return;

    const relatedPeople = parseRelatedPeople(formState.relatedPeopleInput);
    const nextTime =
      formState.kind === "timed"
        ? ensureFutureDate(pickerValueToDate(formState.pickerValue))
        : null;

    if (formState.mode === "edit" && formState.id) {
      updateArrangement(formState.id, (item) => {
        const nextDerivedStatus: DerivedArrangementStatus =
          item.status === "done" ? "done" : nextTime ? "active" : "want";
        return {
          ...item,
          title,
          type: formState.type,
          note: formState.note.trim(),
          time: nextTime,
          status: item.status === "done" ? "done" : "active",
          statusHistory:
            item.status === "done"
              ? item.statusHistory
              : appendStatusHistoryEntry(item, nextDerivedStatus),
          updatedAt: new Date(),
          relatedPeople,
        };
      });
    } else {
      const now = new Date();
      const arrangement: ArrangementItem = {
        id: `arrangement-${now.getTime()}`,
        title,
        time: nextTime,
        type: formState.type,
        note: formState.note.trim(),
        status: "active",
        source: "manual",
        createdAt: now,
        updatedAt: now,
        relatedPeople,
        relatedArrangements: [],
        sourceRefs: [],
        statusHistory: [],
        aiThread: [],
        aiBrief: null,
      };
      setArrangements((current) => [arrangement, ...current]);
      const suggestion = findSuggestedRelatedArrangement(arrangement);
      if (suggestion) {
        setRelationshipSuggestion({
          arrangementId: arrangement.id,
          targetId: suggestion.id,
        });
      }
    }

    closeForm();
  };

  const submitReschedule = (pickerValue: PickerValue) => {
    if (!rescheduleTargetId) return;
    updateArrangement(rescheduleTargetId, (item) => ({
      ...item,
      time: ensureFutureDate(pickerValueToDate(pickerValue)),
      status: "active",
      statusHistory: appendStatusHistoryEntry(item, "active"),
      updatedAt: new Date(),
    }));
    closeReschedule();
  };

  const submitArrangementChat = async (content: string) => {
    if (!chatArrangement || chatLoading) return;
    const aiSettings = loadAiSettings();
    if (!hasUsableAiSettings(aiSettings)) return;

    const userMessage: ArrangementAiThreadMessage = {
      role: "user",
      content,
      timestamp: new Date(),
    };
    const nextMessages = [...chatArrangement.aiThread, userMessage];
    const optimisticArrangement = {
      ...chatArrangement,
      aiThread: nextMessages,
      updatedAt: new Date(),
    };

    persistUpdatedArrangement(optimisticArrangement);
    setArrangements((current) =>
      current.map((item) => (item.id === chatArrangement.id ? optimisticArrangement : item))
    );
    setChatState({
      arrangementId: chatArrangement.id,
      messages: nextMessages,
      startedWithIntro: true,
    });
    setChatLoading(true);

    try {
      const reply = await requestArrangementChatReply({
        arrangement: optimisticArrangement,
        derivedStatus: deriveArrangementStatus(optimisticArrangement, Date.now()),
        thread: optimisticArrangement.aiThread.map((message) => ({
          role: message.role,
          content: message.content,
        })),
        userInput: content,
        settings: aiSettings,
        relatedContext: buildRelatedContext(optimisticArrangement),
      });

      const assistantMessage: ArrangementAiThreadMessage = {
        role: "assistant",
        content: reply,
        timestamp: new Date(),
      };
      const finalArrangement = {
        ...optimisticArrangement,
        aiThread: [...optimisticArrangement.aiThread, assistantMessage],
        updatedAt: new Date(),
      };
      persistUpdatedArrangement(finalArrangement);
      setArrangements((current) =>
        current.map((item) => (item.id === chatArrangement.id ? finalArrangement : item))
      );
      setChatState({
        arrangementId: chatArrangement.id,
        messages: finalArrangement.aiThread,
        startedWithIntro: true,
      });
    } finally {
      setChatLoading(false);
    }
  };

  const closeArrangementChat = async () => {
    if (!chatArrangement || briefGenerating) {
      setChatState(null);
      return;
    }

    const arrangementToSummarize = chatArrangement;
    setChatState(null);

    const aiSettings = loadAiSettings();
    if (!hasUsableAiSettings(aiSettings) || arrangementToSummarize.aiThread.length === 0) {
      return;
    }

    setBriefGenerating(true);
    try {
      const aiBrief = await requestArrangementBrief({
        arrangement: arrangementToSummarize,
        derivedStatus: deriveArrangementStatus(arrangementToSummarize, Date.now()),
        thread: arrangementToSummarize.aiThread.map((message) => ({
          role: message.role,
          content: message.content,
        })),
        settings: aiSettings,
        relatedContext: buildRelatedContext(arrangementToSummarize),
      });
      const nextArrangement = {
        ...arrangementToSummarize,
        aiBrief,
        updatedAt: new Date(),
      };
      persistUpdatedArrangement(nextArrangement);
      setArrangements((current) =>
        current.map((item) =>
          item.id === arrangementToSummarize.id ? nextArrangement : item
        )
      );
    } finally {
      setBriefGenerating(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-bg">
      {archiveView === "main" ? (
        <>
          <header className="shrink-0 px-4 pb-3 pt-3">
            <div className="rounded-[26px] border border-border bg-surface px-4 pb-4 pt-4 shadow-soft">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[13px] leading-5 text-text-muted">
                    不是待办，而是你想经历的事
                  </p>
                  <h1 className="mt-1 text-[28px] font-semibold leading-8 text-text">
                    安排
                  </h1>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <ArchiveEntryCard
                  title={`我想要 (${wantItems.length})`}
                  description="没有时间，也可以先留住"
                  gradientClassName="from-[#E6F2FF] to-[#F3F9FF] dark:from-[#162B46] dark:to-[#102033]"
                  onClick={() => setArchiveView("want")}
                />
                <ArchiveEntryCard
                  title={`做完了 (${doneItems.length})`}
                  description="已经走过的，就轻轻收好"
                  gradientClassName="from-[#EAF8ED] to-[#F5FBF6] dark:from-[#173321] dark:to-[#102318]"
                  onClick={() => setArchiveView("done")}
                />
                <ArchiveEntryCard
                  title={`再说吧 (${laterItems.length})`}
                  description="先放一放，也没关系"
                  gradientClassName="from-[#F0F1F4] to-[#F7F8FA] dark:from-[#2A2D34] dark:to-[#1D2027]"
                  onClick={() => setArchiveView("later")}
                />
              </div>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-24">
            {heroItem ? (
              <section>
                <SectionHeader
                  title="今天"
                  description="最近的一件事，放在眼前就好"
                />
                <HeroArrangementCard
                  arrangement={heroItem.item}
                  onDone={() => moveToDone(heroItem.item)}
                  onLater={() => moveToLater(heroItem.item)}
                  onEdit={() => openEditForm(heroItem.item)}
                  onOpenDetail={() => setDetailArrangementId(heroItem.item.id)}
                />
              </section>
            ) : (
              <section>
                <SectionHeader title="今天" description="今天没有一定要赶的事" />
                <div className="rounded-[24px] border border-border bg-surface px-5 py-5 text-sm leading-6 text-text-muted shadow-soft">
                  今天这一页是松的。你可以去做想做的，也可以只是先把之后的事放在这里。
                </div>
              </section>
            )}

            {todaySecondaryItems.length > 0 && (
              <section className="mt-5">
                <div className="space-y-3">
                  {todaySecondaryItems.map((entry) => (
                    <ArrangementSmallCard
                      key={entry.item.id}
                      arrangement={entry.item}
                      onDone={() => moveToDone(entry.item)}
                      onLater={() => moveToLater(entry.item)}
                      onEdit={() => openEditForm(entry.item)}
                      onOpenDetail={() => setDetailArrangementId(entry.item.id)}
                    />
                  ))}
                </div>
              </section>
            )}

            <section className="mt-6 space-y-4">
              <CollapsibleArrangementGroup
                title={`明天 (${tomorrowItems.length})`}
                collapsed={collapsedGroups.tomorrow}
                onToggle={() =>
                  setCollapsedGroups((current) => ({
                    ...current,
                    tomorrow: !current.tomorrow,
                  }))
                }
                items={tomorrowItems.map((entry) => entry.item)}
                onDone={moveToDone}
                onLater={moveToLater}
                onEdit={openEditForm}
                onOpenDetail={(arrangement) => setDetailArrangementId(arrangement.id)}
              />
              <CollapsibleArrangementGroup
                title={`后天 (${dayAfterTomorrowItems.length})`}
                collapsed={collapsedGroups.dayAfterTomorrow}
                onToggle={() =>
                  setCollapsedGroups((current) => ({
                    ...current,
                    dayAfterTomorrow: !current.dayAfterTomorrow,
                  }))
                }
                items={dayAfterTomorrowItems.map((entry) => entry.item)}
                onDone={moveToDone}
                onLater={moveToLater}
                onEdit={openEditForm}
                onOpenDetail={(arrangement) => setDetailArrangementId(arrangement.id)}
              />
              <CollapsibleArrangementGroup
                title={`未来 (${futureItems.length})`}
                collapsed={collapsedGroups.future}
                onToggle={() =>
                  setCollapsedGroups((current) => ({
                    ...current,
                    future: !current.future,
                  }))
                }
                items={futureItems.map((entry) => entry.item)}
                onDone={moveToDone}
                onLater={moveToLater}
                onEdit={openEditForm}
                onOpenDetail={(arrangement) => setDetailArrangementId(arrangement.id)}
                showFullDate
              />
            </section>
          </main>

          <button
            type="button"
            className="absolute bottom-[82px] right-5 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-[34px] leading-none text-on-primary shadow-[0_14px_26px_rgba(9,184,62,0.28)] transition active:scale-[0.96]"
            onClick={createTimedArrangement}
            aria-label="创建安排"
          >
            +
          </button>
        </>
      ) : (
        <ArchiveListScreen
          view={archiveView}
          items={visibleArchiveMeta.map((entry) => entry.item)}
          encouragement={encouragement}
          onBack={() => setArchiveView("main")}
          onDone={(arrangement) => moveToDone(arrangement, archiveView === "later")}
          onEdit={openEditForm}
          onReschedule={(arrangement) => setRescheduleTargetId(arrangement.id)}
          onOpenDetail={(arrangement) => setDetailArrangementId(arrangement.id)}
        />
      )}

      {(formState || closingFormState) && (
        <ArrangementFormSheet
          formState={formState ?? closingFormState!}
          entering={Boolean(formState)}
          onChange={setFormState}
          onClose={closeForm}
          onSubmit={submitForm}
        />
      )}

      {rescheduleTargetId && (
        <RescheduleSheet
          arrangement={arrangements.find((item) => item.id === rescheduleTargetId) ?? null}
          onClose={closeReschedule}
          onSubmit={submitReschedule}
        />
      )}

      {detailArrangement && (
        <ArrangementDetailSheet
          arrangement={detailArrangement}
          allArrangements={arrangements}
          onClose={() => setDetailArrangementId(null)}
          onDelete={() => deleteArrangement(detailArrangement.id)}
          onOpenRecordSource={onOpenRecordSource}
          onOpenRelatedArrangement={(arrangementId) => setDetailArrangementId(arrangementId)}
          onOpenRelationshipPicker={(arrangementId) =>
            setRelationshipPickerState({ arrangementId })
          }
          onOpenMergePicker={(arrangementId) => setMergePickerState({ arrangementId })}
          onDisconnectRelatedArrangement={(targetId) =>
            disconnectArrangements(detailArrangement.id, targetId)
          }
          sourceRefsExpanded={sourceRefsExpanded}
          onToggleSourceRefs={() => setSourceRefsExpanded((current) => !current)}
          onRemoveSourceRef={(recordUid) => removeSourceRef(detailArrangement.id, recordUid)}
          onSplitSourceRef={(sourceRef) =>
            splitSourceRefIntoArrangement(detailArrangement.id, sourceRef)
          }
          onOpenChat={openArrangementChat}
          onOpenArrangement={onOpenArrangement}
        />
      )}

      {chatArrangement && (
        <ArrangementChatScreen
          arrangement={chatArrangement}
          onBack={closeArrangementChat}
          onSubmit={submitArrangementChat}
          loading={chatLoading}
          closing={briefGenerating}
        />
      )}

      {relationshipPickerArrangement && (
        <ArrangementRelationshipPicker
          arrangement={relationshipPickerArrangement}
          allArrangements={arrangements}
          onClose={() => setRelationshipPickerState(null)}
          onSelect={(targetId) => {
            connectArrangements(relationshipPickerArrangement.id, targetId);
            setRelationshipPickerState(null);
          }}
        />
      )}

      {mergePickerArrangement && (
        <ArrangementMergePicker
          arrangement={mergePickerArrangement}
          allArrangements={arrangements}
          onClose={() => setMergePickerState(null)}
          onSelect={(targetId) => mergeIntoArrangement(mergePickerArrangement.id, targetId)}
        />
      )}

      {relationshipSuggestion && (
        <RelationshipSuggestionToast
          arrangement={arrangements.find((item) => item.id === relationshipSuggestion.arrangementId) ?? null}
          target={arrangements.find((item) => item.id === relationshipSuggestion.targetId) ?? null}
          onConfirm={() => {
            connectArrangements(
              relationshipSuggestion.arrangementId,
              relationshipSuggestion.targetId
            );
            setRelationshipSuggestion(null);
          }}
          onDismiss={() => setRelationshipSuggestion(null)}
        />
      )}
    </div>
  );
}

function ArchiveEntryCard({
  title,
  description,
  gradientClassName,
  onClick,
}: {
  title: string;
  description: string;
  gradientClassName: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-[20px] bg-gradient-to-br px-3 pb-3 pt-3 text-left shadow-soft transition active:scale-[0.98]",
        gradientClassName
      )}
    >
      <p className="text-[14px] font-semibold leading-5 text-text">{title}</p>
      <p className="mt-1 text-[11px] leading-4 text-text-tertiary">{description}</p>
    </button>
  );
}

function SectionHeader({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mb-3 flex items-end justify-between">
      <div>
        <h2 className="text-[18px] font-semibold leading-6 text-text">{title}</h2>
        <p className="mt-0.5 text-[12px] leading-4 text-text-tertiary">{description}</p>
      </div>
    </div>
  );
}

function HeroArrangementCard({
  arrangement,
  onDone,
  onLater,
  onEdit,
  onOpenDetail,
}: {
  arrangement: ArrangementItem;
  onDone: () => void;
  onLater: () => void;
  onEdit: () => void;
  onOpenDetail: () => void;
}) {
  return (
    <LongPressable onLongPress={onEdit}>
      <button
        type="button"
        onClick={onOpenDetail}
        className="w-full overflow-hidden rounded-[30px] border border-border bg-surface px-5 pb-5 pt-5 text-left shadow-lift transition active:scale-[0.99]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] leading-5 text-text-tertiary">
              {formatArrangementTime(arrangement.time, true)}
            </p>
            <h3 className="mt-1 text-[24px] font-semibold leading-8 text-text">
              {arrangement.title}
            </h3>
          </div>
          <TypePill type={arrangement.type} />
        </div>

        {arrangement.relatedPeople.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {arrangement.relatedPeople.map((person) => (
              <SoftPersonChip key={`${arrangement.id}-${person.label}`} person={person} />
            ))}
          </div>
        )}

        {arrangement.note && (
          <p className="mt-4 rounded-[18px] bg-surface-subtle px-4 py-3 text-[14px] leading-6 text-text-muted">
            {arrangement.note}
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <SoftActionButton label="做完了" tone="done" onClick={onDone} />
          <SoftActionButton label="再说吧" tone="later" onClick={onLater} />
        </div>
      </button>
    </LongPressable>
  );
}

function ArrangementSmallCard({
  arrangement,
  onDone,
  onLater,
  onEdit,
  onOpenDetail,
}: {
  arrangement: ArrangementItem;
  onDone: () => void;
  onLater: () => void;
  onEdit: () => void;
  onOpenDetail: () => void;
}) {
  return (
    <SwipeableArrangementCard
      arrangement={arrangement}
      onDone={onDone}
      onLater={onLater}
      onLongPress={onEdit}
      onOpenDetail={onOpenDetail}
    />
  );
}

function CollapsibleArrangementGroup({
  title,
  collapsed,
  onToggle,
  items,
  onDone,
  onLater,
  onEdit,
  onOpenDetail,
  showFullDate = false,
}: {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  items: ArrangementItem[];
  onDone: (arrangement: ArrangementItem) => void;
  onLater: (arrangement: ArrangementItem) => void;
  onEdit: (arrangement: ArrangementItem) => void;
  onOpenDetail: (arrangement: ArrangementItem) => void;
  showFullDate?: boolean;
}) {
  return (
    <section className="rounded-[24px] bg-surface px-4 py-3 shadow-soft">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={onToggle}
      >
        <div>
          <h3 className="text-[16px] font-semibold leading-6 text-text">{title}</h3>
          <p className="text-[12px] leading-4 text-text-tertiary">
            {items.length === 0 ? "这里暂时是空的" : "左滑可以把事情轻轻放下或收好"}
          </p>
        </div>
        <span
          className={cn(
            "text-text-tertiary transition",
            collapsed ? "" : "rotate-180"
          )}
        >
          ˅
        </span>
      </button>

      {!collapsed && items.length > 0 && (
        <div className="mt-3 space-y-3">
          {items.map((arrangement) => (
            <SwipeableArrangementCard
              key={arrangement.id}
              arrangement={arrangement}
              onDone={() => onDone(arrangement)}
              onLater={() => onLater(arrangement)}
              onLongPress={() => onEdit(arrangement)}
              onOpenDetail={() => onOpenDetail(arrangement)}
              showFullDate={showFullDate}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ArchiveListScreen({
  view,
  items,
  encouragement,
  onBack,
  onDone,
  onEdit,
  onReschedule,
  onOpenDetail,
}: {
  view: Exclude<ArchiveView, "main">;
  items: ArrangementItem[];
  encouragement: { arrangementId: string; text: string } | null;
  onBack: () => void;
  onDone: (arrangement: ArrangementItem) => void;
  onEdit: (arrangement: ArrangementItem) => void;
  onReschedule: (arrangement: ArrangementItem) => void;
  onOpenDetail: (arrangement: ArrangementItem) => void;
}) {
  const meta = archiveCardMeta[view];

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center border-b border-border-light bg-bg px-2">
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full text-text-muted transition active:scale-[0.96]"
          onClick={onBack}
          aria-label="返回"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="ml-1 truncate text-[17px] font-semibold leading-5 text-text">
          {meta.title}
        </h1>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">
        <div
          className={cn(
            "rounded-[24px] bg-gradient-to-br px-4 py-4 shadow-soft",
            meta.tintClassName
          )}
        >
          <p className="text-[22px] font-semibold leading-7">{meta.title}</p>
          <p className="mt-1 text-[13px] leading-5 text-text-tertiary">
            {view === "want" && "没有时间的愿望，也值得被留住。"}
            {view === "done" && "做完的事情会慢慢沉淀成你的轨迹。"}
            {view === "later" && "先放一放，不是失败，只是还没轮到。"}
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {items.length === 0 ? (
            <div className="rounded-[24px] bg-surface px-5 py-8 text-center text-sm leading-6 text-text-muted">
              这里暂时还没有内容。
            </div>
          ) : (
            items.map((arrangement) => (
              <div
                key={arrangement.id}
                className="rounded-[24px] border border-border bg-surface px-4 py-4 shadow-soft"
              >
                <LongPressable onLongPress={() => onEdit(arrangement)}>
                  <button
                    type="button"
                    onClick={() => onOpenDetail(arrangement)}
                    className="w-full text-left"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[12px] leading-5 text-text-tertiary">
                          {arrangement.time
                            ? formatArrangementTime(arrangement.time, true)
                            : "没有固定时间"}
                        </p>
                        <h3 className="mt-1 text-[18px] font-semibold leading-6 text-text">
                          {arrangement.title}
                        </h3>
                      </div>
                      <TypePill type={arrangement.type} />
                    </div>

                    {arrangement.relatedPeople.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {arrangement.relatedPeople.map((person) => (
                          <SoftPersonChip
                            key={`${arrangement.id}-${person.label}`}
                            person={person}
                          />
                        ))}
                      </div>
                    )}

                    {arrangement.note && (
                      <p className="mt-3 text-[14px] leading-6 text-text-muted">
                        {arrangement.note}
                      </p>
                    )}
                  </button>
                </LongPressable>

                {encouragement?.arrangementId === arrangement.id && (
                  <p className="mt-3 text-[13px] leading-5 text-[#7B8A79]">
                    {encouragement.text}
                  </p>
                )}

                <div className="mt-4 flex gap-2">
                  {view !== "done" && (
                    <>
                      <button
                        type="button"
                        onClick={() => onReschedule(arrangement)}
                        className={cn(
                          "rounded-full px-3 py-2 text-[13px] leading-5 transition active:scale-[0.97]",
                          meta.buttonClassName
                        )}
                      >
                        移入日程
                      </button>
                      <button
                        type="button"
                        onClick={() => onDone(arrangement)}
                        className="rounded-full bg-[#EEF4EF] px-3 py-2 text-[13px] leading-5 text-[#557E5F] transition active:scale-[0.97] dark:bg-[#203A27] dark:text-[#A7DDB0]"
                      >
                        做完了
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function ArrangementFormSheet({
  formState,
  entering,
  onChange,
  onClose,
  onSubmit,
}: {
  formState: FormState;
  entering: boolean;
  onChange: React.Dispatch<React.SetStateAction<FormState | null>>;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        className={cn(
          "absolute inset-0 transition-opacity duration-200",
          entering ? "bg-overlay-light opacity-100" : "bg-overlay-light opacity-0"
        )}
        onClick={onClose}
        aria-label="关闭"
      />
      <div
        className={cn(
          "relative max-h-[88%] overflow-hidden rounded-t-[28px] bg-surface shadow-[0_-10px_40px_rgba(0,0,0,0.16)] transition-[transform,opacity] duration-[220ms]",
          entering
            ? "translate-y-0 opacity-100 ease-[cubic-bezier(0.2,0.9,0.2,1.02)]"
            : "translate-y-6 opacity-0 ease-in"
        )}
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <div>
            <h2 className="text-[19px] font-semibold leading-6 text-text">
              {formState.mode === "create" ? "创建安排" : "编辑安排"}
            </h2>
            <p className="mt-1 text-[12px] leading-4 text-text-tertiary">
              长按卡片也可以随时回来改
            </p>
          </div>
          <button
            type="button"
            className="rounded-full px-3 py-1.5 text-sm font-medium text-primary transition active:scale-[0.96]"
            onClick={onClose}
          >
            关闭
          </button>
        </div>

        <div className="max-h-[68vh] overflow-y-auto px-4 pb-24 overscroll-contain">
          <div className="mt-1 inline-flex rounded-full bg-surface-subtle p-1">
            <SegmentButton
              active={formState.kind === "timed"}
              label="有时间的安排"
              onClick={() =>
                onChange((current) =>
                  current
                    ? { ...current, kind: "timed" }
                    : current
                )
              }
            />
            <SegmentButton
              active={formState.kind === "want"}
              label="我想要"
              onClick={() =>
                onChange((current) =>
                  current
                    ? { ...current, kind: "want" }
                    : current
                )
              }
            />
          </div>

          <div className="mt-4 space-y-4">
            <FieldBlock label="标题">
              <input
                value={formState.title}
                onChange={(event) =>
                  onChange((current) =>
                    current ? { ...current, title: event.target.value } : current
                  )
                }
                placeholder="比如：给自己买束花"
                className="h-12 w-full rounded-[18px] border border-border bg-input-bg px-4 text-[15px] text-text placeholder:text-text-disabled"
              />
            </FieldBlock>

            {formState.kind === "timed" && (
              <FieldBlock label="时间">
                <WheelDateTimePicker
                  value={formState.pickerValue}
                  onChange={(value) =>
                    onChange((current) =>
                      current ? { ...current, pickerValue: value } : current
                    )
                  }
                />
              </FieldBlock>
            )}

            <FieldBlock label="事务类型">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(arrangementTypeMeta) as ArrangementType[]).map((type) => {
                  const meta = arrangementTypeMeta[type];
                  const active = formState.type === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() =>
                        onChange((current) =>
                          current ? { ...current, type } : current
                        )
                      }
                      className={cn(
                        "flex items-center rounded-[18px] border px-4 py-3 text-left transition active:scale-[0.98]",
                        active
                          ? "border-primary bg-primary-soft"
                          : "border-border bg-surface"
                      )}
                    >
                      <span className={cn("mr-2 h-2.5 w-2.5 rounded-full", meta.dotClassName)} />
                      <span className="text-[14px] leading-5 text-text">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </FieldBlock>

            <FieldBlock label="相关的人">
              <input
                value={formState.relatedPeopleInput}
                onChange={(event) =>
                  onChange((current) =>
                    current
                      ? { ...current, relatedPeopleInput: event.target.value }
                      : current
                  )
                }
                placeholder="可填 名称@用户ID，用逗号分隔"
                className="h-12 w-full rounded-[18px] border border-border bg-input-bg px-4 text-[15px] text-text placeholder:text-text-disabled"
              />
              <p className="mt-2 text-[12px] leading-4 text-text-tertiary">
                例如：妈妈，小李@user_xiaoli，朋友@friend_1024
              </p>
            </FieldBlock>

            <FieldBlock label="备注">
              <div className="relative">
                <textarea
                  value={formState.note}
                  onChange={(event) =>
                    onChange((current) =>
                      current ? { ...current, note: event.target.value } : current
                    )
                  }
                  placeholder="把想记住的语境留在这里"
                  className="min-h-[122px] w-full rounded-[22px] border border-border bg-input-bg px-4 pb-12 pt-3 text-[15px] leading-6 text-text placeholder:text-text-disabled resize-none"
                />
                <button
                  type="button"
                  className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-text-muted transition active:scale-[0.96]"
                  onClick={() => window.alert("语音识别即将上线")}
                  aria-label="语音识别即将上线"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 1 0 6 0V6a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <path d="M12 19v3" />
                  </svg>
                </button>
              </div>
            </FieldBlock>
          </div>
        </div>

        <div className="sticky bottom-0 border-t border-border-light bg-surface px-4 pb-5 pt-3">
          <button
            type="button"
            onClick={onSubmit}
            disabled={!formState.title.trim()}
            className="h-12 w-full rounded-full bg-primary text-[15px] font-medium text-on-primary transition disabled:opacity-40 active:scale-[0.98]"
          >
            存好它
          </button>
        </div>
      </div>
    </div>
  );
}

function RescheduleSheet({
  arrangement,
  onClose,
  onSubmit,
}: {
  arrangement: ArrangementItem | null;
  onClose: () => void;
  onSubmit: (value: PickerValue) => void;
}) {
  const [value, setValue] = React.useState<PickerValue>(() =>
    dateToPickerValue(arrangement?.time ?? makeSafeDefaultDate())
  );

  React.useEffect(() => {
    if (!arrangement?.time) return;
    setValue(dateToPickerValue(arrangement.time));
  }, [arrangement]);

  if (!arrangement) return null;

  return (
    <div className="absolute inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-overlay-light"
        onClick={onClose}
        aria-label="关闭"
      />
      <div className="relative rounded-t-[28px] bg-surface px-4 pb-5 pt-4 shadow-[0_-10px_40px_rgba(0,0,0,0.16)]">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[18px] font-semibold leading-6 text-text">移入日程</h2>
            <p className="mt-1 text-[13px] leading-5 text-text-tertiary">
              给它一个合适的时间，它就会回到主列表里。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-sm font-medium text-primary transition active:scale-[0.96]"
          >
            关闭
          </button>
        </div>

        <div className="mt-4">
          <WheelDateTimePicker value={value} onChange={setValue} />
        </div>

        <button
          type="button"
          onClick={() => onSubmit(value)}
          className="mt-4 h-12 w-full rounded-full bg-primary text-[15px] font-medium text-on-primary transition active:scale-[0.98]"
        >
          放回日程里
        </button>
      </div>
    </div>
  );
}

function ArrangementDetailSheet({
  arrangement,
  allArrangements,
  onClose,
  onDelete,
  onOpenRecordSource,
  onOpenRelatedArrangement,
  onOpenRelationshipPicker,
  onOpenMergePicker,
  onDisconnectRelatedArrangement,
  sourceRefsExpanded,
  onToggleSourceRefs,
  onRemoveSourceRef,
  onSplitSourceRef,
  onOpenChat,
}: {
  arrangement: ArrangementItem;
  allArrangements: ArrangementItem[];
  onClose: () => void;
  onDelete: () => void;
  onOpenRecordSource?: (recordUid: string) => void;
  onOpenRelatedArrangement: (arrangementId: string) => void;
  onOpenRelationshipPicker: (arrangementId: string) => void;
  onOpenMergePicker: (arrangementId: string) => void;
  onDisconnectRelatedArrangement: (arrangementId: string) => void;
  sourceRefsExpanded: boolean;
  onToggleSourceRefs: () => void;
  onRemoveSourceRef: (recordUid: string) => void;
  onSplitSourceRef: (sourceRef: ArrangementSourceRecordRef) => void;
  onOpenChat: (arrangement: ArrangementItem) => void;
  onOpenArrangement?: (arrangementId: string) => void;
}) {
  const relatedItems = arrangement.relatedArrangements
    .map((id) => allArrangements.find((item) => item.id === id) ?? null)
    .filter((item): item is ArrangementItem => Boolean(item));
  const visibleSourceRefs = sourceRefsExpanded
    ? arrangement.sourceRefs
    : arrangement.sourceRefs.slice(0, 1);
  const hiddenSourceRefCount = Math.max(0, arrangement.sourceRefs.length - visibleSourceRefs.length);

  return (
    <div className="absolute inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-overlay-light"
        onClick={onClose}
        aria-label="关闭"
      />
      <div className="relative max-h-[84%] overflow-hidden rounded-t-[28px] bg-surface shadow-[0_-10px_40px_rgba(0,0,0,0.16)]">
        <div className="flex items-center justify-between border-b border-border-light px-4 pb-3 pt-4">
          <div>
            <p className="text-[12px] leading-4 text-text-tertiary">安排详情</p>
            <h2 className="mt-1 text-[18px] font-semibold leading-6 text-text">
              {arrangement.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-sm font-medium text-primary transition active:scale-[0.96]"
          >
            关闭
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto px-4 pb-6 pt-4">
          <div className="rounded-[24px] border border-border bg-surface-subtle px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] leading-5 text-text-tertiary">
                  {arrangement.time
                    ? formatArrangementDetailTime(arrangement.time)
                    : "没有固定时间"}
                </p>
                <h3 className="mt-1 text-[20px] font-semibold leading-7 text-text">
                  {arrangement.title}
                </h3>
              </div>
              <TypePill type={arrangement.type} />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {arrangement.relatedPeople.map((person) => (
                <SoftPersonChip key={`${arrangement.id}-${person.label}`} person={person} />
              ))}
              <SourceBadge source={arrangement.source} />
            </div>

            {arrangement.note && (
              <div className="mt-4">
                <p className="text-[12px] leading-4 text-text-tertiary">备注</p>
                <p className="mt-1 text-[14px] leading-6 text-text-muted">
                  {arrangement.note}
                </p>
              </div>
            )}

            {arrangement.aiBrief && (
              <div className="mt-4 rounded-[18px] bg-surface px-3.5 py-3">
                <p className="text-[12px] leading-4 text-text-tertiary">
                  阿森眼里的这件事
                </p>
                <p className="mt-1 text-[13px] leading-6 text-text-muted">
                  {arrangement.aiBrief}
                </p>
              </div>
            )}
          </div>

          {arrangement.sourceRefs.length > 0 && (
            <section className="mt-4">
              <SectionHeader
                title="来自快记"
                description="这件事被提起和推进的片段"
              />
              <div className="space-y-3">
                {visibleSourceRefs.map((sourceRef) => {
                  const canOpenSource =
                    sourceRef.sourceKind !== "merged_arrangement" && Boolean(onOpenRecordSource);
                  const content = (
                    <>
                      <p className="text-[11px] leading-4 text-text-tertiary">
                        {formatSourceRefTime(sourceRef.sendAt)}
                      </p>
                      <p className="mt-2 text-[14px] leading-6 text-text">
                        {sourceRef.text}
                      </p>
                      <div className="mt-3 inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] leading-4 text-text-tertiary">
                        <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-primary/60" />
                        {sourceRef.sourceLabel ??
                          (sourceRef.sourceKind === "merged_arrangement"
                            ? "来自合并安排"
                            : "发给自己")}
                      </div>
                    </>
                  );

                  return (
                    <div
                      key={`${arrangement.id}-${sourceRef.recordUid}`}
                      className="rounded-[22px] border border-border bg-surface px-4 py-4 shadow-soft"
                    >
                      {canOpenSource ? (
                        <button
                          type="button"
                          onClick={() => onOpenRecordSource?.(sourceRef.recordUid)}
                          className="w-full text-left transition active:scale-[0.99]"
                        >
                          {content}
                        </button>
                      ) : (
                        <div>{content}</div>
                      )}

                      <div className="mt-3 flex items-center justify-end gap-2">
                        {sourceRef.splitSnapshot && (
                          <button
                            type="button"
                            onClick={() => onSplitSourceRef(sourceRef)}
                            className="rounded-full bg-surface-subtle px-3 py-1.5 text-[12px] leading-4 text-primary transition active:scale-[0.98]"
                          >
                            拆开
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveSourceRef(sourceRef.recordUid)}
                          className="rounded-full bg-surface-subtle px-3 py-1.5 text-[12px] leading-4 text-text-tertiary transition active:scale-[0.98]"
                        >
                          删除来源
                        </button>
                      </div>
                    </div>
                  );
                })}
                {arrangement.sourceRefs.length > 1 && (
                  <button
                    type="button"
                    onClick={onToggleSourceRefs}
                    className="text-[13px] leading-5 text-text-tertiary transition active:scale-[0.98]"
                  >
                    {sourceRefsExpanded ? "收起来源" : `展开其余 ${hiddenSourceRefCount} 条`}
                  </button>
                )}
              </div>
            </section>
          )}

          <section className="mt-4">
            <SectionHeader
              title="相关安排"
              description="把属于同一条线索的片段放在一起"
            />
            {relatedItems.length > 0 ? (
              <div className="space-y-3">
                {relatedItems.map((item) => (
                  <div
                    key={`${arrangement.id}-${item.id}`}
                    className="flex items-center gap-3 rounded-[20px] border border-border bg-surface px-4 py-3 shadow-soft"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenRelatedArrangement(item.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-[12px] leading-4 text-text-tertiary">
                        {item.time ? formatArrangementDetailTime(item.time) : "暂无时间"} · {formatDerivedStatusLabel(deriveArrangementStatus(item, Date.now()))}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[14px] leading-6 text-text">
                        {item.title}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDisconnectRelatedArrangement(item.id)}
                      className="rounded-full bg-surface-subtle px-2.5 py-1 text-[12px] leading-4 text-text-tertiary transition active:scale-[0.98]"
                    >
                      取消
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => onOpenRelationshipPicker(arrangement.id)}
                  className="text-[13px] leading-5 text-text-tertiary transition active:scale-[0.98]"
                >
                  关联更多安排
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenRelationshipPicker(arrangement.id)}
                className="text-[13px] leading-5 text-text-tertiary transition active:scale-[0.98]"
              >
                关联已有安排
              </button>
            )}
          </section>

          <section className="mt-4">
            <button
              type="button"
              onClick={() => onOpenChat(arrangement)}
              className="inline-flex items-center gap-2 text-[13px] leading-5 text-text-tertiary transition active:scale-[0.98]"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-subtle text-text-tertiary">
                ···
              </span>
              <span>{arrangement.aiBrief ? "继续和阿森聊" : "和阿森聊聊这件事"}</span>
            </button>
          </section>

          <section className="mt-4">
            <button
              type="button"
              onClick={() => onOpenMergePicker(arrangement.id)}
              className="inline-flex items-center gap-2 text-[13px] leading-5 text-text-tertiary transition active:scale-[0.98]"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface-subtle text-text-tertiary">
                合
              </span>
              <span>合并到已有安排</span>
            </button>
          </section>

          <section className="mt-5 border-t border-border-light pt-4">
            <button
              type="button"
              onClick={onDelete}
              className="text-[13px] leading-5 text-[#B25555] transition active:scale-[0.98]"
            >
              删除这件事
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

function ArrangementChatScreen({
  arrangement,
  onBack,
  onSubmit,
  loading,
  closing,
}: {
  arrangement: ArrangementItem;
  onBack: () => void;
  onSubmit: (content: string) => void;
  loading: boolean;
  closing: boolean;
}) {
  const records = arrangement.aiThread.map<RecordLikeMessage>((message, index) => ({
    uid: `${arrangement.id}-chat-${index}-${message.timestamp.getTime()}`,
    text_content: message.content,
    send_at: message.timestamp.getTime(),
    create_at: message.timestamp.getTime(),
    update_at: message.timestamp.getTime(),
    role: message.role,
  }));

  return (
    <div className="absolute inset-0 z-[70] flex h-full flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center border-b border-border-light bg-bg px-2">
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full text-text-muted transition hover:bg-hover-overlay active:scale-[0.96]"
          onClick={onBack}
          aria-label="返回"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="ml-1 min-w-0">
          <p className="text-[11px] leading-3 text-text-tertiary">和阿森聊聊这件事</p>
          <h1 className="mt-0.5 truncate text-[17px] font-medium leading-5 text-text">
            {arrangement.title}
          </h1>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="space-y-2">
          {records.map((message) =>
            message.role === "assistant" ? (
              <div key={message.uid} className="flex items-start gap-2.5">
                <div className="mt-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-on-primary">
                  阿
                </div>
                <div className="min-w-0 max-w-[82%]">
                  <p className="mb-1 px-1 text-[11px] leading-4 text-text-tertiary">
                    阿森
                  </p>
                  <div className="max-w-full rounded-[14px] rounded-tl-[4px] bg-surface px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                    <p className="whitespace-pre-wrap break-words text-[14px] leading-[1.55] text-text [overflow-wrap:anywhere]">
                      {message.text_content}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <ChatBubble
                key={message.uid}
                textContent={message.text_content}
                disableAnimation
                variant="primary"
              />
            )
          )}
          {(loading || closing) && (
            <div className="flex items-start gap-2.5">
              <div className="mt-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-on-primary">
                阿
              </div>
              <div className="min-w-0 max-w-[82%]">
                <p className="mb-1 px-1 text-[11px] leading-4 text-text-tertiary">
                  阿森
                </p>
                <div className="rounded-[14px] rounded-tl-[4px] bg-surface px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <p className="text-[13px] leading-5 text-text-tertiary">
                    {closing ? "整理这件事..." : "我在想想这件事。"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ChatInput
        onSubmit={onSubmit}
        onVoiceSubmit={() => undefined}
      />
    </div>
  );
}

function ArrangementRelationshipPicker({
  arrangement,
  allArrangements,
  onClose,
  onSelect,
}: {
  arrangement: ArrangementItem;
  allArrangements: ArrangementItem[];
  onClose: () => void;
  onSelect: (targetId: string) => void;
}) {
  const candidates = allArrangements.filter(
    (item) =>
      item.id !== arrangement.id && !arrangement.relatedArrangements.includes(item.id)
  );

  return (
    <div className="absolute inset-0 z-[72] flex flex-col justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-overlay-light"
        onClick={onClose}
        aria-label="关闭"
      />
      <div className="relative max-h-[74%] overflow-hidden rounded-t-[28px] bg-surface shadow-[0_-10px_40px_rgba(0,0,0,0.16)]">
        <div className="flex items-center justify-between border-b border-border-light px-4 pb-3 pt-4">
          <div>
            <p className="text-[12px] leading-4 text-text-tertiary">选择安排</p>
            <h2 className="mt-1 text-[18px] font-semibold leading-6 text-text">
              关联到这件事
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-sm font-medium text-primary transition active:scale-[0.96]"
          >
            关闭
          </button>
        </div>
        <div className="max-h-[56vh] overflow-y-auto px-4 py-4">
          {candidates.length === 0 ? (
            <p className="rounded-[20px] bg-surface-subtle px-4 py-4 text-[14px] leading-6 text-text-tertiary">
              没有更多可关联的安排了。
            </p>
          ) : (
            <div className="space-y-3">
              {candidates.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="w-full rounded-[20px] border border-border bg-surface px-4 py-4 text-left shadow-soft transition active:scale-[0.99]"
                >
                  <p className="text-[12px] leading-4 text-text-tertiary">
                    {item.time ? formatArrangementDetailTime(item.time) : "暂无时间"} · {formatDerivedStatusLabel(deriveArrangementStatus(item, Date.now()))}
                  </p>
                  <p className="mt-1 text-[15px] leading-6 text-text">{item.title}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ArrangementMergePicker({
  arrangement,
  allArrangements,
  onClose,
  onSelect,
}: {
  arrangement: ArrangementItem;
  allArrangements: ArrangementItem[];
  onClose: () => void;
  onSelect: (targetId: string) => void;
}) {
  const candidates = allArrangements.filter((item) => item.id !== arrangement.id);

  return (
    <div className="absolute inset-0 z-[72] flex flex-col justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-overlay-light"
        onClick={onClose}
        aria-label="关闭"
      />
      <div className="relative max-h-[74%] overflow-hidden rounded-t-[28px] bg-surface shadow-[0_-10px_40px_rgba(0,0,0,0.16)]">
        <div className="flex items-center justify-between border-b border-border-light px-4 pb-3 pt-4">
          <div>
            <p className="text-[12px] leading-4 text-text-tertiary">选择目标安排</p>
            <h2 className="mt-1 text-[18px] font-semibold leading-6 text-text">
              把这件事合进去
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-sm font-medium text-primary transition active:scale-[0.96]"
          >
            关闭
          </button>
        </div>
        <div className="max-h-[56vh] overflow-y-auto px-4 py-4">
          <p className="mb-3 rounded-[18px] bg-surface-subtle px-4 py-3 text-[13px] leading-6 text-text-tertiary">
            合并后会保留目标安排，这件事的来源、备注和阿森简报会作为进展放进去。
          </p>
          {candidates.length === 0 ? (
            <p className="rounded-[20px] bg-surface-subtle px-4 py-4 text-[14px] leading-6 text-text-tertiary">
              还没有其他可合并的安排。
            </p>
          ) : (
            <div className="space-y-3">
              {candidates.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="w-full rounded-[20px] border border-border bg-surface px-4 py-4 text-left shadow-soft transition active:scale-[0.99]"
                >
                  <p className="text-[12px] leading-4 text-text-tertiary">
                    {item.time ? formatArrangementDetailTime(item.time) : "暂无时间"} 路 {formatDerivedStatusLabel(deriveArrangementStatus(item, Date.now()))}
                  </p>
                  <p className="mt-1 text-[15px] leading-6 text-text">{item.title}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RelationshipSuggestionToast({
  arrangement,
  target,
  onConfirm,
  onDismiss,
}: {
  arrangement: ArrangementItem | null;
  target: ArrangementItem | null;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  if (!arrangement || !target) return null;

  return (
    <div className="absolute bottom-[94px] left-4 right-4 z-[73] rounded-[22px] border border-border bg-surface px-4 py-4 shadow-[0_20px_40px_rgba(15,23,42,0.12)]">
      <p className="text-[14px] leading-6 text-text">
        这件事和「{target.title}」有关？
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="flex-1 rounded-full bg-surface-subtle px-4 py-2 text-[14px] leading-5 text-text-tertiary transition active:scale-[0.98]"
        >
          忽略
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="flex-1 rounded-full bg-primary px-4 py-2 text-[14px] font-medium leading-5 text-on-primary transition active:scale-[0.98]"
        >
          关联
        </button>
      </div>
    </div>
  );
}

function SegmentButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full px-4 py-2 text-[14px] leading-5 transition active:scale-[0.98]",
        active ? "bg-surface text-text shadow-[0_4px_12px_rgba(0,0,0,0.06)]" : "text-text-muted"
      )}
    >
      {label}
    </button>
  );
}

function FieldBlock({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="mb-2 text-[13px] font-medium leading-5 text-text-muted">{label}</p>
      {children}
    </div>
  );
}

function SwipeableArrangementCard({
  arrangement,
  onDone,
  onLater,
  onLongPress,
  onOpenDetail,
  showFullDate = false,
}: {
  arrangement: ArrangementItem;
  onDone: () => void;
  onLater: () => void;
  onLongPress: () => void;
  onOpenDetail: () => void;
  showFullDate?: boolean;
}) {
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = React.useRef<number | null>(null);
  const startXRef = React.useRef(0);
  const startTranslateRef = React.useRef(0);
  const draggingRef = React.useRef(false);
  const [translateX, setTranslateX] = React.useState(0);

  const maxReveal = 156;

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleStart = (clientX: number) => {
    startXRef.current = clientX;
    startTranslateRef.current = translateX;
    draggingRef.current = true;
    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      draggingRef.current = false;
      onLongPress();
    }, 500);
  };

  const handleMove = (clientX: number) => {
    if (!draggingRef.current) return;
    const delta = clientX - startXRef.current;
    if (Math.abs(delta) > 8) {
      clearLongPressTimer();
    }
    const nextTranslate = clamp(startTranslateRef.current + delta, -maxReveal, 0);
    setTranslateX(nextTranslate);
  };

  const handleEnd = () => {
    clearLongPressTimer();
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const width = cardRef.current?.offsetWidth ?? 1;
    const shouldOpen = Math.abs(translateX) >= width * 0.3;
    setTranslateX(shouldOpen ? -maxReveal : 0);
  };

  return (
    <div className="relative overflow-hidden rounded-[22px]">
      <div className="absolute inset-y-0 right-0 flex w-[156px] items-stretch gap-[1px] rounded-[22px] bg-[rgba(240,240,240,0.92)]">
        <SwipeActionButton
          label="做完了"
          tone="done"
          onClick={() => {
            setTranslateX(0);
            onDone();
          }}
        />
        <SwipeActionButton
          label="再说吧"
          tone="later"
          onClick={() => {
            setTranslateX(0);
            onLater();
          }}
        />
      </div>

      <div
        ref={cardRef}
        role="button"
        tabIndex={0}
        className="relative rounded-[22px] border border-border bg-surface px-4 py-4 shadow-soft transition-transform"
        style={{ transform: `translateX(${translateX}px)` }}
        onClick={() => {
          if (draggingRef.current || translateX !== 0) return;
          onOpenDetail();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpenDetail();
          }
        }}
        onTouchStart={(event) => handleStart(event.touches[0]?.clientX ?? 0)}
        onTouchMove={(event) => handleMove(event.touches[0]?.clientX ?? 0)}
        onTouchEnd={handleEnd}
        onTouchCancel={handleEnd}
        onMouseDown={(event) => handleStart(event.clientX)}
        onMouseMove={(event) => {
          if ((event.buttons & 1) === 1) {
            handleMove(event.clientX);
          }
        }}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] leading-5 text-text-tertiary">
              {formatArrangementTime(arrangement.time, showFullDate)}
            </p>
            <h3 className="mt-1 line-clamp-2 text-[17px] font-semibold leading-6 text-text">
              {arrangement.title}
            </h3>
          </div>
          <TypePill type={arrangement.type} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {arrangement.relatedPeople.map((person) => (
            <SoftPersonChip key={`${arrangement.id}-${person.label}`} person={person} />
          ))}
          <SourceBadge source={arrangement.source} />
        </div>

        {arrangement.note && (
          <p className="mt-3 line-clamp-2 text-[13px] leading-5 text-text-muted">
            {arrangement.note}
          </p>
        )}
      </div>
    </div>
  );
}

function SwipeActionButton({
  label,
  tone,
  onClick,
}: {
  label: string;
  tone: SwipeCardAction;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-1 items-center justify-center text-[14px] font-medium leading-5 transition active:scale-[0.97]",
        tone === "done"
          ? "bg-[#EAF7ED] text-[#4A8453] dark:bg-[#203A27] dark:text-[#A7DDB0]"
          : "bg-[#EEF0F4] text-[#707582] dark:bg-[#343844] dark:text-[#C1C6D2]"
      )}
    >
      {label}
    </button>
  );
}

function SoftActionButton({
  label,
  tone,
  onClick,
}: {
  label: string;
  tone: SwipeCardAction;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-12 rounded-full text-[15px] font-medium transition active:scale-[0.98]",
        tone === "done"
          ? "bg-[#EDF7EF] text-[#4C8555] dark:bg-[#203A27] dark:text-[#A7DDB0]"
          : "bg-[#F0F1F4] text-[#6E7482] dark:bg-[#343844] dark:text-[#C1C6D2]"
      )}
    >
      {label}
    </button>
  );
}

function TypePill({ type }: { type: ArrangementType }) {
  const meta = arrangementTypeMeta[type];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] leading-4",
        meta.softClassName
      )}
    >
      <span className={cn("mr-1.5 h-2 w-2 rounded-full", meta.dotClassName)} />
      {meta.label}
    </span>
  );
}

function SoftPersonChip({ person }: { person: ArrangementRelatedPerson }) {
  return (
    <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-[12px] leading-4 text-text-muted">
      {person.label}
    </span>
  );
}

function SourceBadge({ source }: { source: ArrangementItem["source"] }) {
  return (
    <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] leading-4 text-text-tertiary">
      {source === "ai" ? "AI识别" : "手动"}
    </span>
  );
}

function LongPressable({
  children,
  onLongPress,
}: {
  children: React.ReactNode;
  onLongPress: () => void;
}) {
  const timerRef = React.useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePressStart = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => onLongPress(), 500);
  };

  return (
    <div
      onTouchStart={handlePressStart}
      onTouchEnd={clearTimer}
      onTouchCancel={clearTimer}
      onMouseDown={handlePressStart}
      onMouseUp={clearTimer}
      onMouseLeave={clearTimer}
    >
      {children}
    </div>
  );
}

function WheelDateTimePicker({
  value,
  onChange,
}: {
  value: PickerValue;
  onChange: (value: PickerValue) => void;
}) {
  const years = React.useMemo(() => {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 5 }, (_, index) => currentYear - 1 + index);
  }, []);
  const months = React.useMemo(() => Array.from({ length: 12 }, (_, index) => index + 1), []);
  const days = React.useMemo(
    () => Array.from({ length: getDaysInMonth(value.year, value.month) }, (_, index) => index + 1),
    [value.month, value.year]
  );
  const hours = React.useMemo(() => Array.from({ length: 24 }, (_, index) => index), []);
  const minutes = React.useMemo(() => Array.from({ length: 60 }, (_, index) => index), []);

  React.useEffect(() => {
    const maxDay = getDaysInMonth(value.year, value.month);
    if (value.day > maxDay) {
      onChange({ ...value, day: maxDay });
    }
  }, [onChange, value]);

  return (
    <div className="relative rounded-[24px] border border-border bg-surface-subtle px-2 py-3">
      <div
        className="pointer-events-none absolute mx-2 h-10 rounded-[14px] bg-surface shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]"
        style={{
          top: `${pickerRowHeight * Math.floor(pickerVisibleRows / 2) + 12}px`,
          width: "calc(100% - 16px)",
        }}
      />
      <div className="relative grid grid-cols-5 gap-1">
        <WheelColumn
          values={years}
          selected={value.year}
          labelFormatter={(item) => `${item}`}
          onSelect={(year) => onChange({ ...value, year })}
        />
        <WheelColumn
          values={months}
          selected={value.month}
          labelFormatter={(item) => `${item}月`}
          onSelect={(month) => onChange({ ...value, month })}
        />
        <WheelColumn
          values={days}
          selected={value.day}
          labelFormatter={(item) => `${item}日`}
          onSelect={(day) => onChange({ ...value, day })}
        />
        <WheelColumn
          values={hours}
          selected={value.hour}
          labelFormatter={(item) => `${String(item).padStart(2, "0")}时`}
          onSelect={(hour) => onChange({ ...value, hour })}
        />
        <WheelColumn
          values={minutes}
          selected={value.minute}
          labelFormatter={(item) => `${String(item).padStart(2, "0")}分`}
          onSelect={(minute) => onChange({ ...value, minute })}
        />
      </div>
    </div>
  );
}

function WheelColumn<T extends number>({
  values,
  selected,
  labelFormatter,
  onSelect,
}: {
  values: T[];
  selected: T;
  labelFormatter: (item: T) => string;
  onSelect: (value: T) => void;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const index = values.findIndex((item) => item === selected);
    if (index < 0 || !containerRef.current) return;
    containerRef.current.scrollTo({
      top: index * pickerRowHeight,
      behavior: "auto",
    });
  }, [selected, values]);

  const snapToNearest = React.useCallback(() => {
    if (!containerRef.current) return;
    const index = Math.round(containerRef.current.scrollTop / pickerRowHeight);
    const safeIndex = clamp(index, 0, values.length - 1);
    containerRef.current.scrollTo({
      top: safeIndex * pickerRowHeight,
      behavior: "smooth",
    });
    onSelect(values[safeIndex]);
  }, [onSelect, values]);

  return (
    <div
      ref={containerRef}
      className="h-[200px] overflow-y-auto overscroll-contain touch-pan-y scroll-smooth [scroll-snap-type:y_mandatory] [scrollbar-width:none]"
      onScroll={() => {
        if (scrollTimerRef.current !== null) {
          window.clearTimeout(scrollTimerRef.current);
        }
        scrollTimerRef.current = window.setTimeout(snapToNearest, 80);
      }}
    >
      <div style={{ paddingTop: `${pickerRowHeight * 2}px`, paddingBottom: `${pickerRowHeight * 2}px` }}>
        {values.map((item) => {
          const active = item === selected;
          return (
            <button
              key={item}
              type="button"
              className={cn(
                "flex h-10 w-full snap-center items-center justify-center rounded-[12px] text-center text-[14px] leading-5 transition",
                active ? "font-semibold text-text" : "text-text-tertiary"
              )}
              onClick={() => onSelect(item)}
            >
              {labelFormatter(item)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function parseRelatedPeople(value: string) {
  return value
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [labelPart, idPart] = item.split("@").map((segment) => segment.trim());
      return {
        label: labelPart || idPart || item,
        ...(idPart ? { id: idPart } : {}),
      };
    });
}

function makeDefaultFormState(kind: FormKind): FormState {
  return {
    id: null,
    mode: "create",
    kind,
    title: "",
    type: "life",
    note: "",
    relatedPeopleInput: "",
    pickerValue: dateToPickerValue(makeSafeDefaultDate()),
  };
}

function makeFormStateFromArrangement(arrangement: ArrangementItem): FormState {
  return {
    id: arrangement.id,
    mode: "edit",
    kind: arrangement.time ? "timed" : "want",
    title: arrangement.title,
    type: arrangement.type,
    note: arrangement.note,
    relatedPeopleInput: arrangement.relatedPeople
      .map((person) => (person.id ? `${person.label}@${person.id}` : person.label))
      .join(", "),
    pickerValue: dateToPickerValue(arrangement.time ?? makeSafeDefaultDate()),
  };
}

function makeSafeDefaultDate() {
  const date = new Date();
  date.setSeconds(0, 0);
  const minute = date.getMinutes();
  const roundedMinute = Math.ceil((minute + 1) / 5) * 5;
  date.setMinutes(roundedMinute, 0, 0);
  if (date.getTime() <= Date.now()) {
    date.setMinutes(date.getMinutes() + 5, 0, 0);
  }
  return date;
}

function pickerValueToDate(value: PickerValue) {
  return new Date(value.year, value.month - 1, value.day, value.hour, value.minute, 0, 0);
}

function ensureFutureDate(date: Date) {
  const now = new Date();
  now.setSeconds(0, 0);
  if (date.getTime() >= now.getTime()) {
    return date;
  }
  return makeSafeDefaultDate();
}

function dateToPickerValue(date: Date): PickerValue {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

function formatArrangementTime(date: Date | null, showFullDate = false) {
  if (!date) return "没有固定时间";
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  if (showFullDate) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${hour}:${minute}`;
  }
  return `${hour}:${minute}`;
}

function formatArrangementDetailTime(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}年${month}月${day}日 ${hour}:${minute}`;
}

function formatDerivedStatusLabel(status: ReturnType<typeof deriveArrangementStatus>) {
  if (status === "active") return "待完成";
  if (status === "want") return "我想要";
  if (status === "done") return "做完了";
  return "再说吧";
}

function appendStatusHistoryEntry(
  item: ArrangementItem,
  nextStatus: DerivedArrangementStatus
): ArrangementStatusHistoryEntry[] {
  const previousStatus = deriveArrangementStatus(item, Date.now());
  if (previousStatus === nextStatus) return item.statusHistory;

  return [
    ...item.statusHistory,
    {
      from: previousStatus,
      to: nextStatus,
      timestamp: new Date(),
    },
  ];
}

function buildArrangementSourceDigest(arrangement: ArrangementItem) {
  return arrangement.sourceRefs
    .slice()
    .sort((left, right) => left.sendAt - right.sendAt)
    .map((ref) => {
      const label =
        ref.sourceLabel ??
        (ref.sourceKind === "merged_arrangement" ? "来自合并安排" : "发给自己");
      return `[${formatSourceRefTime(ref.sendAt)}] ${label}：${ref.text}`;
    });
}

function formatSourceRefTime(sendAt: number) {
  const date = new Date(sendAt);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}月${day}日 ${hour}:${minute}`;
}

function isToday(date: Date, nowMs: number) {
  const now = new Date(nowMs);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function isTomorrow(date: Date, nowMs: number) {
  const tomorrow = new Date(nowMs);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return (
    date.getFullYear() === tomorrow.getFullYear() &&
    date.getMonth() === tomorrow.getMonth() &&
    date.getDate() === tomorrow.getDate()
  );
}

function isDayAfterTomorrow(date: Date, nowMs: number) {
  const target = new Date(nowMs);
  target.setDate(target.getDate() + 2);
  return (
    date.getFullYear() === target.getFullYear() &&
    date.getMonth() === target.getMonth() &&
    date.getDate() === target.getDate()
  );
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
