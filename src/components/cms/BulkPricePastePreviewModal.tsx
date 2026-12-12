"use client";

import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { MatrixPastePlan } from "@/lib/engines/bulk-pricing/clipboard";

interface BulkPricePastePreviewModalProps {
  plan: MatrixPastePlan;
  isApplying: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function BulkPricePastePreviewModal({
  plan,
  isApplying,
  onConfirm,
  onCancel,
}: BulkPricePastePreviewModalProps) {
  const hasIssues = plan.issues.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-preview-title"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="paste-preview-title"
              className="text-base font-bold text-slate-900"
            >
              Excel Paste Preview &amp; Validation
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Pasted range: <strong>{plan.gridRows}</strong> row(s) ×{" "}
              <strong>{plan.gridCols}</strong> column(s) ·{" "}
              <strong>{plan.updates.length}</strong> cell(s) ready to update
              {plan.emptyCount > 0 ? ` · ${plan.emptyCount} empty cell(s) skipped` : ""}
              . Values apply to your editable draft only — live prices remain unchanged
              until approved.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isApplying}
            aria-label="Close paste preview"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <MaterialIcon name="close" className="text-[20px]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {hasIssues ? (
            <div
              className="rounded-lg border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900"
              role="alert"
            >
              <div className="flex items-center gap-2 font-semibold">
                <MaterialIcon name="error" className="text-[18px] text-rose-600" />
                <span>
                  Paste blocked: {plan.issues.length} issue(s) found. No cells have been
                  modified.
                </span>
              </div>
              <p className="mt-1 text-rose-800">
                Fix the copied selection in Excel/Sheets and paste again. Partial updates
                are prevented to protect pricing accuracy.
              </p>
              <ul className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto border-t border-rose-200 pt-2">
                {plan.issues.map((issue, idx) => (
                  <li
                    key={`${issue.rowOffset}:${issue.colOffset}:${idx}`}
                    className="rounded bg-white/80 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-mono font-semibold text-rose-800">
                      [R{issue.rowOffset + 1}, C{issue.colOffset + 1}]
                    </span>{" "}
                    <strong className="text-slate-900">{issue.targetLabel}</strong>
                    {issue.rawValue ? (
                      <>
                        {" "}
                        — value{" "}
                        <code className="rounded bg-rose-100 px-1 py-0.5 text-rose-900">
                          {issue.rawValue}
                        </code>
                      </>
                    ) : null}
                    : {issue.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {plan.updates.length > 0 ? (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Proposed Draft Updates ({plan.updates.length})
              </h3>
              <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-left font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Tour</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Level</th>
                      <th className="px-3 py-2 text-right">Current</th>
                      <th className="px-3 py-2 text-right">New Pasted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {plan.updates.map((u) => {
                      const changed = u.previousValueFormatted !== u.newFormatted;
                      return (
                        <tr
                          key={`${u.pricingRuleId}:${u.paxType}:${u.paxIndex}`}
                          className={changed ? "bg-amber-50/50" : undefined}
                        >
                          <td className="max-w-[220px] truncate px-3 py-1.5 font-medium text-slate-900">
                            {u.serviceTitle}
                          </td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                u.paxType === "adult"
                                  ? "bg-sky-100 text-sky-900"
                                  : "bg-indigo-100 text-indigo-900"
                              }`}
                            >
                              {u.paxType.toUpperCase()}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 tabular-nums text-slate-700">
                            {u.paxIndex} Pax
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">
                            {u.previousValueFormatted
                              ? `${u.currencyCode} ${u.previousValueFormatted}`
                              : "Empty"}
                          </td>
                          <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-blue-700">
                            {u.currencyCode} {u.newFormatted}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : !hasIssues ? (
            <p className="text-xs text-slate-500">
              The copied range only contained empty cells. Nothing to update.
            </p>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            disabled={isApplying}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!plan.canApply || isApplying}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isApplying ? (
              <>
                <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                <span>Applying...</span>
              </>
            ) : (
              <span>
                Apply {plan.updates.length} Cell{plan.updates.length === 1 ? "" : "s"} to
                Draft
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
