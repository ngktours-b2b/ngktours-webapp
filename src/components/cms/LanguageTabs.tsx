"use client";

import { useMemo, useState, type ReactNode } from "react";
import { translationCompleteness } from "@/lib/i18n/translations";
import type { PublicLanguage } from "@/types/locales";
import type {
  TranslationMap,
  TranslatableFieldDef,
  TranslatableFieldRegistry,
} from "@/types/translations";
import { DEFAULT_FALLBACK_LANGUAGE_CODE } from "@/types/locales";

type Props = {
  languages: PublicLanguage[];
  registry: TranslatableFieldRegistry;
  englishValues: Record<string, unknown>;
  translations: TranslationMap;
  disabled?: boolean;
  fieldsClassName?: string;
  /** Tighter tabs/fields for dense surfaces such as gallery cards. */
  compact?: boolean;
  onEnglishChange: (field: string, value: unknown) => void;
  onTranslationChange: (locale: string, field: string, value: unknown) => void;
  renderField: (options: {
    field: TranslatableFieldDef;
    locale: string;
    value: unknown;
    onChange: (value: unknown) => void;
    disabled: boolean;
  }) => ReactNode;
};

/**
 * Reusable CMS language-tab shell for future service Add/Edit screens.
 * One service record — tabs edit English columns or translations[locale] only.
 * Shared commercial/operational fields must stay outside this component.
 */
export function LanguageTabs({
  languages,
  registry,
  englishValues,
  translations,
  disabled = false,
  fieldsClassName = "space-y-3",
  compact = false,
  onEnglishChange,
  onTranslationChange,
  renderField,
}: Props) {
  const tabs = useMemo(() => {
    const enabled = languages
      .filter((language) => language.code)
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
    const hasEnglish = enabled.some(
      (language) => language.code === DEFAULT_FALLBACK_LANGUAGE_CODE,
    );
    if (!hasEnglish) {
      return [
        {
          code: DEFAULT_FALLBACK_LANGUAGE_CODE,
          name: "English",
          nativeName: "English",
          direction: "ltr" as const,
          isDefault: true,
          sortOrder: 0,
        },
        ...enabled,
      ];
    }
    return enabled;
  }, [languages]);

  const [activeLocale, setActiveLocale] = useState(
    tabs.find((tab) => tab.isDefault)?.code ?? DEFAULT_FALLBACK_LANGUAGE_CODE,
  );

  const active =
    tabs.find((tab) => tab.code === activeLocale) ?? tabs[0] ?? null;

  if (!active) {
    return null;
  }

  const isEnglish = active.code === DEFAULT_FALLBACK_LANGUAGE_CODE;
  const completeness = translationCompleteness({
    registry,
    english: englishValues,
    translations,
    locale: active.code,
  });

  return (
    <div className={compact ? "space-y-2" : "space-y-4"}>
      <div
        className={`flex flex-wrap border-b border-slate-200 ${compact ? "gap-1" : "gap-2"}`}
        role="tablist"
        aria-label="Content languages"
      >
        {tabs.map((tab) => {
          const tabCompleteness = translationCompleteness({
            registry,
            english: englishValues,
            translations,
            locale: tab.code,
          });
          const selected = tab.code === active.code;
          return (
            <button
              key={tab.code}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`inline-flex items-center border-b-2 font-medium ${
                compact
                  ? "gap-1 px-2 py-1.5 text-xs"
                  : "gap-2 px-3 py-2 text-sm"
              } ${
                selected
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
              onClick={() => setActiveLocale(tab.code)}
            >
              <span>{compact ? tab.code.toUpperCase() : tab.name}</span>
              {!compact ? (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                  {tab.code}
                </span>
              ) : null}
              <span className="text-[10px] text-slate-400">
                {tabCompleteness.filled}/{tabCompleteness.required}
              </span>
            </button>
          );
        })}
      </div>

      {!compact ? (
        <p className="text-xs text-slate-500">
          {isEnglish
            ? "English is the canonical source. Other language tabs store translations on the same service record."
            : completeness.isComplete
              ? "Required fields for this language are complete."
              : `Missing required fields: ${completeness.missingKeys.join(", ") || "none"}. Storefront falls back to English until complete.`}
        </p>
      ) : null}

      <div className={fieldsClassName} role="tabpanel">
        {registry.fields.map((field) => {
          const value = isEnglish
            ? englishValues[field.key]
            : translations[active.code]?.[field.key];
          return (
            <div key={`${active.code}:${field.key}`}>
              {renderField({
                field,
                locale: active.code,
                value,
                disabled,
                onChange: (next) => {
                  if (isEnglish) {
                    onEnglishChange(field.key, next);
                  } else {
                    onTranslationChange(active.code, field.key, next);
                  }
                },
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
