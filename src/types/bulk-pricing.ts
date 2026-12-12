import type { EngineServiceType } from "@/types/booking-engine";

export const BULK_PRICE_SUBMISSION_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
] as const;
export type BulkPriceSubmissionStatus =
  (typeof BULK_PRICE_SUBMISSION_STATUSES)[number];

export const BULK_PRICE_HISTORY_ACTIONS = [
  "draft_saved",
  "submitted",
  "approved",
  "rejected",
  "conflict_blocked",
] as const;
export type BulkPriceHistoryAction =
  (typeof BULK_PRICE_HISTORY_ACTIONS)[number];

export interface BulkEditablePriceLevel {
  paxIndex: number;
  adultPriceMinor: number;
  childPriceMinor: number;
  updatedAt: string | null;
}

export interface BulkEditableServiceRow {
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  title: string;
  slug: string;
  serviceCode: string | null;
  tourUpdatedAt: string | null;
  destinationId: string | null;
  destinationName: string;
  pricingConfigId: string;
  pricingConfigVersion: number;
  pricingRuleId: string;
  pricingRuleName: string;
  currencyCode: string;
  useGlobalDefaults: boolean;
  levelCount: number;
  levels: BulkEditablePriceLevel[];
}

export interface BulkPriceDraftItemInput {
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  pricingConfigId: string;
  pricingRuleId: string;
  serviceTitleSnapshot: string;
  paxIndex: number;
  currencyCode: string;
  originalConfigVersion: number;
  originalAdultPriceMinor: number | null;
  originalChildPriceMinor: number | null;
  originalLevelUpdatedAt: string | null;
  proposedAdultPriceMinor: number;
  proposedChildPriceMinor: number;
}

export interface BulkPriceCodeDraftItemInput {
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  serviceTitleSnapshot: string;
  originalServiceCode: string | null;
  proposedServiceCode: string;
  originalTourUpdatedAt: string | null;
}

export interface BulkPriceSubmissionCodeItemRecord {
  id: string;
  submissionId: string;
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  serviceTitleSnapshot: string;
  originalServiceCode: string | null;
  proposedServiceCode: string;
  originalTourUpdatedAt: string | null;
}

export interface BulkPriceSubmissionItemRecord {
  id: string;
  submissionId: string;
  serviceType: EngineServiceType;
  serviceId: string;
  tourId: string | null;
  pricingConfigId: string;
  pricingRuleId: string;
  serviceTitleSnapshot: string;
  paxIndex: number;
  currencyCode: string;
  originalConfigVersion: number;
  originalAdultPriceMinor: number | null;
  originalChildPriceMinor: number | null;
  originalLevelUpdatedAt: string | null;
  proposedAdultPriceMinor: number;
  proposedChildPriceMinor: number;
}

export interface BulkPriceHistoryRecord {
  id: string;
  submissionId: string;
  action: BulkPriceHistoryAction;
  previousStatus: BulkPriceSubmissionStatus | null;
  newStatus: BulkPriceSubmissionStatus;
  actorUserId: string | null;
  actorEmail: string | null;
  reason: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface BulkPriceSubmissionRecord {
  id: string;
  submissionCode: string;
  serviceType: EngineServiceType;
  title: string;
  notes: string;
  status: BulkPriceSubmissionStatus;
  affectedServiceCount: number;
  changedItemCount: number;
  createdBy: string;
  createdByEmail: string;
  submittedBy: string | null;
  submittedAt: string | null;
  reviewedBy: string | null;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  items: BulkPriceSubmissionItemRecord[];
  codeItems: BulkPriceSubmissionCodeItemRecord[];
  history: BulkPriceHistoryRecord[];
}

export interface BulkPriceConflictItem {
  serviceId: string;
  serviceTitle: string;
  pricingRuleId: string;
  paxIndex: number;
  expectedAdultPriceMinor: number | null;
  liveAdultPriceMinor: number | null;
  expectedChildPriceMinor: number | null;
  liveChildPriceMinor: number | null;
}

export interface BulkPriceEditorInitialData {
  migrationPending: boolean;
  canEdit: boolean;
  canReview: boolean;
  canEditServiceCode: boolean;
  services: BulkEditableServiceRow[];
  destinations: Array<{ id: string; name: string }>;
  submissions: BulkPriceSubmissionRecord[];
}
