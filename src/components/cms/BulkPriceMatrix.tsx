"use client";

import { useMemo, useState } from "react";
import { BulkPricePastePreviewModal } from "@/components/cms/BulkPricePastePreviewModal";
import { PriceConverter33To45Modal } from "@/components/cms/PriceConverter33To45Modal";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { formatCompactRecordId } from "@/lib/cms/service-code";
import type { Converted45PricingResult } from "@/lib/engines/pricing/price-converter-33-to-45";
import {
  planMatrixPaste,
  type MatrixPastePlan,
  type PlannedPasteCellUpdate,
} from "@/lib/engines/bulk-pricing/clipboard";
import { buildBulkPriceMatrixModel } from "@/lib/engines/bulk-pricing/matrix";
import type { BulkEditableServiceRow } from "@/types/bulk-pricing";

export type BulkPriceEditedMap = Record<
  string,
  {
    adult: string;
    child: string;
  }
>;

interface BulkPriceMatrixProps {
  services: BulkEditableServiceRow[];
  edits: BulkPriceEditedMap;
  codeEdits: Record<string, string>;
  canEdit: boolean;
  onUpdateCellEdit: (
    svc: BulkEditableServiceRow,
    paxIndex: number,
    field: "adult" | "child",
    value: string,
    currentAdultMinor: number | null,
    currentChildMinor: number | null,
  ) => void;
  onUpdateCodeEdit: (serviceId: string, value: string) => void;
  onApplyBatchEdits: (updates: PlannedPasteCellUpdate[]) => void;
  onResetServiceEdits: (svc: BulkEditableServiceRow) => void;
}

function levelKey(pricingRuleId: string, paxIndex: number): string {
  return `${pricingRuleId}:${paxIndex}`;
}

function minorToInputString(minor: number): string {
  return (minor / 100).toFixed(2);
}

function parseInputToMinor(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function BulkPriceMatrix({
  services,
  edits,
  codeEdits,
  canEdit,
  onUpdateCellEdit,
  onUpdateCodeEdit,
  onApplyBatchEdits,
  onResetServiceEdits,
}: BulkPriceMatrixProps) {
  const model = useMemo(() => buildBulkPriceMatrixModel(services), [services]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingPastePlan, setPendingPastePlan] = useState<MatrixPastePlan | null>(
    null,
  );
  const [applyingPaste, setApplyingPaste] = useState(false);
  const [converterTargetSvc, setConverterTargetSvc] =
    useState<BulkEditableServiceRow | null>(null);

  const handleApplyConverterToTour = (
    svc: BulkEditableServiceRow,
    result: Converted45PricingResult,
  ) => {
    const section = model.sections.find(
      (s) => s.service.serviceId === svc.serviceId,
    );
    if (!section) return;

    const updates: PlannedPasteCellUpdate[] = [];
    for (let paxIndex = 1; paxIndex <= 45; paxIndex += 1) {
      if (!section.configuredPaxIndexes.has(paxIndex)) continue;
      const lvl = section.levelsByPax.get(paxIndex) ?? null;
      const key = levelKey(svc.pricingRuleId, paxIndex);
      const existingEdit = edits[key];

      updates.push({
        rowOffset: 0,
        colOffset: paxIndex - 1,
        serviceId: svc.serviceId,
        serviceTitle: svc.title,
        pricingRuleId: svc.pricingRuleId,
        currencyCode: svc.currencyCode,
        paxIndex,
        paxType: "adult",
        currentAdultMinor: lvl ? lvl.adultPriceMinor : null,
        currentChildMinor: lvl ? lvl.childPriceMinor : null,
        previousValueFormatted:
          existingEdit?.adult ??
          (lvl ? minorToInputString(lvl.adultPriceMinor) : ""),
        newMinor: result.adultMinor[paxIndex - 1] ?? 0,
        newFormatted: result.adultFormatted[paxIndex - 1] ?? "0.00",
      });

      updates.push({
        rowOffset: 1,
        colOffset: paxIndex - 1,
        serviceId: svc.serviceId,
        serviceTitle: svc.title,
        pricingRuleId: svc.pricingRuleId,
        currencyCode: svc.currencyCode,
        paxIndex,
        paxType: "child",
        currentAdultMinor: lvl ? lvl.adultPriceMinor : null,
        currentChildMinor: lvl ? lvl.childPriceMinor : null,
        previousValueFormatted:
          existingEdit?.child ??
          (lvl ? minorToInputString(lvl.childPriceMinor) : ""),
        newMinor: result.childMinor[paxIndex - 1] ?? 0,
        newFormatted: result.childFormatted[paxIndex - 1] ?? "0.00",
      });
    }

    if (updates.length > 0) {
      onApplyBatchEdits(updates);
    }
  };

  const handlePricePaste = (
    event: React.ClipboardEvent<HTMLInputElement>,
    serviceId: string,
    paxType: "adult" | "child",
    paxIndex: number,
  ) => {
    const rawText = event.clipboardData.getData("text/plain");
    if (!rawText) return;

    event.preventDefault();
    const plan = planMatrixPaste({
      rawText,
      model,
      anchor: { serviceId, paxType, paxIndex },
      currentEdits: edits,
      canEdit,
    });

    if (plan.gridRows === 0 || plan.gridCols === 0) return;

    // Seamless direct apply for valid single-cell paste
    if (plan.isSingleCell && plan.canApply && plan.updates.length === 1) {
      onApplyBatchEdits(plan.updates);
      return;
    }

    // Multi-cell paste or any validation/permission issue → show preview modal
    setPendingPastePlan(plan);
  };

  const handleConfirmPaste = () => {
    if (!pendingPastePlan || !pendingPastePlan.canApply || applyingPaste) return;
    setApplyingPaste(true);
    try {
      onApplyBatchEdits(pendingPastePlan.updates);
      setPendingPastePlan(null);
    } finally {
      setApplyingPaste(false);
    }
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1500);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
  };

  if (services.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
        No matching configured services found for the applied filters.
      </div>
    );
  }

  const colCount = Math.max(model.columns.length, 1);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs">
      {/* Compact worksheet status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <strong className="text-slate-900">{services.length}</strong> tour(s) in matrix
          </span>
          <span className="text-slate-300">|</span>
          <span>
            <strong className="text-slate-900">{model.columns.length}</strong> pricing level
            column(s)
          </span>
          {canEdit ? (
            <>
              <span className="text-slate-300">|</span>
              <span className="text-[11px] text-slate-500">
                Excel/Sheets paste: click any price cell &amp; press Ctrl+V · Tour Code edits go through Draft &amp; Review
              </span>
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-amber-400 bg-amber-100" />
            Modified draft cell
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-300 bg-slate-100" />
            Not configured
          </span>
        </div>
      </div>

      {/* Bounded horizontal + vertical spreadsheet viewport */}
      <div className="max-h-[72vh] overflow-auto">
        <table className="w-max border-collapse text-xs">
          {/* Sticky top column ruler */}
          <thead className="sticky top-0 z-20">
            <tr className="bg-slate-800 text-white">
              <th
                scope="col"
                className="sticky left-0 z-30 w-[270px] min-w-[270px] max-w-[300px] border-b border-r border-slate-600 bg-slate-800 px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide"
              >
                Tour Code &amp; Pax Type
              </th>
              {model.columns.length > 0 ? (
                model.columns.map((col) => (
                  <th
                    key={col.paxIndex}
                    scope="col"
                    className="w-[66px] min-w-[66px] max-w-[74px] border-b border-r border-slate-600 px-1 py-1.5 text-center text-[11px] font-semibold tabular-nums"
                  >
                    {col.paxIndex} Pax
                  </th>
                ))
              ) : (
                <th
                  scope="col"
                  className="border-b border-slate-600 px-3 py-1.5 text-left text-[11px] font-semibold"
                >
                  Pricing Levels
                </th>
              )}
            </tr>
          </thead>

          {model.sections.map((section) => {
            const {
              service: svc,
              levelsByPax,
              configuredPaxIndexes,
              configuredPaxCount,
            } = section;

            // Count pending price edits in this tour section (both existing and empty configured slots)
            let sectionChangedCount = 0;
            for (const paxIndex of configuredPaxIndexes) {
              const key = levelKey(svc.pricingRuleId, paxIndex);
              const edited = edits[key];
              if (!edited) continue;
              const lvl = levelsByPax.get(paxIndex) ?? null;
              const propAdult = parseInputToMinor(edited.adult);
              const propChild = parseInputToMinor(edited.child);
              if (
                (propAdult !== null && propAdult !== (lvl?.adultPriceMinor ?? null)) ||
                (propChild !== null && propChild !== (lvl?.childPriceMinor ?? null))
              ) {
                sectionChangedCount += 1;
              }
            }

            const currentCodeValue =
              codeEdits[svc.serviceId] ?? svc.serviceCode ?? "";
            const isCodeChanged =
              currentCodeValue.trim() !== (svc.serviceCode ?? "");
            const totalSectionChanges =
              sectionChangedCount + (isCodeChanged ? 1 : 0);

            const compactId = formatCompactRecordId(svc.serviceId);
            const isCopied = copiedId === svc.serviceId;

            return (
              <tbody key={svc.serviceId} className="border-t-2 border-t-slate-400">
                {/* A. Tour Heading Row (includes Tour Name + compact Tour ID badge) */}
                <tr className="bg-amber-50/95">
                  <th
                    scope="colgroup"
                    colSpan={1 + colCount}
                    className="border-b border-slate-300 p-0 text-left font-normal"
                  >
                    <div className="sticky left-0 flex w-fit max-w-[90vw] flex-wrap items-center gap-x-2.5 gap-y-0.5 px-3 py-1.5">
                      <span className="text-[13px] font-bold text-slate-900">
                        {svc.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyId(svc.serviceId)}
                        title={`Tour ID: ${svc.serviceId} (click to copy full UUID)`}
                        aria-label={`Copy full Tour ID ${svc.serviceId}`}
                        className="inline-flex items-center gap-0.5 rounded bg-white/90 px-1 py-0 font-mono text-[9px] leading-tight font-medium text-slate-600 ring-1 ring-slate-300 transition hover:text-blue-700 hover:ring-blue-400"
                      >
                        <span className="text-slate-400">ID:</span>
                        <span>{compactId}</span>
                        <MaterialIcon
                          name={isCopied ? "check" : "content_copy"}
                          className={`text-[10px] ${isCopied ? "text-emerald-600" : "text-slate-400"}`}
                        />
                      </button>
                      <span className="text-[11px] text-slate-600">
                        {svc.destinationName}
                      </span>
                      <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 ring-1 ring-slate-300">
                        {svc.currencyCode}
                      </span>
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                        v{svc.pricingConfigVersion}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {svc.useGlobalDefaults ? "Global Defaults" : "Custom Config"}
                      </span>
                      {totalSectionChanges > 0 ? (
                        <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-950">
                          {totalSectionChanges} change{totalSectionChanges === 1 ? "" : "s"}
                        </span>
                      ) : null}
                      {canEdit ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConverterTargetSvc(svc)}
                            title={`Open 33+33 → 45+45 Price Converter for ${svc.title}`}
                            className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-blue-50 px-1.5 py-0 text-[9px] leading-tight font-semibold text-blue-800 transition hover:bg-blue-100"
                          >
                            <MaterialIcon name="calculate" className="text-[11px]" />
                            <span>33+33 → 45+45 Converter</span>
                          </button>
                          <button
                            type="button"
                            disabled={totalSectionChanges === 0}
                            onClick={() => onResetServiceEdits(svc)}
                            title={`Reset ${svc.title} price and code edits back to last saved values`}
                            className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0 text-[9px] leading-tight font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <MaterialIcon name="restart_alt" className="text-[11px]" />
                            <span>Reset</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </th>
                </tr>

                {configuredPaxCount === 0 ? (
                  <tr className="bg-white">
                    <td className="sticky left-0 z-10 w-[270px] min-w-[270px] max-w-[300px] border-b border-r border-slate-300 bg-emerald-50/70 px-2.5 py-1.5 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]">
                      {canEdit ? (
                        <input
                          type="text"
                          maxLength={80}
                          value={currentCodeValue}
                          placeholder="Set tour code..."
                          onChange={(e) => onUpdateCodeEdit(svc.serviceId, e.target.value)}
                          title={
                            isCodeChanged
                              ? `Live: ${svc.serviceCode ?? "Unset"} → Draft: ${currentCodeValue.trim() || "Unset"}`
                              : `Live: ${svc.serviceCode ?? "Unset"}`
                          }
                          aria-label={`Service code for ${svc.title}`}
                          className={`w-full rounded border px-2 py-0.5 font-mono text-[11px] font-semibold outline-none focus:ring-2 focus:ring-blue-400 ${
                            isCodeChanged
                              ? "border-amber-500 bg-amber-100/90 text-amber-950"
                              : "border-emerald-300 bg-white/95 text-slate-900"
                          }`}
                        />
                      ) : (
                        <span className="block truncate font-mono text-[11px] font-semibold text-emerald-950">
                          {svc.serviceCode ?? <span className="font-sans italic font-normal text-emerald-800/70">Unset</span>}
                        </span>
                      )}
                    </td>
                    <td
                      colSpan={colCount}
                      className="border-b border-slate-300 px-3 py-2 text-xs text-slate-500"
                    >
                      No pricing levels entered yet for this tour. Configure initial levels on
                      the tour&apos;s Pricing &amp; Availability page.
                    </td>
                  </tr>
                ) : (
                  <>
                    {/* B. Pricing Category / Group Header Row */}
                    <tr className="bg-emerald-100/90 text-emerald-950">
                      {/* Draft-backed Tour Code cell spanning the 2 green header rows */}
                      <th
                        scope="row"
                        rowSpan={2}
                        className="sticky left-0 z-10 w-[270px] min-w-[270px] max-w-[300px] border-b border-r border-slate-300 bg-emerald-100 px-2.5 py-1 text-left align-middle font-normal shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        <div className="mb-0.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-emerald-800/80">
                          <span>Tour Code</span>
                          {isCodeChanged ? (
                            <span className="rounded bg-amber-200 px-1 py-0 text-[9px] font-bold text-amber-950">
                              Draft
                            </span>
                          ) : null}
                        </div>
                        {canEdit ? (
                          <input
                            type="text"
                            maxLength={80}
                            value={currentCodeValue}
                            placeholder="Set tour code..."
                            onChange={(e) => onUpdateCodeEdit(svc.serviceId, e.target.value)}
                            title={
                              isCodeChanged
                                ? `Live: ${svc.serviceCode ?? "Unset"} → Draft: ${currentCodeValue.trim() || "Unset"}`
                                : `Live: ${svc.serviceCode ?? "Unset"}`
                            }
                            aria-label={`Service code for ${svc.title}`}
                            className={`w-full rounded border px-2 py-0.5 font-mono text-[11px] font-semibold placeholder:font-sans placeholder:font-normal placeholder:italic placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-400 ${
                              isCodeChanged
                                ? "border-amber-500 bg-amber-100/90 text-amber-950"
                                : "border-emerald-300 bg-white/95 text-slate-900"
                            }`}
                          />
                        ) : (
                          <span className="block truncate font-mono text-[11px] font-semibold text-emerald-950">
                            {svc.serviceCode ?? <span className="font-sans italic font-normal text-emerald-800/70">Unset</span>}
                          </span>
                        )}
                      </th>

                      <th
                        scope="colgroup"
                        colSpan={colCount}
                        className="border-b border-r border-slate-300 px-2 py-1 text-center text-[11px] font-semibold tracking-wide"
                      >
                        {svc.pricingRuleName} ({configuredPaxCount} configured level
                        {configuredPaxCount === 1 ? "" : "s"} · {svc.currencyCode})
                      </th>
                    </tr>

                    {/* C. Pricing Level Columns Row */}
                    <tr className="bg-emerald-50/90 text-emerald-950">
                      {model.columns.map((col) => {
                        const isConfigured = configuredPaxIndexes.has(col.paxIndex);
                        return (
                          <th
                            key={col.paxIndex}
                            scope="col"
                            className={`border-b border-r border-slate-300 px-2 py-1 text-center text-[11px] font-semibold tabular-nums ${
                              isConfigured ? "text-emerald-950" : "bg-slate-100/80 text-slate-400"
                            }`}
                          >
                            {col.paxIndex}
                          </th>
                        );
                      })}
                    </tr>

                    {/* D1. Adult Pricing Row */}
                    <tr className="bg-white hover:bg-slate-50/60">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 w-[270px] min-w-[270px] max-w-[300px] border-b border-r border-slate-300 bg-sky-50/95 px-3 py-1 text-left font-medium text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate font-mono text-[11px] ${
                              svc.serviceCode ? "text-slate-700" : "italic text-slate-400"
                            }`}
                            title={svc.serviceCode ?? "Service code not set"}
                          >
                            {svc.serviceCode ?? "Unset"}
                          </span>
                          <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-sky-900">
                            ADULT
                          </span>
                        </div>
                      </th>
                      {model.columns.map((col) => {
                        if (!configuredPaxIndexes.has(col.paxIndex)) {
                          return (
                            <td
                              key={col.paxIndex}
                              className="border-b border-r border-slate-200 bg-slate-100/70 px-2 py-1 text-right text-slate-300"
                              aria-label={`${svc.title} pax ${col.paxIndex} adult not configured`}
                            />
                          );
                        }

                        const lvl = levelsByPax.get(col.paxIndex) ?? null;
                        const key = levelKey(svc.pricingRuleId, col.paxIndex);
                        const edited = edits[key];
                        const adultStr =
                          edited?.adult ??
                          (lvl ? minorToInputString(lvl.adultPriceMinor) : "");
                        const propAdultMinor = parseInputToMinor(adultStr);
                        const origAdultMinor = lvl ? lvl.adultPriceMinor : null;
                        const isChanged =
                          propAdultMinor !== null && propAdultMinor !== origAdultMinor;
                        const liveFormatted = lvl
                          ? `${svc.currencyCode} ${minorToInputString(lvl.adultPriceMinor)}`
                          : "Empty";

                        return (
                          <td
                            key={col.paxIndex}
                            title={
                              isChanged
                                ? `Live: ${liveFormatted} → Draft: ${svc.currencyCode} ${adultStr}`
                                : `Live: ${liveFormatted}`
                            }
                            className={`border-b border-r border-slate-300 p-0 ${
                              isChanged ? "bg-amber-100/80" : "bg-white"
                            }`}
                          >
                            {canEdit ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="—"
                                aria-label={`${svc.title} level ${col.paxIndex} proposed adult price`}
                                value={adultStr}
                                onPaste={(e) =>
                                  handlePricePaste(e, svc.serviceId, "adult", col.paxIndex)
                                }
                                onChange={(e) =>
                                  onUpdateCellEdit(
                                    svc,
                                    col.paxIndex,
                                    "adult",
                                    e.target.value,
                                    origAdultMinor,
                                    lvl ? lvl.childPriceMinor : null,
                                  )
                                }
                                className={`w-full min-w-[62px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none bg-transparent px-1.5 py-1 text-right text-[12px] tabular-nums placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500 ${
                                  isChanged
                                    ? "font-semibold text-amber-950"
                                    : "text-slate-900"
                                }`}
                              />
                            ) : (
                              <div className="px-1.5 py-1 text-right text-[12px] tabular-nums text-slate-900">
                                {lvl ? minorToInputString(lvl.adultPriceMinor) : "—"}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>

                    {/* D2. Child Pricing Row */}
                    <tr className="bg-white hover:bg-slate-50/60">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 w-[270px] min-w-[270px] max-w-[300px] border-b border-r border-slate-300 bg-sky-50/95 px-3 py-1 text-left font-medium text-slate-800 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate font-mono text-[11px] ${
                              svc.serviceCode ? "text-slate-700" : "italic text-slate-400"
                            }`}
                            title={svc.serviceCode ?? "Service code not set"}
                          >
                            {svc.serviceCode ?? "Unset"}
                          </span>
                          <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-indigo-900">
                            CHILD
                          </span>
                        </div>
                      </th>
                      {model.columns.map((col) => {
                        if (!configuredPaxIndexes.has(col.paxIndex)) {
                          return (
                            <td
                              key={col.paxIndex}
                              className="border-b border-r border-slate-200 bg-slate-100/70 px-2 py-1 text-right text-slate-300"
                              aria-label={`${svc.title} pax ${col.paxIndex} child not configured`}
                            />
                          );
                        }

                        const lvl = levelsByPax.get(col.paxIndex) ?? null;
                        const key = levelKey(svc.pricingRuleId, col.paxIndex);
                        const edited = edits[key];
                        const childStr =
                          edited?.child ??
                          (lvl ? minorToInputString(lvl.childPriceMinor) : "");
                        const propChildMinor = parseInputToMinor(childStr);
                        const origChildMinor = lvl ? lvl.childPriceMinor : null;
                        const isChanged =
                          propChildMinor !== null && propChildMinor !== origChildMinor;
                        const liveFormatted = lvl
                          ? `${svc.currencyCode} ${minorToInputString(lvl.childPriceMinor)}`
                          : "Empty";

                        return (
                          <td
                            key={col.paxIndex}
                            title={
                              isChanged
                                ? `Live: ${liveFormatted} → Draft: ${svc.currencyCode} ${childStr}`
                                : `Live: ${liveFormatted}`
                            }
                            className={`border-b border-r border-slate-300 p-0 ${
                              isChanged ? "bg-amber-100/80" : "bg-white"
                            }`}
                          >
                            {canEdit ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="—"
                                aria-label={`${svc.title} level ${col.paxIndex} proposed child price`}
                                value={childStr}
                                onPaste={(e) =>
                                  handlePricePaste(e, svc.serviceId, "child", col.paxIndex)
                                }
                                onChange={(e) =>
                                  onUpdateCellEdit(
                                    svc,
                                    col.paxIndex,
                                    "child",
                                    e.target.value,
                                    lvl ? lvl.adultPriceMinor : null,
                                    origChildMinor,
                                  )
                                }
                                className={`w-full min-w-[62px] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none bg-transparent px-1.5 py-1 text-right text-[12px] tabular-nums placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500 ${
                                  isChanged
                                    ? "font-semibold text-amber-950"
                                    : "text-slate-900"
                                }`}
                              />
                            ) : (
                              <div className="px-1.5 py-1 text-right text-[12px] tabular-nums text-slate-900">
                                {lvl ? minorToInputString(lvl.childPriceMinor) : "—"}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </>
                )}
              </tbody>
            );
          })}
        </table>
      </div>

      {pendingPastePlan ? (
        <BulkPricePastePreviewModal
          plan={pendingPastePlan}
          isApplying={applyingPaste}
          onConfirm={handleConfirmPaste}
          onCancel={() => setPendingPastePlan(null)}
        />
      ) : null}

      {converterTargetSvc ? (
        <PriceConverter33To45Modal
          open
          targetLabel={`${converterTargetSvc.title}${
            converterTargetSvc.serviceCode
              ? ` (${converterTargetSvc.serviceCode})`
              : ""
          }`}
          currencyCode={converterTargetSvc.currencyCode}
          onApply={(result) =>
            handleApplyConverterToTour(converterTargetSvc, result)
          }
          onClose={() => setConverterTargetSvc(null)}
        />
      ) : null}
    </div>
  );
}
