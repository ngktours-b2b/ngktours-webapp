"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  publishCmsPageAction,
  saveCmsPageDraftAction,
  type CmsPageActionState,
} from "@/app/cmsadmin/dashboard/content/pages/actions";
import { AddSectionModal } from "@/components/cms/pages/AddSectionModal";
import { SectionSettingsForm } from "@/components/cms/pages/settings/SectionSettingsForm";
import { PageSectionsRenderer } from "@/components/storefront/PageSectionsRenderer";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { featuredPackages } from "@/data/mock/featuredPackages";
import { featuredTourCards } from "@/data/mock/featuredTourCards";
import { StorefrontFeaturedCatalogProvider } from "@/lib/catalog/storefront-featured-catalog-context";
import {
  createSectionFromTemplate,
  validatePageSections,
} from "@/lib/cms/pages/validate-page-sections";
import { getSectionTemplate } from "@/lib/cms/pages/templates/registry";
import { getRouteBinding } from "@/lib/cms/pages/route-bindings";
import type { CmsDestination } from "@/types/media";
import type {
  CmsPageEditorRecord,
  CmsPageSection,
  CmsSectionTemplateKey,
} from "@/types/cms-pages";
import "@/styles/pages/cms/page-editor.css";

type Props = {
  page: CmsPageEditorRecord;
  destinations: CmsDestination[];
};

function moveSection(sections: CmsPageSection[], id: string, direction: -1 | 1): CmsPageSection[] {
  const index = sections.findIndex((section) => section.id === id);
  if (index < 0) return sections;
  const target = index + direction;
  if (target < 0 || target >= sections.length) return sections;
  const next = sections.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function PageSectionEditorClient({ page, destinations }: Props) {
  const [sections, setSections] = useState<CmsPageSection[]>(page.draftSections);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    page.draftSections[0]?.id ?? null,
  );
  const [status, setStatus] = useState(page.status);
  const [addOpen, setAddOpen] = useState(false);
  const [feedback, setFeedback] = useState<CmsPageActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const binding = getRouteBinding(page.slug);
  const selected = sections.find((section) => section.id === selectedSectionId) ?? null;
  const selectedTemplate = selected ? getSectionTemplate(selected.templateKey) : undefined;

  const disabledKeys = useMemo(() => {
    const counts = new Map<CmsSectionTemplateKey, number>();
    for (const section of sections) {
      counts.set(section.templateKey, (counts.get(section.templateKey) ?? 0) + 1);
    }
    const blocked = new Set<CmsSectionTemplateKey>();
    for (const [key, count] of counts) {
      const template = getSectionTemplate(key);
      if (template && !template.allowMultiple && count >= 1) {
        blocked.add(key);
      }
    }
    return blocked;
  }, [sections]);

  const applyLocalValidation = (next: CmsPageSection[]) => {
    const validated = validatePageSections(next);
    if (!validated.ok) {
      setFeedback({ ok: false, message: null, error: validated.error });
      return false;
    }
    setSections(validated.sections);
    setFeedback(null);
    return true;
  };

  const updateSelectedSettings = (settings: CmsPageSection["settings"]) => {
    if (!selected) return;
    const next = sections.map((section) =>
      section.id === selected.id ? { ...section, settings } : section,
    );
    setSections(next);
  };

  const addSection = (templateKey: CmsSectionTemplateKey) => {
    const created = createSectionFromTemplate(templateKey, crypto.randomUUID());
    if (!created) {
      setFeedback({ ok: false, message: null, error: "Unable to create that section." });
      return;
    }
    const next = [...sections, created];
    if (!applyLocalValidation(next)) return;
    setSelectedSectionId(created.id);
  };

  const saveDraft = () => {
    startTransition(async () => {
      const result = await saveCmsPageDraftAction(page.slug, sections);
      setFeedback(result);
      if (result.ok && result.page) {
        setSections(result.page.draftSections);
        setStatus(result.page.status);
      }
    });
  };

  const publish = () => {
    startTransition(async () => {
      const saveResult = await saveCmsPageDraftAction(page.slug, sections);
      if (!saveResult.ok) {
        setFeedback(saveResult);
        return;
      }
      if (saveResult.page) {
        setSections(saveResult.page.draftSections);
      }
      const result = await publishCmsPageAction(page.slug);
      setFeedback(result);
      if (result.ok && result.page) {
        setSections(result.page.draftSections);
        setStatus(result.page.status);
      }
    });
  };

  return (
    <div className="cms-page-editor">
      <div className="cms-page-editor__toolbar">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/cmsadmin/dashboard/content/pages"
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              <MaterialIcon name="arrow_back" className="text-[16px]" />
              Pages
            </Link>
            <span className="text-slate-300">/</span>
            <h1 className="text-lg font-semibold text-slate-900">Edit Page</h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {page.title}
            <span className="mx-1.5 text-slate-300">·</span>
            <code className="rounded bg-slate-100 px-1 text-xs">{page.slug}</code>
            {binding ? (
              <>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>{binding.pathPattern}</span>
              </>
            ) : null}
            <span className="mx-1.5 text-slate-300">·</span>
            <span className="capitalize">{status}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={saveDraft}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <MaterialIcon name="save" className="text-[18px]" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={publish}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
          >
            <MaterialIcon name="publish" className="text-[18px]" />
            Publish
          </button>
        </div>
      </div>

      {page.pageKind === "dynamic_template" ? (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
          This is a dynamic template page. Storefront destination detail routes reuse these
          sections with the active destination as page context.
        </div>
      ) : null}

      {feedback?.message || feedback?.error ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.message || feedback.error}
        </div>
      ) : null}

      <div className="cms-page-editor__body">
        <aside className="cms-page-editor__panel">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Header and footer are global site chrome and are not part of this page builder.
          </div>

          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Sections</h2>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              disabled={isPending}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <MaterialIcon name="add" className="text-[16px]" />
              Add Section
            </button>
          </div>

          <ul className="space-y-2">
            {sections.map((section, index) => {
              const template = getSectionTemplate(section.templateKey);
              const isSelected = section.id === selectedSectionId;
              return (
                <li key={section.id}>
                  <div
                    className={`cms-page-section-card ${isSelected ? "is-selected" : ""} ${
                      section.enabled ? "" : "is-disabled"
                    }`}
                  >
                    <button
                      type="button"
                      className="w-full text-start"
                      onClick={() => setSelectedSectionId(section.id)}
                    >
                      <p className="text-sm font-semibold text-slate-900">
                        {template?.displayName ?? section.templateKey}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{section.templateKey}</p>
                    </button>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={section.enabled}
                          disabled={isPending}
                          onChange={(event) => {
                            const next = sections.map((item) =>
                              item.id === section.id
                                ? { ...item, enabled: event.target.checked }
                                : item,
                            );
                            applyLocalValidation(next);
                          }}
                        />
                        Enabled
                      </label>

                      <button
                        type="button"
                        aria-label="Move section up"
                        disabled={isPending || index === 0}
                        onClick={() => setSections((current) => moveSection(current, section.id, -1))}
                        className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <MaterialIcon name="arrow_upward" className="text-[16px]" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move section down"
                        disabled={isPending || index === sections.length - 1}
                        onClick={() => setSections((current) => moveSection(current, section.id, 1))}
                        className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <MaterialIcon name="arrow_downward" className="text-[16px]" />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove section"
                        disabled={isPending}
                        onClick={() => {
                          const next = sections.filter((item) => item.id !== section.id);
                          applyLocalValidation(next);
                          if (selectedSectionId === section.id) {
                            setSelectedSectionId(next[0]?.id ?? null);
                          }
                        }}
                        className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      >
                        <MaterialIcon name="delete" className="text-[16px]" />
                      </button>
                    </div>

                    {isSelected && selectedTemplate ? (
                      <>
                        {selectedTemplate.mockProductSource ? (
                          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                            Product cards still use mock catalogue data until live inventory ships.
                          </p>
                        ) : null}
                        <SectionSettingsForm
                          fields={selectedTemplate.settingsFields}
                          settings={section.settings}
                          destinations={destinations}
                          disabled={isPending}
                          onChange={updateSelectedSettings}
                        />
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

        <section className="cms-page-editor__preview" aria-label="Live preview">
          <div className="cms-page-editor__preview-chrome">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Live preview</h2>
              <p className="text-xs text-slate-500">
                Updates as you edit · draft only until Publish
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Draft
            </span>
          </div>
          <div className="cms-page-editor__preview-scroll">
            <div className="cms-page-editor__preview-inner">
              <StorefrontFeaturedCatalogProvider
                value={{
                  canViewPrices: true,
                  tourCards: featuredTourCards,
                  packageCards: featuredPackages,
                }}
              >
                <PageSectionsRenderer
                  sections={sections}
                  context={{
                    pageSlug: page.slug,
                    pageKind: page.pageKind,
                    destinations,
                    mode: "preview",
                    selectedSectionId,
                  }}
                />
              </StorefrontFeaturedCatalogProvider>
            </div>
          </div>
        </section>
      </div>

      <AddSectionModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSelect={addSection}
        disabledKeys={disabledKeys}
      />
    </div>
  );
}
