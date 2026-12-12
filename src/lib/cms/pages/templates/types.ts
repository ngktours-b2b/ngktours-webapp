import type { ComponentType } from "react";
import type {
  CmsPageSectionSettings,
  CmsSectionTemplateKey,
  PageRenderContext,
} from "@/types/cms-pages";

export type SectionSettingsFieldType =
  | "text"
  | "textarea"
  | "number"
  | "boolean"
  | "select"
  | "destination_select"
  | "destination_multi";

export type SectionSettingsField = {
  name: string;
  label: string;
  type: SectionSettingsFieldType;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
};

export type SectionTemplateDefinition = {
  key: CmsSectionTemplateKey;
  displayName: string;
  description: string;
  category: "hero" | "catalog" | "content" | "promo" | "misc";
  allowMultiple: boolean;
  usesPageContext?: Array<"destination">;
  /** Show CMS notice that product selection is mock-backed. */
  mockProductSource?: boolean;
  defaultSettings: CmsPageSectionSettings;
  settingsFields: SectionSettingsField[];
  validateSettings: (
    raw: unknown,
  ) => { ok: true; settings: CmsPageSectionSettings } | { ok: false; error: string };
  Component: ComponentType<{
    settings: CmsPageSectionSettings;
    context: PageRenderContext;
  }>;
};
