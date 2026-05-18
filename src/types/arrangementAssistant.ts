import type { ArrangementType } from "@/types/arrangement";

export type ArrangementAssistantCardType =
  | "confirm_schedule"
  | "confirm_want"
  | "ask_missing_info"
  | "silent";

export type ArrangementAssistantUnderstanding = {
  intent: "arrangement" | "none";
  title: string | null;
  date: string | null;
  time: string | null;
  timeText: string | null;
  people: string[];
  place: string | null;
  type: ArrangementType | null;
  note: string;
  confidence: number;
};

export type ArrangementAssistantDecision =
  | {
      cardType: "confirm_schedule";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      understanding?: ArrangementAssistantUnderstanding;
      message: string;
      data: {
        title: string;
        time: string;
        type: ArrangementType;
        note: string;
      };
    }
  | {
      cardType: "confirm_want";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      understanding?: ArrangementAssistantUnderstanding;
      message: string;
      data: {
        title: string;
        time: null;
        type: ArrangementType;
        note: string;
      };
    }
  | {
      cardType: "ask_missing_info";
      candidateId?: string;
      sourceText?: string;
      confidence?: number;
      understanding?: ArrangementAssistantUnderstanding;
      message: string;
      missingField: "time" | "title";
      originalInput: string;
    }
  | {
      cardType: "silent";
    };
