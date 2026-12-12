import {
  getSectionTemplateMeta,
  isKnownTemplateKey,
} from "@/lib/cms/pages/templates/definitions";
import type { CmsPageSection, CmsSectionTemplateKey } from "@/types/cms-pages";

export type ValidateSectionsResult =
  | { ok: true; sections: CmsPageSection[] }
  | { ok: false; error: string };

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function validatePageSections(raw: unknown): ValidateSectionsResult {
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Page sections must be an array." };
  }

  if (raw.length > 40) {
    return { ok: false, error: "A page cannot have more than 40 sections." };
  }

  const seenIds = new Set<string>();
  const counts = new Map<CmsSectionTemplateKey, number>();
  const sections: CmsPageSection[] = [];

  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `Section ${index + 1} is invalid.` };
    }

    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const templateKey =
      typeof record.templateKey === "string" ? record.templateKey.trim() : "";
    const enabled = record.enabled;

    if (!id || !isUuidLike(id)) {
      return { ok: false, error: `Section ${index + 1} has an invalid id.` };
    }
    if (seenIds.has(id)) {
      return { ok: false, error: `Duplicate section id at position ${index + 1}.` };
    }
    seenIds.add(id);

    if (!isKnownTemplateKey(templateKey)) {
      return {
        ok: false,
        error: `Section ${index + 1} uses an unknown template (${templateKey || "empty"}).`,
      };
    }

    if (typeof enabled !== "boolean") {
      return { ok: false, error: `Section ${index + 1} must include an enabled flag.` };
    }

    const template = getSectionTemplateMeta(templateKey);
    if (!template) {
      return { ok: false, error: `Section ${index + 1} template is not registered.` };
    }

    const count = (counts.get(templateKey) ?? 0) + 1;
    counts.set(templateKey, count);
    if (!template.allowMultiple && count > 1) {
      return {
        ok: false,
        error: `Template "${template.displayName}" can only be added once.`,
      };
    }

    const validated = template.validateSettings(record.settings ?? {});
    if (!validated.ok) {
      return {
        ok: false,
        error: `Section ${index + 1} (${template.displayName}): ${validated.error}`,
      };
    }

    sections.push({
      id,
      templateKey,
      enabled,
      settings: validated.settings,
    });
  }

  return { ok: true, sections };
}

export function createSectionFromTemplate(
  templateKey: CmsSectionTemplateKey,
  id: string,
): CmsPageSection | null {
  const template = getSectionTemplateMeta(templateKey);
  if (!template) return null;
  const validated = template.validateSettings(template.defaultSettings);
  if (!validated.ok) return null;
  return {
    id,
    templateKey,
    enabled: true,
    settings: validated.settings,
  };
}
