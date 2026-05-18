import React from "react";
import { createPortal } from "react-dom";
import { useCandidateProfile } from "@/data/candidateProfile";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/settings/preferences";
import type { RecordAssistantCard } from "@/types/record";

type ChatBubbleProps = {
  textContent: string;
  /** 动画延迟类名，用于交错入场 */
  animationDelay?: string;
  /** 是否禁用入场动画 */
  disableAnimation?: boolean;
  variant?: "record" | "primary";
  topLabel?: string;
  onOpenDetail?: () => void;
  onOpenMemorySnapshot?: () => void;
  reference?: {
    label: string;
    text: string;
    onClick: () => void;
  };
  source?: {
    label: string;
    actionLabel: string;
    iconLabel: string;
    onClick: () => void;
  };
  assistantCard?: RecordAssistantCard;
  assistantCards?: RecordAssistantCard[];
  assistantCardsCollapsed?: boolean;
  arrangementMark?: "schedule" | "want";
  arrangementMarkTime?: string;
  mergedArrangementTitle?: string;
  onArrangementMarkClick?: () => void;
  onAssistantConfirm?: (card: RecordAssistantCard) => void;
  onAssistantDismiss?: (card: RecordAssistantCard) => void;
  onAssistantDismissAll?: () => void;
  onAssistantExpand?: () => void;
  onAssistantManual?: (card: RecordAssistantCard) => void;
  onAssistantReply?: (card: RecordAssistantCard, reply: string) => void;
  onRequestArrangementRecognition?: () => void;
};

type ActionMenuPlacement = "above" | "below";

type ActionMenuPosition = {
  left: number;
  top: number;
  arrowLeft: number;
  placement: ActionMenuPlacement;
};

export default function ChatBubble({
  textContent,
  animationDelay,
  disableAnimation = false,
  variant = "record",
  topLabel,
  onOpenDetail,
  onOpenMemorySnapshot,
  reference,
  source,
  assistantCard,
  assistantCards,
  assistantCardsCollapsed = false,
  arrangementMark,
  arrangementMarkTime,
  mergedArrangementTitle,
  onArrangementMarkClick,
  onAssistantConfirm,
  onAssistantDismiss,
  onAssistantDismissAll,
  onAssistantExpand,
  onAssistantManual,
  onAssistantReply,
  onRequestArrangementRecognition,
}: ChatBubbleProps) {
  const { t } = usePreferences();
  const candidateProfile = useCandidateProfile();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [menuPosition, setMenuPosition] = React.useState<ActionMenuPosition>({
    left: 0,
    top: 0,
    arrowLeft: 92,
    placement: "below",
  });
  const cardRef = React.useRef<HTMLDivElement>(null);
  const longPressTimerRef = React.useRef<number | null>(null);
  const longPressTriggeredRef = React.useRef(false);
  const hasText = textContent && textContent.length > 0;
  const wordCount = Array.from(textContent.trim()).length;
  const effectiveAssistantCards =
    assistantCards ?? (assistantCard ? [assistantCard] : undefined);
  const hasAssistantCards = Boolean(effectiveAssistantCards?.length);
  const canOpenMenu = Boolean(onOpenMemorySnapshot || onRequestArrangementRecognition);

  const clearLongPressTimer = React.useCallback(() => {
    if (longPressTimerRef.current === null) return;
    window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = null;
  }, []);

  React.useEffect(() => clearLongPressTimer, [clearLongPressTimer]);

  const updateActionMenuPosition = React.useCallback(() => {
    const card = cardRef.current;
    if (!card) return;

    const rect = card.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 132;
    const arrowSize = 12;
    const arrowMargin = 18;
    const gap = 8;
    const viewportMargin = 8;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const cardCenterY = rect.top + rect.height / 2;
    const requiredSpace = menuHeight + gap;
    const availableAbove = rect.top - viewportMargin;
    const availableBelow = viewportHeight - viewportMargin - rect.bottom;
    const prefersBelow = cardCenterY < viewportHeight / 2;
    const canShowBelow = availableBelow >= requiredSpace;
    const canShowAbove = availableAbove >= requiredSpace;
    const maxLeft = Math.max(viewportMargin, viewportWidth - menuWidth - viewportMargin);
    const left = Math.min(
      Math.max(rect.right - menuWidth, viewportMargin),
      maxLeft
    );
    const placement: ActionMenuPlacement =
      prefersBelow
        ? canShowBelow || !canShowAbove
          ? "below"
          : "above"
        : canShowAbove || !canShowBelow
          ? "above"
          : "below";
    const preferredTop =
      placement === "below" ? rect.bottom + gap : rect.top - menuHeight - gap;
    const maxTop = Math.max(viewportMargin, viewportHeight - menuHeight - viewportMargin);
    const top = Math.min(Math.max(preferredTop, viewportMargin), maxTop);
    const cardCenterX = rect.left + rect.width / 2;
    const preferredArrowLeft = cardCenterX - left - arrowSize / 2;
    const arrowLeft = Math.min(
      Math.max(preferredArrowLeft, arrowMargin),
      menuWidth - arrowMargin - arrowSize
    );

    setMenuPosition({ left, top, arrowLeft, placement });
  }, []);

  React.useEffect(() => {
    if (!menuOpen) return;

    updateActionMenuPosition();
    window.addEventListener("resize", updateActionMenuPosition);
    window.addEventListener("scroll", updateActionMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateActionMenuPosition);
      window.removeEventListener("scroll", updateActionMenuPosition, true);
    };
  }, [menuOpen, updateActionMenuPosition]);

  const openActionMenu = React.useCallback(() => {
    if (!canOpenMenu) return;
    clearLongPressTimer();
    updateActionMenuPosition();
    setMenuOpen(true);
  }, [canOpenMenu, clearLongPressTimer, updateActionMenuPosition]);

  const closeActionMenu = React.useCallback(() => {
    clearLongPressTimer();
    setMenuOpen(false);
  }, [clearLongPressTimer]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canOpenMenu || event.pointerType === "mouse") return;
    longPressTriggeredRef.current = false;
    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      openActionMenu();
    }, 520);
  };

  const handlePointerEnd = () => {
    clearLongPressTimer();
  };

  const handleCardClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (menuOpen) {
      closeActionMenu();
      return;
    }
    onOpenDetail?.();
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!canOpenMenu) return;
    event.preventDefault();
    openActionMenu();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onOpenDetail) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpenDetail();
    }
  };

  return (
    <div
      className={cn(
        "relative flex justify-end gap-2 px-4 py-1.5",
        // 流体入场动画 - 自然流淌效果
        !disableAnimation && "animate-slide-up-fade opacity-0",
        animationDelay
      )}
    >
      <div className="max-w-[82%]">
        {topLabel && (
          <p className="mb-1 px-1 text-right text-[11px] leading-4 text-primary">
            {topLabel}
          </p>
        )}
        {reference && (
          <button
            type="button"
            className={cn(
              "mb-1.5 ml-auto flex max-w-full items-center gap-1.5 rounded-[10px] border px-2.5 py-1.5 text-left text-[12px] leading-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition active:scale-[0.99]",
              variant === "primary"
                ? "border-[var(--record-card-border)] bg-[var(--record-card-bg)] text-text-muted hover:bg-[var(--record-card-hover-bg)]"
                : "border-[var(--record-card-border)] bg-[var(--record-card-bg)] text-text-muted hover:bg-[var(--record-card-hover-bg)]"
            )}
            onClick={(event) => {
              event.stopPropagation();
              reference.onClick();
            }}
            onPointerDown={(event) => event.stopPropagation()}
            aria-label={reference.label}
          >
            <span
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--record-topic-icon-bg)] text-text-tertiary"
              aria-hidden="true"
            >
              <svg
                className="h-2.5 w-2.5"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5.2 4.4H4a2 2 0 0 0-2 2V12a2 2 0 0 0 2 2h5.6a2 2 0 0 0 2-2v-1.2" />
                <path d="M7.2 2h4.8v4.8" />
                <path d="M6.7 7.3 12 2" />
              </svg>
            </span>
            <span className="min-w-0 flex-1 truncate">
              {reference.text}
            </span>
            <svg
              className="h-3 w-3 shrink-0 text-text-tertiary"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 4l4 4-4 4" />
            </svg>
          </button>
        )}
        <div
          ref={cardRef}
          role={onOpenDetail ? "button" : undefined}
          tabIndex={onOpenDetail ? 0 : undefined}
          onClick={handleCardClick}
          onContextMenu={handleContextMenu}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerLeave={handlePointerEnd}
          onKeyDown={handleKeyDown}
          className={cn(
            "relative px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]",
            variant === "primary"
              ? "bg-primary text-on-primary"
              : "border border-[var(--record-card-border)] bg-[var(--record-card-bg)] text-text transition-[background-color,box-shadow] duration-[var(--duration)] hover:bg-[var(--record-card-hover-bg)]",
            hasAssistantCards
              ? "rounded-[14px] rounded-br-[4px]"
              : "rounded-[14px] rounded-tr-[4px]",
            onOpenDetail && "cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          )}
        >
          {hasText && (
            <p
              className={cn(
                "whitespace-pre-wrap break-words text-[14px] leading-[1.55] [overflow-wrap:anywhere]",
                variant === "primary" ? "text-on-primary" : "text-text"
              )}
            >
              {textContent}
            </p>
          )}

          {source && (
            <button
              type="button"
              className="mt-2.5 inline-flex min-h-6 max-w-full items-center rounded-[8px] border border-[var(--record-topic-border)] px-1.5 py-0.5 text-left text-[11px] leading-4 text-text-tertiary transition hover:text-text-muted active:scale-[0.99]"
              onClick={(event) => {
                event.stopPropagation();
                source.onClick();
              }}
              onPointerDown={(event) => event.stopPropagation()}
              aria-label={source.actionLabel}
            >
              <span
                className="mr-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-[var(--record-topic-icon-bg)] text-[6px] font-semibold leading-none text-text-tertiary"
                aria-hidden="true"
              >
                {source.iconLabel}
              </span>
              <span className="min-w-0 truncate">{source.label}</span>
              <svg
                className="ml-0.5 h-3 w-2 shrink-0"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M6 4L10 8L6 12"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
        </div>

        {hasAssistantCards && effectiveAssistantCards && (
          <ArrangementAssistantCardsView
            cards={effectiveAssistantCards}
            collapsed={assistantCardsCollapsed}
            onConfirm={onAssistantConfirm}
            onDismiss={onAssistantDismiss}
            onDismissAll={onAssistantDismissAll}
            onExpand={onAssistantExpand}
            onManual={onAssistantManual}
            onReply={onAssistantReply}
          />
        )}
        {arrangementMark && !hasAssistantCards && (
          <button
            type="button"
            onClick={onArrangementMarkClick}
            className="mt-1 block w-full px-1 text-right text-[10px] leading-4 text-text-tertiary/35 transition active:scale-[0.99]"
          >
            {formatArrangementMarkLabel(arrangementMark, arrangementMarkTime, mergedArrangementTitle)}
          </button>
        )}
      </div>
      <SelfMessageAvatar
        label={candidateProfile?.avatarLabel || t("recordDetail.me").slice(0, 1)}
      />
      {menuOpen &&
        createPortal(
          <>
            <button
              type="button"
              className="fixed inset-0 z-[9998] cursor-default bg-transparent"
              onClick={closeActionMenu}
              aria-label={t("recordAction.close")}
            />
            <div
              className="fixed z-[9999] w-[224px]"
              style={{
                left: `${menuPosition.left}px`,
                top: `${menuPosition.top}px`,
              }}
            >
              <span
                className={cn(
                  "absolute z-0 h-3 w-3 rotate-45 border border-[rgba(15,23,42,0.14)] bg-[var(--dialog-bg)] shadow-[0_1px_4px_rgba(15,23,42,0.18)] dark:border-white/15",
                  menuPosition.placement === "below" ? "-top-1.5" : "-bottom-1.5"
                )}
                style={{ left: `${menuPosition.arrowLeft}px` }}
                aria-hidden="true"
              />
              <div className="relative z-10 overflow-hidden rounded-[14px] border border-border-light bg-[var(--dialog-bg)] text-text shadow-[0_12px_36px_rgba(0,0,0,0.24)]">
                <div className="grid grid-cols-4 gap-1 px-2 py-2">
                  <ActionMenuButton
                    label={t("recordAction.copy")}
                    icon="copy"
                    onClick={async () => {
                      closeActionMenu();
                      try {
                        await navigator.clipboard?.writeText(textContent);
                      } catch {
                        // Clipboard availability differs across browsers in local demos.
                      }
                    }}
                  />
                  <ActionMenuButton
                    label={t("recordAction.fullscreen")}
                    icon="open"
                    onClick={() => {
                      closeActionMenu();
                      onOpenDetail?.();
                    }}
                  />
                  <ActionMenuButton
                    label={t("recordAction.extend")}
                    icon="reply"
                    onClick={() => {
                      closeActionMenu();
                      onOpenDetail?.();
                    }}
                  />
                  <ActionMenuButton
                    label={t("recordAction.detail")}
                    icon="detail"
                    onClick={() => {
                      closeActionMenu();
                      onOpenDetail?.();
                    }}
                  />
                  {onRequestArrangementRecognition && (
                    <ActionMenuButton
                      label="识别安排"
                      icon="spark"
                      onClick={() => {
                        closeActionMenu();
                        onRequestArrangementRecognition();
                      }}
                    />
                  )}
                </div>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 border-t border-border-light px-3 py-2.5 text-left transition hover:bg-hover-overlay active:scale-[0.99]"
                  onClick={() => {
                    closeActionMenu();
                    onOpenMemorySnapshot?.();
                  }}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fill-3 text-[11px] font-semibold text-text-tertiary">
                    i
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] leading-5 text-text">
                      {t("recordAction.memorySnapshot")}
                    </span>
                    <span className="block truncate text-[11px] leading-4 text-text-tertiary">
                      {wordCount}{t("recordDetail.wordUnit")} · {t("recordAction.moreDetail")}
                    </span>
                  </span>
                  <svg
                    className="h-3.5 w-3.5 shrink-0 text-text-tertiary"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 4l4 4-4 4" />
                  </svg>
                </button>
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
}

function ArrangementAssistantCardsView({
  cards,
  collapsed,
  onConfirm,
  onDismiss,
  onDismissAll,
  onExpand,
  onManual,
  onReply,
}: {
  cards: RecordAssistantCard[];
  collapsed: boolean;
  onConfirm?: (card: RecordAssistantCard) => void;
  onDismiss?: (card: RecordAssistantCard) => void;
  onDismissAll?: () => void;
  onExpand?: () => void;
  onManual?: (card: RecordAssistantCard) => void;
  onReply?: (card: RecordAssistantCard, reply: string) => void;
}) {
  const visibleCards = collapsed ? cards.slice(0, 1) : cards;
  const hiddenCount = Math.max(0, cards.length - visibleCards.length);

  return (
    <div className="-mt-px overflow-hidden rounded-b-[14px] rounded-t-[4px] border border-t-0 border-[var(--record-card-border)] bg-[var(--record-card-bg)] px-3 py-3 shadow-soft">
      <div className="space-y-3">
        {visibleCards.map((card, index) => (
          <ArrangementAssistantCardView
            key={"candidateId" in card && card.candidateId ? card.candidateId : index}
            card={card}
            separated={index > 0}
            onConfirm={onConfirm ? () => onConfirm(card) : undefined}
            onDismiss={onDismiss ? () => onDismiss(card) : undefined}
            onManual={onManual ? () => onManual(card) : undefined}
            onReply={onReply ? (reply) => onReply(card, reply) : undefined}
          />
        ))}
      </div>

      {(hiddenCount > 0 || cards.length > 1) && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border-light pt-2">
          {hiddenCount > 0 ? (
            <button
              type="button"
              onClick={onExpand}
              className="text-[12px] leading-5 text-text-tertiary transition hover:text-text-muted active:scale-[0.98]"
            >
              还有 {hiddenCount} 条候选
            </button>
          ) : (
            <span className="text-[12px] leading-5 text-text-disabled">
              共 {cards.length} 条候选
            </span>
          )}
          <button
            type="button"
            onClick={onDismissAll}
            className="rounded-full bg-surface-subtle px-3 py-1 text-[12px] leading-4 text-text-tertiary transition active:scale-[0.97]"
          >
            全部忽略
          </button>
        </div>
      )}
    </div>
  );
}

function ArrangementAssistantCardView({
  card,
  separated,
  onConfirm,
  onDismiss,
  onManual,
  onReply,
}: {
  card: RecordAssistantCard;
  separated?: boolean;
  onConfirm?: () => void;
  onDismiss?: () => void;
  onManual?: () => void;
  onReply?: (reply: string) => void;
}) {
  const [replyValue, setReplyValue] = React.useState("");

  const submitReply = () => {
    const trimmed = replyValue.trim();
    if (!trimmed || !onReply) return;
    onReply(trimmed);
    setReplyValue("");
  };

  return (
    <div className={cn(separated && "border-t border-border-light pt-3")}>
      {card.cardType === "recognizing" && (
        <div className="flex items-center gap-2 text-[12px] leading-5 text-text-tertiary">
          <span
            className="h-2 w-2 animate-pulse rounded-full bg-primary/70"
            aria-hidden="true"
          />
          <span>{card.message}</span>
        </div>
      )}

      {card.cardType === "confirm_schedule" && (
        <p className="text-[11px] font-medium leading-4 text-primary">✓ 识别到安排</p>
      )}

      {card.cardType === "confirm_schedule" && (
        <div className="mt-2 rounded-[10px] bg-surface-subtle px-3 py-2">
          <p className="text-[14px] font-medium leading-5 text-text">{card.title}</p>
          <div className="mt-1 flex items-center gap-1.5 text-[12px] leading-4 text-text-tertiary">
            <span>{card.typeLabel}</span>
            <span>·</span>
            <span>{card.timeLabel}</span>
          </div>
        </div>
      )}

      {card.cardType === "confirm_want" && (
        <>
          <p className="text-[13px] leading-5 text-text">♡ 加入「我想要」？</p>
          <div className="mt-2 rounded-[10px] bg-surface-subtle px-3 py-2">
            <p className="text-[14px] font-medium leading-5 text-text">{card.title}</p>
          </div>
        </>
      )}

      {card.cardType === "ask_missing_info" && (
        <p className="text-[13px] leading-5 text-text">{card.message}</p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {card.cardType === "confirm_schedule" && (
          <>
            <button
              type="button"
              onClick={onManual}
              className="rounded-full bg-surface-subtle px-3 py-1.5 text-[12px] leading-4 text-text-muted transition active:scale-[0.97]"
            >
              编辑
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium leading-4 text-on-primary transition active:scale-[0.97]"
            >
              添加到安排
            </button>
          </>
        )}

        {card.cardType === "confirm_want" && (
          <>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-full bg-surface-subtle px-3 py-1.5 text-[12px] leading-4 text-text-muted transition active:scale-[0.97]"
            >
              忽略
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="rounded-full bg-primary px-3 py-1.5 text-[12px] font-medium leading-4 text-on-primary transition active:scale-[0.97]"
            >
              加入想要
            </button>
          </>
        )}
      </div>

      {card.cardType === "ask_missing_info" && (
        <>
          <div className="mt-3 flex items-end gap-2">
            <div className="flex-1 rounded-[12px] bg-surface-subtle px-3 py-2">
              <input
                value={replyValue}
                onChange={(event) => setReplyValue(event.target.value)}
                placeholder="直接输入或语音..."
                className="w-full bg-transparent text-[13px] leading-5 text-text placeholder:text-text-disabled focus:outline-none"
              />
            </div>
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-text-muted transition active:scale-[0.97]"
              onClick={() => window.alert("语音识别即将上线")}
              aria-label="语音识别即将上线"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 1 0 6 0V6a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              </svg>
            </button>
            <button
              type="button"
              onClick={submitReply}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#D54E9F] text-white transition active:scale-[0.97]"
              aria-label="发送补充信息"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 20 20 12 4 4l2.4 6.4L14 12l-7.6 1.6L4 20Z"
                  fill="currentColor"
                />
              </svg>
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onManual}
              className="rounded-full bg-surface-subtle px-3 py-1.5 text-[12px] leading-4 text-text-muted transition active:scale-[0.97]"
            >
              手动创建
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-full bg-surface-subtle px-3 py-1.5 text-[12px] leading-4 text-text-muted transition active:scale-[0.97]"
            >
              忽略
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function SelfMessageAvatar({ label }: { label: string }) {
  return (
    <div
      className="mt-0.5 flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold leading-none text-on-primary"
      aria-hidden="true"
    >
      {label}
    </div>
  );
}

function formatArrangementMarkLabel(
  mark: "schedule" | "want",
  time?: string,
  mergedTitle?: string
) {
  if (mergedTitle) return `已归入「${mergedTitle}」`;
  if (mark === "want") return "已加入我想要";

  const date = time ? new Date(time) : null;
  if (!date || Number.isNaN(date.getTime())) return "已加入日程";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `已加入日程 ${year}年${month}月${day}日 ${hour}:${minute}`;
}

function ActionMenuButton({
  icon,
  label,
  onClick,
}: {
  icon: "copy" | "detail" | "open" | "reply" | "spark";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-w-0 flex-col items-center gap-1 rounded-[10px] px-1.5 py-2 text-[11px] leading-4 text-text-tertiary transition hover:bg-hover-overlay hover:text-text active:scale-[0.97]"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <span className="flex h-5 w-5 items-center justify-center" aria-hidden="true">
        <ActionMenuIcon icon={icon} />
      </span>
      <span className="w-full truncate text-center">{label}</span>
    </button>
  );
}

function ActionMenuIcon({ icon }: { icon: "copy" | "detail" | "open" | "reply" | "spark" }) {
  if (icon === "copy") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="8" y="8" width="10" height="10" rx="2" />
        <path d="M6 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    );
  }

  if (icon === "open") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 3h6v6" />
        <path d="M10 14 21 3" />
        <path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" />
      </svg>
    );
  }

  if (icon === "detail") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </svg>
    );
  }

  if (icon === "spark") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5L12 3Z" />
        <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
      </svg>
    );
  }

  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 17-5-5 5-5" />
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
    </svg>
  );
}
