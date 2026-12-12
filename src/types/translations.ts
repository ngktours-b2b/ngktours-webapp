export type TranslationLocalePayload = Record<string, unknown>;

/** locale → field key → value (strings, string lists, etc.) */
export type TranslationMap = Record<string, TranslationLocalePayload>;

export type TranslatableFieldInput =
  | "text"
  | "textarea"
  | "richtext"
  | "string_list";

export type TranslatableFieldDef = {
  key: string;
  label: string;
  input: TranslatableFieldInput;
  requiredForCompleteness: boolean;
  maxLength?: number;
};

export type TranslatableFieldRegistry = {
  module: string;
  fields: TranslatableFieldDef[];
};

export type TranslationCompleteness = {
  locale: string;
  required: number;
  filled: number;
  missingKeys: string[];
  isComplete: boolean;
  ratio: number;
};
