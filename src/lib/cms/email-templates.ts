import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, PublicTables } from "@/types/database.types";
import {
  definitionToRecord,
  EMAIL_TEMPLATE_CATALOG,
  getTemplateDefinition,
  type EmailTemplateRecord,
} from "@/types/email-templates";
import { isEmailCategory, type EmailCategory } from "@/types/smtp";

type TemplateRow = PublicTables<"cms_email_templates">;

function mapRow(row: TemplateRow): EmailTemplateRecord | null {
  if (!isEmailCategory(row.category)) return null;
  return {
    id: row.id,
    category: row.category,
    templateKey: row.template_key,
    name: row.name,
    subject: row.subject,
    htmlBody: row.html_body,
    textBody: row.text_body,
    isActive: row.is_active,
    updatedAt: row.updated_at,
    isDefault: false,
  };
}

export async function loadEmailTemplates(
  supabase: SupabaseClient<Database>,
): Promise<{ templates: EmailTemplateRecord[]; migrationPending: boolean }> {
  const { data, error } = await supabase
    .from("cms_email_templates")
    .select(
      "id, category, template_key, name, subject, html_body, text_body, is_active, updated_at",
    )
    .order("category", { ascending: true })
    .order("template_key", { ascending: true });

  if (error) {
    // Table missing → fall back to catalog defaults.
    return {
      templates: EMAIL_TEMPLATE_CATALOG.map(definitionToRecord),
      migrationPending: true,
    };
  }

  const byKey = new Map<string, EmailTemplateRecord>();
  for (const row of data ?? []) {
    const mapped = mapRow(row as TemplateRow);
    if (!mapped) continue;
    byKey.set(`${mapped.category}:${mapped.templateKey}`, mapped);
  }

  const templates = EMAIL_TEMPLATE_CATALOG.map((definition) => {
    const existing = byKey.get(`${definition.category}:${definition.templateKey}`);
    return existing ?? definitionToRecord(definition);
  });

  return { templates, migrationPending: false };
}

export async function loadEmailTemplate(
  supabase: SupabaseClient<Database>,
  category: EmailCategory,
  templateKey: string,
): Promise<EmailTemplateRecord | null> {
  const definition = getTemplateDefinition(category, templateKey);
  if (!definition) return null;

  const { data, error } = await supabase
    .from("cms_email_templates")
    .select(
      "id, category, template_key, name, subject, html_body, text_body, is_active, updated_at",
    )
    .eq("category", category)
    .eq("template_key", templateKey)
    .maybeSingle();

  if (error || !data) {
    return definitionToRecord(definition);
  }

  return mapRow(data as TemplateRow) ?? definitionToRecord(definition);
}
