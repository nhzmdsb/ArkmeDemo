export type ArrangementType = "life" | "work" | "family" | "other";

export type ArrangementStatus = "active" | "done" | "later";

export type DerivedArrangementStatus =
  | "active"
  | "want"
  | "done"
  | "later";

export type ArrangementSource = "manual" | "ai";

export type ArrangementRelatedPerson = {
  id?: string;
  label: string;
};

export type ArrangementStatusHistoryEntry = {
  from: DerivedArrangementStatus;
  to: DerivedArrangementStatus;
  timestamp: Date;
};

export type ArrangementSourceRefSeed = {
  recordUid: string;
  text: string;
  sendAt: number;
  sourceType: "self" | "test" | "ai";
  sourceLabel?: string;
};

export type ArrangementSourceSplitSnapshot = {
  title: string;
  time: string | null;
  type: ArrangementType;
  note: string;
  status: ArrangementStatus;
  source: ArrangementSource;
  relatedPeople: ArrangementRelatedPerson[];
  sourceRefs: ArrangementSourceRefSeed[];
  statusHistory: Array<{
    from: DerivedArrangementStatus;
    to: DerivedArrangementStatus;
    timestamp: string;
  }>;
  aiThread: Array<{
    role: "user" | "assistant";
    content: string;
    timestamp: string;
  }>;
  aiBrief: string | null;
};

export type ArrangementSourceRecordRef = ArrangementSourceRefSeed & {
  sourceKind?: "record" | "merged_arrangement";
  splitSnapshot?: ArrangementSourceSplitSnapshot | null;
};

export type ArrangementAiThreadMessage = {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
};

export type ArrangementItem = {
  id: string;
  title: string;
  time: Date | null;
  type: ArrangementType;
  note: string;
  status: ArrangementStatus;
  source: ArrangementSource;
  createdAt: Date;
  updatedAt: Date;
  relatedPeople: ArrangementRelatedPerson[];
  relatedArrangements: string[];
  sourceRefs: ArrangementSourceRecordRef[];
  statusHistory: ArrangementStatusHistoryEntry[];
  aiThread: ArrangementAiThreadMessage[];
  aiBrief: string | null;
};
