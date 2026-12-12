"use client";

import { useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  CONVERTER_INPUT_COUNT,
  parseConverterClipboard,
  validateAndConvert33To45,
  type Converted45PricingResult,
} from "@/lib/engines/pricing/price-converter-33-to-45";

interface PriceConverter33To45ModalProps {
  open: boolean;
  targetLabel: string;
  currencyCode: string;
  onApply: (result: Converted45PricingResult) => void;
  onClose: () => void;
}

function empty33(): string[] {
  return Array.from({ length: CONVERTER_INPUT_COUNT }, () => "");
}

function countFilled(values: readonly string[]): number {
  return values.filter((v) => v.trim().length > 0).length;
}

export function PriceConverter33To45Modal({
  open,
  targetLabel,
  currencyCode,
  onApply,
  onClose,
}: PriceConverter33To45ModalProps) {
  const [adultInputs, setAdultInputs] = useState<string[]>(empty33);
  const [childInputs, setChildInputs] = useState<string[]>(empty33);
  const [converted, setConverted] = useState<Converted45PricingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const adultFilled = countFilled(adultInputs);
  const childFilled = countFilled(childInputs);

  const updateCell = (
    category: "adult" | "child",
    index: number,
    value: string,
  ) => {
    setConverted(null);
    setError(null);
    if (category === "adult") {
      setAdultInputs((prev) => prev.map((v, i) => (i === index ? value : v)));
    } else {
      setChildInputs((prev) => prev.map((v, i) => (i === index ? value : v)));
    }
  };

  const handlePaste = (
    event: React.ClipboardEvent<HTMLInputElement>,
    category: "adult" | "child",
    startIndex: number,
  ) => {
    const rawText = event.clipboardData.getData("text/plain");
    if (!rawText) return;

    const { flat, twoRowPair } = parseConverterClipboard(rawText);
    if (flat.length <= 1 && !twoRowPair) return; // let browser handle single-cell paste naturally

    event.preventDefault();
    setConverted(null);
    setError(null);

    // 2-row horizontal paste into Adult populates both Adult and Child in one step
    if (category === "adult" && twoRowPair) {
      const adultOffset =
        twoRowPair.adult.length === CONVERTER_INPUT_COUNT ? 0 : startIndex;
      const childOffset =
        twoRowPair.child.length === CONVERTER_INPUT_COUNT ? 0 : startIndex;

      setAdultInputs((prev) => {
        const next = [...prev];
        for (let i = 0; i < twoRowPair.adult.length; i += 1) {
          const idx = adultOffset + i;
          if (idx >= CONVERTER_INPUT_COUNT) break;
          next[idx] = (twoRowPair.adult[i] ?? "").trim();
        }
        return next;
      });
      setChildInputs((prev) => {
        const next = [...prev];
        for (let i = 0; i < twoRowPair.child.length; i += 1) {
          const idx = childOffset + i;
          if (idx >= CONVERTER_INPUT_COUNT) break;
          next[idx] = (twoRowPair.child[i] ?? "").trim();
        }
        return next;
      });
      return;
    }

    const offset = flat.length === CONVERTER_INPUT_COUNT ? 0 : startIndex;
    const setter = category === "adult" ? setAdultInputs : setChildInputs;
    setter((prev) => {
      const next = [...prev];
      for (let i = 0; i < flat.length; i += 1) {
        const idx = offset + i;
        if (idx >= CONVERTER_INPUT_COUNT) break;
        next[idx] = (flat[i] ?? "").trim();
      }
      return next;
    });
  };

  const handleConvert = () => {
    setError(null);
    const result = validateAndConvert33To45(adultInputs, childInputs);
    if (!result.ok) {
      setConverted(null);
      setError(result.error);
      return;
    }
    setConverted(result.data);
  };

  const handleApply = () => {
    if (!converted) return;
    onApply(converted);
    onClose();
  };

  const handleResetAll = () => {
    setAdultInputs(empty33());
    setChildInputs(empty33());
    setConverted(null);
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="converter-33-45-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <MaterialIcon
                name="calculate"
                className="!text-[20px] text-blue-600"
              />
              <h2
                id="converter-33-45-title"
                className="text-base font-semibold text-slate-900"
              >
                33+33 → 45+45 Price Converter
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Target:{" "}
              <strong className="font-semibold text-slate-900">
                {targetLabel}
              </strong>{" "}
              · Currency:{" "}
              <span className="font-mono font-semibold text-slate-800">
                {currencyCode}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Mapping: 1–30 direct · 31–35 repeat #31 (×5) · 36–41 repeat #32 (×6) · 42–45 repeat #33 (×4)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close converter"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <MaterialIcon name="close" className="!text-[20px]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {error ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          ) : null}

          {/* A. Adult 33 Values Input Grid */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-sky-900">
                  ADULT
                </span>
                <h3 className="text-xs font-semibold text-slate-900">
                  Adult — 33 Values
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                    adultFilled === CONVERTER_INPUT_COUNT
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {adultFilled} / {CONVERTER_INPUT_COUNT}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span>Paste horizontal or vertical Excel range into cell #1</span>
                <button
                  type="button"
                  onClick={() => {
                    setAdultInputs(empty33());
                    setConverted(null);
                    setError(null);
                  }}
                  className="font-medium text-slate-600 underline hover:text-slate-900"
                >
                  Clear Adult
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-max border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white">
                    {adultInputs.map((_, idx) => (
                      <th
                        key={idx}
                        scope="col"
                        className="w-[64px] min-w-[64px] border-b border-r border-slate-600 px-1 py-1 text-center text-[11px] font-semibold tabular-nums"
                      >
                        #{idx + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    {adultInputs.map((val, idx) => (
                      <td
                        key={idx}
                        className="border-r border-slate-300 p-0"
                      >
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="—"
                          aria-label={`Adult input value ${idx + 1}`}
                          value={val}
                          onPaste={(e) => handlePaste(e, "adult", idx)}
                          onChange={(e) =>
                            updateCell("adult", idx, e.target.value)
                          }
                          className="w-full min-w-[62px] bg-transparent px-1.5 py-1.5 text-right text-[12px] tabular-nums text-slate-900 placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500"
                        />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* A2. Child 33 Values Input Grid */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-indigo-900">
                  CHILD
                </span>
                <h3 className="text-xs font-semibold text-slate-900">
                  Child — 33 Values
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                    childFilled === CONVERTER_INPUT_COUNT
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {childFilled} / {CONVERTER_INPUT_COUNT}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span>Paste horizontal or vertical Excel range into cell #1</span>
                <button
                  type="button"
                  onClick={() => {
                    setChildInputs(empty33());
                    setConverted(null);
                    setError(null);
                  }}
                  className="font-medium text-slate-600 underline hover:text-slate-900"
                >
                  Clear Child
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-300">
              <table className="w-max border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white">
                    {childInputs.map((_, idx) => (
                      <th
                        key={idx}
                        scope="col"
                        className="w-[64px] min-w-[64px] border-b border-r border-slate-600 px-1 py-1 text-center text-[11px] font-semibold tabular-nums"
                      >
                        #{idx + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    {childInputs.map((val, idx) => (
                      <td
                        key={idx}
                        className="border-r border-slate-300 p-0"
                      >
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="—"
                          aria-label={`Child input value ${idx + 1}`}
                          value={val}
                          onPaste={(e) => handlePaste(e, "child", idx)}
                          onChange={(e) =>
                            updateCell("child", idx, e.target.value)
                          }
                          className="w-full min-w-[62px] bg-transparent px-1.5 py-1.5 text-right text-[12px] tabular-nums text-slate-900 placeholder:text-slate-300 outline-none focus:bg-blue-50/70 focus:ring-2 focus:ring-inset focus:ring-blue-500"
                        />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* B. Convert Trigger Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs text-slate-600">
              Click <strong>Convert to 45+45</strong> to validate all 33 Adult and 33 Child values and preview the expanded 45-level output before applying.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetAll}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={handleConvert}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <MaterialIcon name="sync_alt" className="!text-[16px]" />
                Convert to 45+45
              </button>
            </div>
          </div>

          {/* C. Converted 45+45 Preview */}
          {converted ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MaterialIcon
                    name="check_circle"
                    className="!text-[18px] text-emerald-600"
                  />
                  <h3 className="text-xs font-semibold text-slate-900">
                    Converted Preview — 45 Adult &amp; 45 Child Levels ({currencyCode})
                  </h3>
                </div>
                <span className="text-[11px] text-slate-500">
                  Highlighted columns (31–45) are expanded from inputs #31, #32, and #33
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-emerald-300 bg-white">
                <table className="w-max border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white">
                      <th
                        scope="col"
                        className="sticky left-0 z-10 w-[90px] min-w-[90px] border-b border-r border-slate-600 bg-slate-800 px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase"
                      >
                        Pax Type
                      </th>
                      {converted.adultFormatted.map((_, idx) => (
                        <th
                          key={idx}
                          scope="col"
                          className={`w-[64px] min-w-[64px] border-b border-r border-slate-600 px-1 py-1.5 text-center text-[11px] font-semibold tabular-nums ${
                            idx >= 30 ? "bg-emerald-900/90" : ""
                          }`}
                        >
                          {idx + 1} Pax
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="bg-white">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-b border-r border-slate-300 bg-sky-50 px-2.5 py-1.5 text-left"
                      >
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
                          ADULT
                        </span>
                      </th>
                      {converted.adultFormatted.map((val, idx) => (
                        <td
                          key={idx}
                          className={`border-b border-r border-slate-200 px-1.5 py-1.5 text-right text-[12px] tabular-nums text-slate-900 ${
                            idx >= 30 ? "bg-emerald-50/60 font-medium" : ""
                          }`}
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-white">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-r border-slate-300 bg-sky-50 px-2.5 py-1.5 text-left"
                      >
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900">
                          CHILD
                        </span>
                      </th>
                      {converted.childFormatted.map((val, idx) => (
                        <td
                          key={idx}
                          className={`border-r border-slate-200 px-1.5 py-1.5 text-right text-[12px] tabular-nums text-slate-900 ${
                            idx >= 30 ? "bg-emerald-50/60 font-medium" : ""
                          }`}
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-[11px] text-slate-500">
            Applying updates only the local matrix. Use the page&apos;s normal Save / Draft workflow to persist.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!converted}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <MaterialIcon name="done_all" className="!text-[16px]" />
              Apply to Matrix
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
