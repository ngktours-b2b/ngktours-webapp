"use client";

import type { SectionSettingsField } from "@/lib/cms/pages/templates/types";
import type { CmsDestination } from "@/types/media";
import type { CmsPageSectionSettings } from "@/types/cms-pages";

type Props = {
  fields: SectionSettingsField[];
  settings: CmsPageSectionSettings;
  destinations: CmsDestination[];
  disabled?: boolean;
  onChange: (next: CmsPageSectionSettings) => void;
};

const controlClassName =
  "mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

function readString(settings: CmsPageSectionSettings, name: string): string {
  const value = settings[name];
  return typeof value === "string" ? value : "";
}

function readNumber(settings: CmsPageSectionSettings, name: string): number | "" {
  const value = settings[name];
  return typeof value === "number" && Number.isFinite(value) ? value : "";
}

function readBoolean(settings: CmsPageSectionSettings, name: string): boolean {
  return settings[name] === true;
}

function readStringArray(settings: CmsPageSectionSettings, name: string): string[] {
  const value = settings[name];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function SectionSettingsForm({
  fields,
  settings,
  destinations,
  disabled = false,
  onChange,
}: Props) {
  const setValue = (name: string, value: unknown) => {
    onChange({ ...settings, [name]: value });
  };

  return (
    <div className="cms-page-settings mt-3 space-y-3 border-t border-slate-200 pt-3">
      {fields.map((field) => {
        if (field.type === "textarea") {
          return (
            <label key={field.name} className="block">
              <span className="block text-xs font-semibold text-slate-700">{field.label}</span>
              <textarea
                className={`${controlClassName} min-h-24 resize-y`}
                value={readString(settings, field.name)}
                disabled={disabled}
                onChange={(event) => setValue(field.name, event.target.value)}
              />
              {field.helpText ? (
                <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
              ) : null}
            </label>
          );
        }

        if (field.type === "number") {
          return (
            <label key={field.name} className="block">
              <span className="block text-xs font-semibold text-slate-700">{field.label}</span>
              <input
                type="number"
                className={controlClassName}
                value={readNumber(settings, field.name)}
                min={field.min}
                max={field.max}
                disabled={disabled}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setValue(field.name, Number.isFinite(next) ? next : field.min ?? 0);
                }}
              />
              {field.helpText ? (
                <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
              ) : null}
            </label>
          );
        }

        if (field.type === "boolean") {
          return (
            <label
              key={field.name}
              className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                checked={readBoolean(settings, field.name)}
                disabled={disabled}
                onChange={(event) => setValue(field.name, event.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-800">{field.label}</span>
                {field.helpText ? (
                  <span className="mt-0.5 block text-xs text-slate-500">{field.helpText}</span>
                ) : null}
              </span>
            </label>
          );
        }

        if (field.type === "select" || field.type === "destination_select") {
          const options =
            field.type === "destination_select"
              ? [
                  { value: "", label: "All destinations" },
                  ...destinations.map((destination) => ({
                    value: destination.slug,
                    label: destination.name,
                  })),
                ]
              : (field.options ?? []);

          return (
            <label key={field.name} className="block">
              <span className="block text-xs font-semibold text-slate-700">{field.label}</span>
              <select
                className={controlClassName}
                value={readString(settings, field.name)}
                disabled={disabled}
                onChange={(event) => setValue(field.name, event.target.value)}
              >
                {options.map((option) => (
                  <option key={option.value || "__all"} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {field.helpText ? (
                <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
              ) : null}
            </label>
          );
        }

        if (field.type === "destination_multi") {
          const selected = new Set(readStringArray(settings, field.name));
          return (
            <div key={field.name} className="block">
              <span className="block text-xs font-semibold text-slate-700">{field.label}</span>
              <div className="cms-page-multi mt-1 max-h-48 space-y-1.5 overflow-auto rounded-lg border border-slate-200 bg-white px-3 py-2">
                {destinations.length === 0 ? (
                  <p className="text-xs text-slate-500">No active destinations available.</p>
                ) : (
                  destinations.map((destination) => {
                    const checked = selected.has(destination.id);
                    return (
                      <label
                        key={destination.id}
                        className="flex items-center gap-2 text-sm text-slate-700"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          checked={checked}
                          disabled={disabled}
                          onChange={(event) => {
                            const next = new Set(selected);
                            if (event.target.checked) next.add(destination.id);
                            else next.delete(destination.id);
                            setValue(field.name, Array.from(next));
                          }}
                        />
                        <span>
                          {destination.name}
                          {destination.countryCode ? ` (${destination.countryCode})` : ""}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              {field.helpText ? (
                <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
              ) : null}
            </div>
          );
        }

        return (
          <label key={field.name} className="block">
            <span className="block text-xs font-semibold text-slate-700">{field.label}</span>
            <input
              type="text"
              className={controlClassName}
              value={readString(settings, field.name)}
              disabled={disabled}
              onChange={(event) => setValue(field.name, event.target.value)}
            />
            {field.helpText ? (
              <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
            ) : null}
          </label>
        );
      })}
    </div>
  );
}
