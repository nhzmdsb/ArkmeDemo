export type RecordSourceConversationType = "ai" | "self" | "test";

export type RecordAssistantCard =
  | {
      cardType: "recognizing";
      candidateId: string;
      message: string;
    }
  | {
      cardType: "confirm_schedule";
      candidateId: string;
      sourceText: string;
      confidence: number;
      message: string;
      originalInput: string;
      title: string;
      time: string;
      timeLabel: string;
      type: "life" | "work" | "family" | "other";
      typeLabel: string;
    }
  | {
      cardType: "confirm_want";
      candidateId: string;
      sourceText: string;
      confidence: number;
      message: string;
      originalInput: string;
      title: string;
      type: "life" | "work" | "family" | "other";
      typeLabel: string;
    }
  | {
      cardType: "ask_missing_info";
      candidateId: string;
      sourceText: string;
      confidence: number;
      message: string;
      missingField: "time" | "title";
      originalInput: string;
    };

export type RecordSourceConversation = {
  type: RecordSourceConversationType;
  label: string;
  actionLabel: string;
  iconLabel: string;
  entryIndex?: number;
  recordUid?: string;
  identityId?: string;
  conversationId?: string;
};

export type RecordReference = {
  uid: string;
  text_content: string;
  send_at: number;
  create_at: number;
  update_at: number;
  sourceConversation?: RecordSourceConversation;
};

export type RecordItem = {
  uid: string;
  text_content: string;
  send_at: number;
  create_at: number;
  update_at: number;
  sourceConversation?: RecordSourceConversation;
  referencedRecord?: RecordReference;
  assistantCard?: RecordAssistantCard;
  assistantCards?: RecordAssistantCard[];
  assistantCardsCollapsed?: boolean;
  arrangementMark?: "schedule" | "want";
  arrangementMarkTime?: string;
  arrangementTargetId?: string;
  mergedArrangementTitle?: string;
};
