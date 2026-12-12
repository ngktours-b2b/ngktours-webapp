import { validatePageSections } from "@/lib/cms/pages/validate-page-sections";
import type {
  CmsPageEditorRecord,
  CmsPageKind,
  CmsPageListItem,
  CmsPageStatus,
  CmsPageContextType,
} from "@/types/cms-pages";

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseKind(value: unknown): CmsPageKind {
  return value === "dynamic_template" ? "dynamic_template" : "standard";
}

function parseStatus(value: unknown): CmsPageStatus {
  return value === "published" ? "published" : "draft";
}

function parseContext(value: unknown): CmsPageContextType | null {
  return value === "destination" ? "destination" : null;
}

export function parseCmsPageList(raw: unknown): CmsPageListItem[] {
  const root = asObject(raw);
  const pages = root && Array.isArray(root.pages) ? root.pages : Array.isArray(raw) ? raw : [];
  const items: CmsPageListItem[] = [];

  for (const entry of pages) {
    const row = asObject(entry);
    if (!row) continue;
    if (typeof row.id !== "string" || typeof row.slug !== "string") continue;
    items.push({
      id: row.id,
      slug: row.slug,
      title: typeof row.title === "string" ? row.title : row.slug,
      pageKind: parseKind(row.page_kind),
      contextType: parseContext(row.context_type),
      status: parseStatus(row.status),
      updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
      publishedAt: typeof row.published_at === "string" ? row.published_at : null,
    });
  }

  return items;
}

export function parseCmsPageEditor(raw: unknown): CmsPageEditorRecord | null {
  const row = asObject(raw);
  if (!row || row.ok === false) return null;
  if (typeof row.id !== "string" || typeof row.slug !== "string") return null;

  const draft = validatePageSections(row.draft_sections);
  const published = validatePageSections(row.published_sections);
  if (!draft.ok) return null;

  return {
    id: row.id,
    slug: row.slug,
    title: typeof row.title === "string" ? row.title : row.slug,
    pageKind: parseKind(row.page_kind),
    contextType: parseContext(row.context_type),
    status: parseStatus(row.status),
    draftSections: draft.sections,
    publishedSections: published.ok ? published.sections : [],
    publishedAt: typeof row.published_at === "string" ? row.published_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
  };
}
