"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveBulkPriceSubmissionAction,
  deleteBulkPriceSubmissionAction,
  rejectBulkPriceSubmissionAction,
  saveBulkPriceDraftAction,
  submitBulkPriceDraftAction,
} from "@/app/cmsadmin/dashboard/pricing-booking/bulk-price-editor/actions";
import { BulkPriceMatrix } from "@/components/cms/BulkPriceMatrix";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { PlannedPasteCellUpdate } from "@/lib/engines/bulk-pricing/clipboard";
import type {
  BulkEditableServiceRow,
  BulkPriceCodeDraftItemInput,
  BulkPriceConflictItem,
  BulkPriceDraftItemInput,
  BulkPriceEditorInitialData,
  BulkPriceSubmissionRecord,
} from "@/types/bulk-pricing";

interface Props {
  initialData: BulkPriceEditorInitialData;
}

type EditedPriceMap = Record<
  string,
  {
    adult: string;
    child: string;
  }
>;

function levelKey(pricingRuleId: string, paxIndex: number): string {
  return `${pricingRuleId}:${paxIndex}`;
}

function formatMinor(minor: number | null, currency: string): string {
  if (minor === null) return "—";
  return `${currency} ${(minor / 100).toFixed(2)}`;
}

function minorToInputString(minor: number | null): string {
  if (minor === null) return "";
  return (minor / 100).toFixed(2);
}

function parseInputToMinor(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

function statusBadgeClass(status: BulkPriceSubmissionRecord["status"]): string {
  switch (status) {
    case "draft":
      return "bg-slate-100 text-slate-700";
    case "submitted":
      return "bg-amber-100 text-amber-800";
    case "approved":
      return "bg-emerald-100 text-emerald-800";
    case "rejected":
      return "bg-rose-100 text-rose-800";
  }
}

export function BulkPriceEditorClient({ initialData }: Props) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [activeTab, setActiveTab] = useState<"editor" | "review">("editor");

  // Filters & selection
  const [categoryFilter, setCategoryFilter] = useState<"tour">("tour");
  const [destinationFilter, setDestinationFilter] = useState<string>("all");
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [appliedFilters, setAppliedFilters] = useState<{
    category: "tour";
    destination: string;
    service: string;
    query: string;
  }>({
    category: "tour",
    destination: "all",
    service: "all",
    query: "",
  });

  // Draft editing state
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState<string>("Bulk Tour Price Update");
  const [draftNotes, setDraftNotes] = useState<string>("");
  const [edits, setEdits] = useState<EditedPriceMap>({});
  const [codeEdits, setCodeEdits] = useState<Record<string, string>>({});
  const [savingDraft, setSavingDraft] = useState(false);
  const [submittingDraft, setSubmittingDraft] = useState(false);

  // Review state
  const [expandedSubId, setExpandedSubId] = useState<string | null>(
    initialData.submissions[0]?.id ?? null,
  );
  const [selectedReviewIds, setSelectedReviewIds] = useState<string[]>([]);
  const [rejectingSubId, setRejectingSubId] = useState<string | null>(null);
  const [deletingSubId, setDeletingSubId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [conflictsBySubId, setConflictsBySubId] = useState<
    Record<string, BulkPriceConflictItem[]>
  >({});

  // Global feedback banners
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const draftSubmissions = useMemo(
    () => initialData.submissions.filter((s) => s.status === "draft"),
    [initialData.submissions],
  );

  const submittedSubmissions = useMemo(
    () => initialData.submissions.filter((s) => s.status === "submitted"),
    [initialData.submissions],
  );

  const submittedCount = submittedSubmissions.length;

  const allSubmittedSelected =
    submittedCount > 0 &&
    submittedSubmissions.every((s) => selectedReviewIds.includes(s.id));

  const filterServicesByCriteria = (criteria: {
    category: "tour";
    destination: string;
    service: string;
    query: string;
  }) => {
    const q = criteria.query.trim().toLowerCase();
    return initialData.services.filter((svc) => {
      if (svc.serviceType !== criteria.category) return false;
      if (criteria.destination !== "all" && svc.destinationId !== criteria.destination) {
        return false;
      }
      if (criteria.service !== "all" && svc.serviceId !== criteria.service) {
        return false;
      }
      if (
        q &&
        !svc.title.toLowerCase().includes(q) &&
        !svc.slug.toLowerCase().includes(q) &&
        !(svc.serviceCode ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  };

  const filteredServices = useMemo(
    () => filterServicesByCriteria(appliedFilters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialData.services, appliedFilters],
  );

  const handleApplySearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAppliedFilters({
      category: categoryFilter,
      destination: destinationFilter,
      service: serviceFilter,
      query: searchQuery,
    });
  };

  const handleResetFilters = () => {
    const reset = {
      category: "tour" as const,
      destination: "all",
      service: "all",
      query: "",
    };
    setCategoryFilter("tour");
    setDestinationFilter("all");
    setServiceFilter("all");
    setSearchQuery("");
    setAppliedFilters(reset);
  };

  const loadDraftIntoEditor = (draft: BulkPriceSubmissionRecord) => {
    setActiveDraftId(draft.id);
    setDraftTitle(draft.title);
    setDraftNotes(draft.notes);
    const nextEdits: EditedPriceMap = {};
    for (const item of draft.items) {
      nextEdits[levelKey(item.pricingRuleId, item.paxIndex)] = {
        adult: minorToInputString(item.proposedAdultPriceMinor),
        child: minorToInputString(item.proposedChildPriceMinor),
      };
    }
    const nextCodeEdits: Record<string, string> = {};
    for (const ci of draft.codeItems) {
      nextCodeEdits[ci.serviceId] = ci.proposedServiceCode;
    }
    setEdits(nextEdits);
    setCodeEdits(nextCodeEdits);
    setFeedback({
      type: "success",
      text: `Loaded draft ${draft.submissionCode} (${draft.changedItemCount} pending change(s)).`,
    });
  };

  const resetNewDraft = () => {
    setActiveDraftId(null);
    setDraftTitle("Bulk Tour Price Update");
    setDraftNotes("");
    setEdits({});
    setCodeEdits({});
    setFeedback(null);
  };

  const updateCodeEdit = (serviceId: string, value: string) => {
    setCodeEdits((prev) => ({
      ...prev,
      [serviceId]: value,
    }));
  };

  const updateCellEdit = (
    svc: BulkEditableServiceRow,
    paxIndex: number,
    field: "adult" | "child",
    value: string,
    currentAdultMinor: number | null,
    currentChildMinor: number | null,
  ) => {
    const key = levelKey(svc.pricingRuleId, paxIndex);
    setEdits((prev) => {
      const existing = prev[key] ?? {
        adult: minorToInputString(currentAdultMinor),
        child: minorToInputString(currentChildMinor),
      };
      return {
        ...prev,
        [key]: {
          ...existing,
          [field]: value,
        },
      };
    });
  };

  const applyBatchPasteEdits = (updates: PlannedPasteCellUpdate[]) => {
    if (updates.length === 0) return;
    setEdits((prev) => {
      const next: EditedPriceMap = { ...prev };
      for (const u of updates) {
        const key = levelKey(u.pricingRuleId, u.paxIndex);
        const existing = next[key] ?? {
          adult: minorToInputString(u.currentAdultMinor),
          child: minorToInputString(u.currentChildMinor),
        };
        next[key] = {
          ...existing,
          [u.paxType]: u.newFormatted,
        };
      }
      return next;
    });
    if (updates.length > 1) {
      setFeedback({
        type: "success",
        text: `Applied ${updates.length} pasted price cell(s) to your draft. Click "Save Draft" to persist changes.`,
      });
    }
  };

  const resetServiceEdits = (svc: BulkEditableServiceRow) => {
    const prefix = `${svc.pricingRuleId}:`;
    const savedDraft = activeDraftId
      ? draftSubmissions.find((d) => d.id === activeDraftId) ?? null
      : null;

    setEdits((prev) => {
      const next: EditedPriceMap = {};
      for (const [key, val] of Object.entries(prev)) {
        if (!key.startsWith(prefix)) {
          next[key] = val;
        }
      }
      if (savedDraft) {
        for (const item of savedDraft.items) {
          if (item.pricingRuleId === svc.pricingRuleId) {
            next[levelKey(item.pricingRuleId, item.paxIndex)] = {
              adult: minorToInputString(item.proposedAdultPriceMinor),
              child: minorToInputString(item.proposedChildPriceMinor),
            };
          }
        }
      }
      return next;
    });

    setCodeEdits((prev) => {
      const next = { ...prev };
      delete next[svc.serviceId];
      if (savedDraft) {
        const savedCodeItem = savedDraft.codeItems.find(
          (ci) => ci.serviceId === svc.serviceId,
        );
        if (savedCodeItem) {
          next[svc.serviceId] = savedCodeItem.proposedServiceCode;
        }
      }
      return next;
    });
  };

  // Build exact changed items across all services
  const pendingChanges = useMemo<BulkPriceDraftItemInput[]>(() => {
    const serviceByRuleId = new Map<string, BulkEditableServiceRow>();
    for (const svc of initialData.services) {
      serviceByRuleId.set(svc.pricingRuleId, svc);
    }

    const items: BulkPriceDraftItemInput[] = [];
    for (const [key, edited] of Object.entries(edits)) {
      const [pricingRuleId, paxStr] = key.split(":");
      const paxIndex = Number(paxStr);
      const svc = serviceByRuleId.get(pricingRuleId);
      if (!svc || !Number.isInteger(paxIndex)) continue;

      const currentLevel = svc.levels.find((l) => l.paxIndex === paxIndex) ?? null;
      const origAdult = currentLevel ? currentLevel.adultPriceMinor : null;
      const origChild = currentLevel ? currentLevel.childPriceMinor : null;

      const propAdult = parseInputToMinor(edited.adult);
      const propChild = parseInputToMinor(edited.child);
      if (propAdult === null || propChild === null) continue;

      if (propAdult === origAdult && propChild === origChild) continue;

      items.push({
        serviceType: svc.serviceType,
        serviceId: svc.serviceId,
        tourId: svc.tourId,
        pricingConfigId: svc.pricingConfigId,
        pricingRuleId: svc.pricingRuleId,
        serviceTitleSnapshot: svc.title,
        paxIndex,
        currencyCode: svc.currencyCode,
        originalConfigVersion: svc.pricingConfigVersion,
        originalAdultPriceMinor: origAdult,
        originalChildPriceMinor: origChild,
        originalLevelUpdatedAt: currentLevel?.updatedAt ?? null,
        proposedAdultPriceMinor: propAdult,
        proposedChildPriceMinor: propChild,
      });
    }
    return items;
  }, [edits, initialData.services]);

  const pendingCodeChanges = useMemo<BulkPriceCodeDraftItemInput[]>(() => {
    const items: BulkPriceCodeDraftItemInput[] = [];
    for (const svc of initialData.services) {
      if (!(svc.serviceId in codeEdits)) continue;
      const proposed = (codeEdits[svc.serviceId] ?? "").trim();
      const orig = (svc.serviceCode ?? "").trim();
      if (proposed === orig || proposed.length === 0) continue;
      items.push({
        serviceType: svc.serviceType,
        serviceId: svc.serviceId,
        tourId: svc.tourId,
        serviceTitleSnapshot: svc.title,
        originalServiceCode: svc.serviceCode,
        proposedServiceCode: proposed,
        originalTourUpdatedAt: svc.tourUpdatedAt,
      });
    }
    return items;
  }, [codeEdits, initialData.services]);

  const totalPendingCount = pendingChanges.length + pendingCodeChanges.length;

  const affectedServiceCount = useMemo(
    () =>
      new Set([
        ...pendingChanges.map((i) => i.serviceId),
        ...pendingCodeChanges.map((i) => i.serviceId),
      ]).size,
    [pendingChanges, pendingCodeChanges],
  );

  const handleSaveDraft = async () => {
    setFeedback(null);
    setSavingDraft(true);
    try {
      const res = await saveBulkPriceDraftAction({
        submissionId: activeDraftId,
        serviceType: categoryFilter,
        title: draftTitle,
        notes: draftNotes,
        items: pendingChanges,
        codeItems: pendingCodeChanges,
      });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setActiveDraftId(res.submissionId);
      setFeedback({
        type: "success",
        text: `Draft ${res.submissionCode} saved. Live prices and service codes remain unchanged until approved.`,
      });
      router.refresh();
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmitDraft = async () => {
    if (!activeDraftId) {
      setFeedback({
        type: "error",
        text: "Save your changes as a draft first before submitting for review.",
      });
      return;
    }
    setFeedback(null);
    setSubmittingDraft(true);
    try {
      // Persist latest edits first if any exist
      if (totalPendingCount > 0) {
        const saveRes = await saveBulkPriceDraftAction({
          submissionId: activeDraftId,
          serviceType: categoryFilter,
          title: draftTitle,
          notes: draftNotes,
          items: pendingChanges,
          codeItems: pendingCodeChanges,
        });
        if (!saveRes.ok) {
          setFeedback({ type: "error", text: saveRes.error });
          return;
        }
      }

      const res = await submitBulkPriceDraftAction({ submissionId: activeDraftId });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setFeedback({
        type: "success",
        text: `Submission ${res.submissionCode} sent for Super Admin review and locked from editing.`,
      });
      setActiveDraftId(null);
      setEdits({});
      setCodeEdits({});
      setActiveTab("review");
      router.refresh();
    } finally {
      setSubmittingDraft(false);
    }
  };

  const handleApproveSubmission = async (submissionId: string) => {
    setFeedback(null);
    setReviewBusyId(submissionId);
    try {
      const res = await approveBulkPriceSubmissionAction({ submissionId });
      if (!res.ok) {
        if (res.conflicts && res.conflicts.length > 0) {
          setConflictsBySubId((prev) => ({ ...prev, [submissionId]: res.conflicts! }));
          setExpandedSubId(submissionId);
        }
        setFeedback({ type: "error", text: res.error ?? "Approval failed." });
        return;
      }
      setConflictsBySubId((prev) => {
        const next = { ...prev };
        delete next[submissionId];
        return next;
      });
      setSelectedReviewIds((prev) => prev.filter((id) => id !== submissionId));
      setFeedback({
        type: "success",
        text: `Approved and applied ${res.appliedCount ?? 0} price changes atomically to live pricing.`,
      });
      router.refresh();
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleApproveSelected = async () => {
    if (selectedReviewIds.length === 0) return;
    setFeedback(null);
    let approved = 0;
    let failed = 0;
    for (const id of selectedReviewIds) {
      setReviewBusyId(id);
      const res = await approveBulkPriceSubmissionAction({ submissionId: id });
      if (res.ok) {
        approved += 1;
      } else {
        failed += 1;
        if (res.conflicts && res.conflicts.length > 0) {
          setConflictsBySubId((prev) => ({ ...prev, [id]: res.conflicts! }));
          setExpandedSubId(id);
        }
      }
    }
    setReviewBusyId(null);
    setSelectedReviewIds([]);
    setFeedback({
      type: failed === 0 ? "success" : "error",
      text:
        failed === 0
          ? `Approved ${approved} submission(s) atomically.`
          : `Approved ${approved} submission(s); ${failed} blocked or failed (expand to inspect conflicts).`,
    });
    router.refresh();
  };

  const handleRefresh = () => {
    setFeedback(null);

    if (activeDraftId) {
      const savedDraft = draftSubmissions.find((d) => d.id === activeDraftId);
      if (savedDraft) {
        const restoredEdits: EditedPriceMap = {};
        for (const item of savedDraft.items) {
          restoredEdits[levelKey(item.pricingRuleId, item.paxIndex)] = {
            adult: minorToInputString(item.proposedAdultPriceMinor),
            child: minorToInputString(item.proposedChildPriceMinor),
          };
        }
        const restoredCodeEdits: Record<string, string> = {};
        for (const ci of savedDraft.codeItems) {
          restoredCodeEdits[ci.serviceId] = ci.proposedServiceCode;
        }
        setEdits(restoredEdits);
        setCodeEdits(restoredCodeEdits);
        setDraftTitle(savedDraft.title);
        setDraftNotes(savedDraft.notes);
      } else {
        setEdits({});
        setCodeEdits({});
      }
    } else {
      setEdits({});
      setCodeEdits({});
    }

    startRefresh(() => {
      router.refresh();
    });
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    setFeedback(null);
    setReviewBusyId(submissionId);
    try {
      const res = await deleteBulkPriceSubmissionAction({ submissionId });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setDeletingSubId(null);
      setSelectedReviewIds((prev) => prev.filter((id) => id !== submissionId));
      if (activeDraftId === submissionId) {
        resetNewDraft();
      }
      setFeedback({
        type: "success",
        text: "Submission request deleted.",
      });
      router.refresh();
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleRejectSubmission = async (submissionId: string) => {
    setFeedback(null);
    setReviewBusyId(submissionId);
    try {
      const res = await rejectBulkPriceSubmissionAction({
        submissionId,
        reason: rejectReason,
      });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setRejectingSubId(null);
      setRejectReason("");
      setSelectedReviewIds((prev) => prev.filter((id) => id !== submissionId));
      setFeedback({
        type: "success",
        text: "Submission rejected. Live prices were not modified.",
      });
      router.refresh();
    } finally {
      setReviewBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bulk Price Editor</h1>
          <p className="mt-1 text-sm text-slate-600">
            Edit Adult and Child pricing levels across multiple services as a draft, submit for
            review, and apply approved updates atomically with live conflict protection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            title="Refresh live tour prices and submission requests"
          >
            <MaterialIcon
              name="refresh"
              className={`text-[18px] ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </button>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === "editor"
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Draft Editor
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("review")}
            className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === "review"
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <span>Submissions &amp; Review</span>
            {submittedCount > 0 ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {submittedCount}
              </span>
            ) : null}
          </button>
          </div>
        </div>
      </div>

      {initialData.migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Database patch pending:</strong> Apply <code>database-ngk-patch.sql</code> in
          the Supabase SQL Editor to enable Bulk Price Editor tables and review RPCs.
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {activeTab === "editor" ? (
        <div className="space-y-5">
          {/* Filters */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <form
              onSubmit={handleApplySearch}
              className="grid items-end gap-3 md:grid-cols-5"
            >
              <label className="block text-xs font-medium text-slate-600">
                Service Category
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as "tour")}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="tour">Tours (incl. Independent Variants)</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-600">
                Destination
                <select
                  value={destinationFilter}
                  onChange={(e) => setDestinationFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="all">All Destinations</option>
                  {initialData.destinations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-600">
                Specific Service
                <select
                  value={serviceFilter}
                  onChange={(e) => setServiceFilter(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="all">All Services</option>
                  {initialData.services.map((s) => (
                    <option key={s.serviceId} value={s.serviceId}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-600">
                Search by Service Name
                <input
                  type="search"
                  placeholder="Search tours..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <MaterialIcon name="search" className="text-[18px]" />
                  <span>Search</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset
                </button>
              </div>
            </form>

            <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
              Showing <strong>{filteredServices.length}</strong> matching configured tour(s)
            </div>
          </div>

          {/* Draft Metadata & Actions */}
          {initialData.canEdit ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="grid gap-3 md:grid-cols-3">
                <label className="block text-xs font-medium text-slate-600">
                  Draft Title
                  <input
                    type="text"
                    maxLength={160}
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600">
                  Notes for Reviewer
                  <input
                    type="text"
                    maxLength={1000}
                    placeholder="Optional explanation of changes..."
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600">
                  Resume Saved Draft
                  <div className="mt-1 flex gap-2">
                    <select
                      value={activeDraftId ?? ""}
                      onChange={(e) => {
                        const found = draftSubmissions.find((d) => d.id === e.target.value);
                        if (found) loadDraftIntoEditor(found);
                        else resetNewDraft();
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="">— New Draft —</option>
                      {draftSubmissions.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.submissionCode} · {d.title} ({d.changedItemCount} changes)
                        </option>
                      ))}
                    </select>
                  </div>
                </label>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <p className="text-xs text-slate-600">
                  Pending changes: <strong>{pendingChanges.length}</strong> price level(s)
                  {pendingCodeChanges.length > 0 ? (
                    <>
                      {" "}
                      + <strong>{pendingCodeChanges.length}</strong> service code(s)
                    </>
                  ) : null}{" "}
                  across <strong>{affectedServiceCount}</strong> service(s). Drafts never
                  affect live data until approved.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingDraft || totalPendingCount === 0 || initialData.migrationPending}
                    onClick={handleSaveDraft}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingDraft ? "Saving Draft..." : "Save Draft"}
                  </button>
                  <button
                    type="button"
                    disabled={submittingDraft || !activeDraftId || initialData.migrationPending}
                    onClick={handleSubmitDraft}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submittingDraft ? "Submitting..." : "Submit for Review"}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Editable Pricing Matrix */}
          <BulkPriceMatrix
            services={filteredServices}
            edits={edits}
            codeEdits={codeEdits}
            canEdit={initialData.canEdit}
            onUpdateCellEdit={updateCellEdit}
            onUpdateCodeEdit={updateCodeEdit}
            onApplyBatchEdits={applyBatchPasteEdits}
            onResetServiceEdits={resetServiceEdits}
          />
        </div>
      ) : (
        /* Review & Approval Interface */
        <div className="space-y-4">
          {initialData.canReview && submittedCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={allSubmittedSelected}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedReviewIds(submittedSubmissions.map((s) => s.id));
                      } else {
                        setSelectedReviewIds([]);
                      }
                    }}
                  />
                  <span>Select all submitted ({submittedCount})</span>
                </label>
                {selectedReviewIds.length > 0 ? (
                  <>
                    <span className="text-blue-300">|</span>
                    <span className="text-xs">
                      <strong>{selectedReviewIds.length}</strong> selected for approval
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedReviewIds([])}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      Clear selection
                    </button>
                  </>
                ) : null}
              </div>

              <button
                type="button"
                disabled={reviewBusyId !== null || selectedReviewIds.length === 0}
                onClick={handleApproveSelected}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Approve Selected ({selectedReviewIds.length})
              </button>
            </div>
          ) : null}

          {initialData.submissions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No bulk price submissions yet. Save a draft in the Draft Editor tab to begin.
            </div>
          ) : (
            initialData.submissions.map((sub) => {
              const isExpanded = expandedSubId === sub.id;
              const conflicts = conflictsBySubId[sub.id] ?? [];
              const isSubmitted = sub.status === "submitted";

              return (
                <div
                  key={sub.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="flex items-center gap-3">
                      {initialData.canReview && isSubmitted ? (
                        <input
                          type="checkbox"
                          aria-label={`Select submission ${sub.submissionCode}`}
                          checked={selectedReviewIds.includes(sub.id)}
                          onChange={() =>
                            setSelectedReviewIds((prev) =>
                              prev.includes(sub.id)
                                ? prev.filter((id) => id !== sub.id)
                                : [...prev, sub.id],
                            )
                          }
                        />
                      ) : null}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-800">
                            {sub.submissionCode}
                          </span>
                          <span className="text-sm font-semibold text-slate-900">
                            {sub.title}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadgeClass(
                              sub.status,
                            )}`}
                          >
                            {sub.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          By {sub.createdByEmail || "Staff"} ·{" "}
                          {sub.submittedAt
                            ? `Submitted ${new Date(sub.submittedAt).toLocaleString()}`
                            : `Created ${new Date(sub.createdAt).toLocaleString()}`}{" "}
                          · {sub.affectedServiceCount} service(s) · {sub.changedItemCount}{" "}
                          changed level(s)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {sub.status === "draft" && initialData.canEdit ? (
                        <button
                          type="button"
                          onClick={() => {
                            loadDraftIntoEditor(sub);
                            setActiveTab("editor");
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit Draft
                        </button>
                      ) : null}

                      {isSubmitted && initialData.canReview ? (
                        <>
                          <button
                            type="button"
                            disabled={reviewBusyId === sub.id}
                            onClick={() => handleApproveSubmission(sub.id)}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {reviewBusyId === sub.id ? "Processing..." : "Approve"}
                          </button>
                          <button
                            type="button"
                            disabled={reviewBusyId === sub.id}
                            onClick={() => {
                              setDeletingSubId(null);
                              setRejectingSubId(sub.id);
                              setRejectReason("");
                            }}
                            className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      ) : null}

                      {initialData.canReview ||
                      (sub.status === "draft" && initialData.canEdit) ? (
                        <button
                          type="button"
                          disabled={reviewBusyId === sub.id}
                          onClick={() => {
                            setRejectingSubId(null);
                            setDeletingSubId(deletingSubId === sub.id ? null : sub.id);
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:border-rose-300 hover:bg-rose-50 disabled:opacity-50"
                          title="Delete submission request"
                        >
                          Delete
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => setExpandedSubId(isExpanded ? null : sub.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
                        aria-label={isExpanded ? "Collapse submission" : "Expand submission"}
                      >
                        <MaterialIcon
                          name={isExpanded ? "expand_less" : "expand_more"}
                          className="text-[18px]"
                        />
                      </button>
                    </div>
                  </div>

                  {rejectingSubId === sub.id ? (
                    <div className="border-t border-rose-100 bg-rose-50/50 px-4 py-3">
                      <label className="block text-xs font-semibold text-rose-900">
                        Rejection Reason (required)
                        <input
                          type="text"
                          maxLength={600}
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Explain why this submission is rejected..."
                          className="mt-1 w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                        />
                      </label>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewBusyId === sub.id}
                          onClick={() => handleRejectSubmission(sub.id)}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Confirm Rejection
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingSubId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {deletingSubId === sub.id ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rose-100 bg-rose-50/70 px-4 py-3 text-xs text-rose-900">
                      <span>
                        Delete submission request <strong>{sub.submissionCode}</strong>? This
                        action cannot be undone. Live prices are not affected.
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewBusyId === sub.id}
                          onClick={() => handleDeleteSubmission(sub.id)}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {reviewBusyId === sub.id ? "Deleting..." : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingSubId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {sub.rejectionReason ? (
                    <div className="border-t border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-800">
                      <strong>Rejection reason:</strong> {sub.rejectionReason}
                    </div>
                  ) : null}

                  {isExpanded ? (
                    <div className="space-y-4 border-t border-slate-100 px-4 py-4">
                      {conflicts.length > 0 ? (
                        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                          <p className="font-semibold">
                            Approval blocked: {conflicts.length} live price conflict(s) detected
                          </p>
                          <p className="mt-0.5 text-rose-800">
                            Newer live prices exist for the following services/levels. Prepare a
                            fresh submission from current live prices:
                          </p>
                          <ul className="mt-2 space-y-1">
                            {conflicts.map((c) => (
                              <li key={`${c.pricingRuleId}:${c.paxIndex}`}>
                                <strong>{c.serviceTitle}</strong> (Level {c.paxIndex}): expected
                                Adult {formatMinor(c.expectedAdultPriceMinor, "USD")} / Child{" "}
                                {formatMinor(c.expectedChildPriceMinor, "USD")} — live is Adult{" "}
                                {formatMinor(c.liveAdultPriceMinor, "USD")} / Child{" "}
                                {formatMinor(c.liveChildPriceMinor, "USD")}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {/* Changed Service Codes */}
                      {sub.codeItems.length > 0 ? (
                        <div>
                          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                            Changed Service Codes ({sub.codeItems.length})
                          </h3>
                          <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="min-w-full divide-y divide-slate-200 text-xs">
                              <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                                <tr>
                                  <th className="px-3 py-2">Service</th>
                                  <th className="px-3 py-2">Old Service Code</th>
                                  <th className="px-3 py-2">Proposed Service Code</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {sub.codeItems.map((ci) => (
                                  <tr key={ci.id}>
                                    <td className="px-3 py-2 font-medium text-slate-900">
                                      {ci.serviceTitleSnapshot}
                                    </td>
                                    <td className="px-3 py-2 font-mono text-slate-500">
                                      {ci.originalServiceCode ?? "Unset"}
                                    </td>
                                    <td className="px-3 py-2 font-mono font-semibold text-blue-700">
                                      {ci.proposedServiceCode}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : null}

                      {/* Exact Changed Values Only */}
                      <div>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Changed Values ({sub.items.length})
                        </h3>
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="min-w-full divide-y divide-slate-200 text-xs">
                            <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                              <tr>
                                <th className="px-3 py-2">Service</th>
                                <th className="px-3 py-2">Level</th>
                                <th className="px-3 py-2">Old Adult</th>
                                <th className="px-3 py-2">Proposed Adult</th>
                                <th className="px-3 py-2">Old Child</th>
                                <th className="px-3 py-2">Proposed Child</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {sub.items.map((item) => (
                                <tr key={item.id}>
                                  <td className="px-3 py-2 font-medium text-slate-900">
                                    {item.serviceTitleSnapshot}
                                  </td>
                                  <td className="px-3 py-2 text-slate-700">
                                    {item.paxIndex} {item.paxIndex === 1 ? "Adult" : "Adults"}
                                  </td>
                                  <td className="px-3 py-2 text-slate-500">
                                    {formatMinor(item.originalAdultPriceMinor, item.currencyCode)}
                                  </td>
                                  <td className="px-3 py-2 font-semibold text-blue-700">
                                    {formatMinor(item.proposedAdultPriceMinor, item.currencyCode)}
                                  </td>
                                  <td className="px-3 py-2 text-slate-500">
                                    {formatMinor(item.originalChildPriceMinor, item.currencyCode)}
                                  </td>
                                  <td className="px-3 py-2 font-semibold text-blue-700">
                                    {formatMinor(item.proposedChildPriceMinor, item.currencyCode)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Review History */}
                      <div>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Review &amp; Audit History
                        </h3>
                        <ul className="space-y-1.5 text-xs text-slate-600">
                          {sub.history.map((h) => (
                            <li
                              key={h.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5"
                            >
                              <span>
                                <strong className="capitalize text-slate-800">
                                  {h.action.replace("_", " ")}
                                </strong>{" "}
                                by {h.actorEmail || "Staff"}
                                {h.reason ? ` — ${h.reason}` : ""}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {new Date(h.createdAt).toLocaleString()}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
