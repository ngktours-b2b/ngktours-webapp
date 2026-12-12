"use client";

import { Modal } from "@/components/ui/Modal";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { listSectionTemplates } from "@/lib/cms/pages/templates/registry";
import type { CmsSectionTemplateKey } from "@/types/cms-pages";

type Props = {
  open: boolean;
  onClose: () => void;
  onSelect: (templateKey: CmsSectionTemplateKey) => void;
  disabledKeys?: Set<CmsSectionTemplateKey>;
};

export function AddSectionModal({ open, onClose, onSelect, disabledKeys }: Props) {
  const templates = listSectionTemplates();

  return (
    <Modal open={open} onClose={onClose} labelledBy="add-section-title" className="w-full max-w-lg">
      <div className="rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 id="add-section-title" className="text-sm font-semibold text-slate-900">
            Add section
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add section dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <MaterialIcon name="close" className="text-[18px]" />
          </button>
        </div>

        <ul className="max-h-[70vh] space-y-2 overflow-y-auto p-4">
          {templates.map((template) => {
            const blocked = disabledKeys?.has(template.key) ?? false;
            return (
              <li key={template.key}>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => {
                    if (blocked) return;
                    onSelect(template.key);
                    onClose();
                  }}
                  className={`flex w-full flex-col rounded-lg border px-3 py-2.5 text-start transition ${
                    blocked
                      ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400"
                      : "border-slate-200 bg-white text-slate-800 hover:border-blue-300 hover:bg-blue-50"
                  }`}
                >
                  <span className="text-sm font-semibold">{template.displayName}</span>
                  <span className="mt-0.5 text-xs text-slate-500">{template.description}</span>
                  {blocked ? (
                    <span className="mt-1 text-[11px] font-medium uppercase tracking-wide text-amber-700">
                      Already added (single-use template)
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
