import type { GeoLevel } from "./geo";
import type { VoteChoice, VoteTally } from "./idea-votes";

export type Scope = "Local" | "San Diego" | "California" | "National" | "Global" | "Topic only";
export type { GeoLevel };
export type { VoteChoice, VoteTally };

export type MessageType = "Message" | "Question" | "Evidence" | "Concern" | "Action";

export type LayoutMode = "Cards" | "List" | "Board";

export type Issue = {
  id: number;
  slug?: string | null;
  status?: string;
  category: string;
  title: string;
  subtitle?: string | null;
  question: string;
  summary?: string | null;
  interest: number;
  signals: number;
  scope: string;
  siteScope?: string | null;
  regionDetail?: string | null;
  geoLevel: GeoLevel;
  city: string | null;
  state: string | null;
  country: string | null;
  tags?: string[];
  urgency: number;
  severity: number;
  impact: number;
  whyNow?: string | null;
  rootCauses?: string | null;
  keyFacts?: string | null;
  whoIsAffected?: string | null;
  stakeholders?: string | null;
  existingEfforts?: string | null;
  tradeoffs?: string | null;
  openQuestions?: string | null;
  solutionDirections?: string | null;
  pilotIdea?: string | null;
  successMetric?: string | null;
  riskNote?: string | null;
  connectionNote?: string | null;
  placeLabel?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  relatedSlugs?: string[];
  sourceUrls?: string[];
  curationNotes?: string | null;
  lastReviewed?: string | null;
  backgroundUrl: string | null;
  illustrative: boolean;
  imageUrl: string | null;
  imageAlt: string | null;
  imageCredit: string | null;
  imageLicense: string | null;
  imageSourceUrl: string | null;
  imageProvider: string | null;
  featured: boolean;
  featuredRank: number | null;
};

export type Post = {
  goalId?: number | null;
  id: number;
  issueId: number;
  kind: number;
  author: string | null;
  body: string;
  example: boolean;
  shortTitle?: string | null;
  imageUrl?: string | null;
  imageAlt?: string | null;
  imageCredit?: string | null;
  imageLicense?: string | null;
  imageSourceUrl?: string | null;
  imageProvider?: string | null;
  createdAt?: string | null;
};

export type Note = { stage: number; body: string; at: number };

export type Plan = {
  postId: number;
  stage: number;
  metric: string | null;
  risk: string | null;
  sample: boolean;
  parentId: number | null;
  sourcePostId: number | null;
  targets: number[];
  sources: number[];
  notes: Note[];
  unmapped: boolean;
};

export type Edge = { id?: number; from: number; to: number; reason: string };

export type EventRec = {
  id: number;
  title: string;
  format: number;
  dayOffset: number;
  hour: number;
  minute: number;
  startsAt?: string | null;
  issueId: number;
  agenda: string | null;
  online: boolean;
  joinUrl: string | null;
  ideaPostId?: number | null;
  goalId?: number | null;
  illustrative: boolean;
  sourceUrl?: string | null;
  organizerName?: string | null;
  organizerUrl?: string | null;
  sourceKind?: string | null;
  verifiedAt?: string | null;
  aiGenerated?: boolean;
  imageUrl?: string | null;
  imageAlt?: string | null;
  imageCredit?: string | null;
  imageLicense?: string | null;
  imageSourceUrl?: string | null;
  imageProvider?: string | null;
  createdAt?: string | null;
};

export type Pin = {
  id: string;
  label: string;
  lat: number;
  lng: number;
  kind: "problem" | "meeting" | "idea" | "custom";
};

export type ChatMeta = {
  postId: number;
  type: MessageType;
  resolved: boolean;
  example: boolean;
  parentId: number | null;
  placeId: string | null;
  placeLabel: string | null;
};

export type Community = {
  issues: Issue[];
  posts: Post[];
  plans: Record<number, Plan>;
  edges: Edge[];
  events: EventRec[];
  locations: Record<string, Pin>;
  chatMeta: Record<number, ChatMeta>;
  voteTallies: Record<number, VoteTally>;
  priorities: Record<number, Record<number, number>>;
};

export type UserState = {
  name: string;
  saved: number[];
  thanks: number[];
  votes: Record<number, VoteChoice>;
  voteReasons: Record<number, string>;
  priority: Record<number, number>;
  rsvp: number[];
  read: boolean;
  pins: number[];
  stars: number[];
  tracking: Record<number, number>;
  seen: Record<number, number>;
  seenEvents: number;
  layouts: {
    problems: LayoutMode;
    ideas: LayoutMode;
    problemsGroup: "stage" | "topic";
    ideasGroup: "stage" | "topic";
  };
  pledge: { amount: number; monthly: boolean } | null;
};

export type FlowIntent = "idea" | "meeting" | "pin";

export type DialogState =
  | null
  | { type: "idea"; id: number }
  | { type: "progress"; id: number }
  | { type: "problem"; lat?: number; lng?: number; label?: string; next?: FlowIntent | null; draftTitle?: string }
  | { type: "pick"; intent: FlowIntent; lat?: number; lng?: number; label?: string }
  | { type: "ideaForm"; goalId?: number; problemId: number; parentId?: number; sources?: number[]; draft?: string; lat?: number; lng?: number; label?: string }
  | { type: "meeting"; issueId?: number; agenda?: string; lat?: number; lng?: number; label?: string }
  | { type: "meetingDetail"; id: number }
  | { type: "profile" }
  | { type: "search" }
  | { type: "updates" }
  | { type: "connect"; issueId: number }
  | { type: "help" }
  | { type: "agenda"; issueId: number }
  | { type: "drop"; lat: number; lng: number };
