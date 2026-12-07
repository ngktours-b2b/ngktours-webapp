"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  assignAllCategoriesToProviderAction,
  previewEmailTemplateAction,
  resetEmailTemplateAction,
  saveEmailTemplateAction,
  saveSmtpCategoryRoutingAction,
  saveSmtpProviderSettingsAction,
  sendSmtpTestEmailAction,
  testSmtpProviderAction,
  type SmtpSettingsMutationState,
} from "@/app/cmsadmin/dashboard/settings/smtp/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import {
  getTemplateDefinition,
  listTemplateDefinitionsForCategory,
  type EmailTemplateRecord,
} from "@/types/email-templates";
import {
  categoriesUsingProvider,
  EMAIL_CATEGORIES,
  EMAIL_CATEGORY_META,
  otherSmtpProvider,
  resolveCategoryProvider,
  smtpProviderLabel,
  type EmailCategory,
  type SmtpProvider,
  type SmtpProviderSettings,
  type SmtpSettings,
} from "@/types/smtp";
type Props = {
  settings: SmtpSettings;
  templates: EmailTemplateRecord[];
  migrationPending: boolean;
  canManage: boolean;
  defaultTestEmail: string;
};

type TabId = "templates" | "providers" | "routing";
type EditorMode = "edit" | "preview";

const INITIAL: SmtpSettingsMutationState = {
  ok: false,
  message: null,
  error: null,
};

function StatusPill({ ok, label }: { ok: boolean | null; label: string }) {
  const tone =
    ok === true
      ? "bg-emerald-50 text-emerald-700"
      : ok === false
        ? "bg-rose-50 text-rose-700"
        : "bg-slate-100 text-slate-600";
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {label}
    </span>
  );
}

function FeedbackBanner({ state }: { state: SmtpSettingsMutationState }) {
  const feedback = state.message || state.error;
  if (!feedback) return null;
  const ok = Boolean(state.message && !state.error);
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-rose-200 bg-rose-50 text-rose-800"
      }`}
    >
      {feedback}
    </div>
  );
}

function ProviderPanel({
  provider,
  settings,
  assignedCategories,
  canManage,
  defaultTestEmail,
  onSaved,
  onAssignAll,
  onTest,
  onSendTestEmail,
  testing,
  assigning,
  sendingTestEmail,
}: {
  provider: SmtpProvider;
  settings: SmtpProviderSettings;
  assignedCategories: EmailCategory[];
  canManage: boolean;
  defaultTestEmail: string;
  onSaved: (state: SmtpSettingsMutationState) => void;
  onAssignAll: () => void;
  onTest: () => void;
  onSendTestEmail: (toEmail: string) => void;
  testing: boolean;
  assigning: boolean;
  sendingTestEmail: boolean;
}) {
  const [testEmailTo, setTestEmailTo] = useState("");
  const [, saveAction, savePending] = useActionState(
    async (prev: SmtpSettingsMutationState, formData: FormData) => {
      const result = await saveSmtpProviderSettingsAction(prev, formData);
      onSaved(result);
      return result;
    },
    INITIAL,
  );

  const label = smtpProviderLabel(provider);
  const secretLabel = provider === "resend" ? "API key" : "Server token";
  const fallbackLabel = smtpProviderLabel(otherSmtpProvider(provider));

  return (
    <article className="cms-smtp-provider-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{label}</h2>
          <p className="mt-1 text-xs text-slate-500">
            Connection settings for categories assigned to {label}. If send fails and fallback is
            on, {fallbackLabel} is tried automatically.
          </p>
        </div>
        <StatusPill
          ok={settings.enabled && settings.apiKeyConfigured}
          label={
            settings.enabled
              ? settings.apiKeyConfigured
                ? "Ready"
                : "Needs credential"
              : "Disabled"
          }
        />
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Assigned categories ({assignedCategories.length})
        </p>
        <div className="cms-smtp-assigned-list">
          {assignedCategories.length === 0 ? (
            <span className="text-xs text-slate-500">None yet — assign in Routing.</span>
          ) : (
            assignedCategories.map((category) => (
              <span
                key={category}
                className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
              >
                {EMAIL_CATEGORY_META[category].shortLabel}
              </span>
            ))
          )}
        </div>
      </div>

      <form action={saveAction} className="space-y-3">
        <input type="hidden" name="provider" value={provider} />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={settings.enabled}
            disabled={!canManage}
            className="h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          <span className="text-sm font-medium text-slate-800">Enable {label}</span>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            {secretLabel}
          </span>
          <input
            type="password"
            name="api_key"
            autoComplete="off"
            disabled={!canManage}
            placeholder={
              settings.apiKeyConfigured
                ? `Saved: ${settings.maskedApiKey ?? "••••••••"} — leave blank to keep`
                : `Paste ${label} ${secretLabel.toLowerCase()}`
            }
            className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
          />
          {settings.apiKeyConfigured ? (
            <label className="mt-2 flex items-center gap-2">
              <input
                type="checkbox"
                name="clear_api_key"
                disabled={!canManage}
                className="h-4 w-4 rounded border-slate-300 text-rose-600"
              />
              <span className="text-xs text-slate-600">Clear saved credential</span>
            </label>
          ) : null}
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              From email
            </span>
            <input
              type="email"
              name="from_email"
              defaultValue={settings.fromEmail}
              disabled={!canManage}
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              From name
            </span>
            <input
              type="text"
              name="from_name"
              defaultValue={settings.fromName}
              disabled={!canManage}
              maxLength={120}
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Reply-To
            </span>
            <input
              type="email"
              name="reply_to"
              defaultValue={settings.replyTo}
              disabled={!canManage}
              className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
            />
          </label>
          {provider === "postmark" ? (
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Message stream
              </span>
              <input
                type="text"
                name="message_stream"
                defaultValue={settings.messageStream || "outbound"}
                disabled={!canManage}
                maxLength={80}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
            </label>
          ) : (
            <input type="hidden" name="message_stream" value="outbound" />
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={!canManage || savePending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <MaterialIcon name="save" className="text-[16px]" />
            {savePending ? "Saving…" : "Save connection"}
          </button>
          <button
            type="button"
            disabled={!canManage || testing}
            onClick={onTest}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <MaterialIcon name="network_check" className="text-[16px]" />
            {testing ? "Testing…" : "Test"}
          </button>
          <button
            type="button"
            disabled={!canManage || assigning}
            onClick={onAssignAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
          >
            <MaterialIcon name="playlist_add_check" className="text-[16px]" />
            {assigning ? "Assigning…" : "Assign all categories"}
          </button>
        </div>
      </form>

      <p className="text-xs text-slate-500">
        Last test:{" "}
        {settings.lastTestAt
          ? `${settings.lastTestOk ? "OK" : "Failed"} · ${new Date(settings.lastTestAt).toLocaleString()}`
          : "Not tested"}
      </p>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-semibold text-slate-800">Send test email</p>
        <p className="mt-1 text-[11px] text-slate-500">
          Enter any recipient address. If {label} is not connected, sending returns an error.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-[14rem] flex-1">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Email
            </span>
            <input
              type="email"
              value={testEmailTo}
              onChange={(event) => setTestEmailTo(event.target.value)}
              disabled={!canManage || sendingTestEmail}
              placeholder={defaultTestEmail || "name@example.com"}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
            />
          </label>
          <button
            type="button"
            disabled={!canManage || sendingTestEmail}
            onClick={() => onSendTestEmail(testEmailTo.trim())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <MaterialIcon name="outgoing_mail" className="text-[16px]" />
            {sendingTestEmail ? "Sending…" : "Send test email"}
          </button>
        </div>
      </div>
    </article>
  );
}

function RoutingPanel({
  settings,
  canManage,
  onSaved,
}: {
  settings: SmtpSettings;
  canManage: boolean;
  onSaved: (state: SmtpSettingsMutationState) => void;
}) {
  const [expanded, setExpanded] = useState<EmailCategory | null>(null);
  const [providerDraft, setProviderDraft] = useState<Record<EmailCategory, SmtpProvider>>(() => {
    const initial = {} as Record<EmailCategory, SmtpProvider>;
    for (const category of EMAIL_CATEGORIES) {
      initial[category] = resolveCategoryProvider(settings.categories, category);
    }
    return initial;
  });
  const [, saveAction, savePending] = useActionState(
    async (prev: SmtpSettingsMutationState, formData: FormData) => {
      const result = await saveSmtpCategoryRoutingAction(prev, formData);
      onSaved(result);
      return result;
    },
    INITIAL,
  );

  return (
    <form action={saveAction} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Category provider control</h2>
          <p className="mt-1 max-w-2xl text-xs text-slate-500">
            Every category must use Resend or Postmark explicitly. When fallback is enabled and the
            assigned provider fails, the other provider is used automatically.
          </p>
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <input
            type="checkbox"
            name="fallback_enabled"
            defaultChecked={settings.fallbackEnabled}
            disabled={!canManage}
            className="h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          Auto-fallback to the other provider
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="cms-smtp-route-table">
          <thead>
            <tr>
              <th style={{ width: "38%" }}>Category</th>
              <th style={{ width: "28%" }}>Provider</th>
              <th>From overrides</th>
            </tr>
          </thead>
          <tbody>
            {EMAIL_CATEGORIES.map((category) => {
              const meta = EMAIL_CATEGORY_META[category];
              const route = settings.categories[category];
              const open = expanded === category;
              const primary = providerDraft[category];
              return (
                <tr key={category}>
                  <td>
                    <p className="text-sm font-semibold text-slate-900">{meta.label}</p>
                    <p className="mt-1 text-xs text-slate-500">{meta.description}</p>
                    <p className="mt-1 font-mono text-[11px] text-slate-400">{category}</p>
                  </td>
                  <td>
                    <div className="cms-smtp-provider-toggle" role="radiogroup" aria-label={`${category} provider`}>
                      {(["resend", "postmark"] as const).map((provider) => (
                        <label
                          key={provider}
                          data-checked={primary === provider ? "true" : "false"}
                        >
                          <input
                            type="radio"
                            name={`cat_${category}_provider`}
                            value={provider}
                            checked={primary === provider}
                            disabled={!canManage}
                            onChange={() =>
                              setProviderDraft((prev) => ({ ...prev, [category]: provider }))
                            }
                          />
                          {smtpProviderLabel(provider)}
                        </label>
                      ))}
                    </div>
                    {settings.fallbackEnabled ? (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Fallback → {smtpProviderLabel(otherSmtpProvider(primary))}
                      </p>
                    ) : null}
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setExpanded(open ? null : category)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700"
                    >
                      <MaterialIcon name={open ? "expand_less" : "tune"} className="text-[16px]" />
                      {open ? "Hide" : "Optional From / Reply-To"}
                    </button>
                    {open ? (
                      <div className="mt-3 grid max-w-md gap-2">
                        <input
                          type="email"
                          name={`cat_${category}_from_email`}
                          defaultValue={route.fromEmail}
                          disabled={!canManage}
                          placeholder="From email override"
                          className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                        />
                        <input
                          type="text"
                          name={`cat_${category}_from_name`}
                          defaultValue={route.fromName}
                          disabled={!canManage}
                          maxLength={120}
                          placeholder="From name override"
                          className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                        />
                        <input
                          type="email"
                          name={`cat_${category}_reply_to`}
                          defaultValue={route.replyTo}
                          disabled={!canManage}
                          placeholder="Reply-To override"
                          className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
                        />
                      </div>
                    ) : (
                      <>
                        <input type="hidden" name={`cat_${category}_from_email`} value={route.fromEmail} />
                        <input type="hidden" name={`cat_${category}_from_name`} value={route.fromName} />
                        <input type="hidden" name={`cat_${category}_reply_to`} value={route.replyTo} />
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <button
        type="submit"
        disabled={!canManage || savePending}
        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      >
        <MaterialIcon name="save" className="text-[16px]" />
        {savePending ? "Saving…" : "Save routing"}
      </button>
    </form>
  );
}

function TemplateEditorForm({
  record,
  canManage,
  onSaved,
}: {
  record: EmailTemplateRecord;
  canManage: boolean;
  onSaved: (state: SmtpSettingsMutationState) => void;
}) {
  const definition = getTemplateDefinition(record.category, record.templateKey);
  const [mode, setMode] = useState<EditorMode>("edit");
  const [showText, setShowText] = useState(false);
  const [draft, setDraft] = useState({
    name: record.name,
    subject: record.subject,
    htmlBody: record.htmlBody,
    textBody: record.textBody,
    isActive: record.isActive,
  });

  const [, saveAction, savePending] = useActionState(
    async (prev: SmtpSettingsMutationState, formData: FormData) => {
      const result = await saveEmailTemplateAction(prev, formData);
      onSaved(result);
      return result;
    },
    INITIAL,
  );
  const [resetPending, startReset] = useTransition();
  const [previewSubject, setPreviewSubject] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewPending, setPreviewPending] = useState(false);

  const loadSecurePreview = () => {
    setPreviewPending(true);
    setPreviewError(null);
    void previewEmailTemplateAction({
      subject: draft.subject,
      htmlBody: draft.htmlBody,
      textBody: draft.textBody,
      category: record.category,
      templateKey: record.templateKey,
    }).then((result) => {
      setPreviewPending(false);
      if (!result.ok) {
        setPreviewError(result.error);
        setPreviewSubject("");
        setPreviewHtml("");
        return;
      }
      setPreviewSubject(result.subject);
      setPreviewHtml(result.html);
    });
  };

  return (
    <form action={saveAction} className="cms-smtp-editor-shell">
      <input type="hidden" name="category" value={record.category} />
      <input type="hidden" name="template_key" value={record.templateKey} />

      <div className="cms-smtp-editor-toolbar">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{record.name}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {definition?.description ?? "Edit the outbound email for this operation."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              name="is_active"
              checked={draft.isActive}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, isActive: event.target.checked }))
              }
              disabled={!canManage}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Active
          </label>
          <div className="cms-smtp-mode-switch" role="tablist" aria-label="Editor mode">
            <button
              type="button"
              data-active={mode === "edit" ? "true" : "false"}
              onClick={() => setMode("edit")}
            >
              Edit
            </button>
            <button
              type="button"
              data-active={mode === "preview" ? "true" : "false"}
              onClick={() => {
                setMode("preview");
                loadSecurePreview();
              }}
            >
              Preview
            </button>
          </div>
        </div>
      </div>

      <div className="cms-smtp-field-grid">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            Template name
          </span>
          <input
            type="text"
            name="name"
            value={draft.name}
            onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
            disabled={!canManage}
            maxLength={120}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
          />
        </label>
        <div className="flex items-end">
          {record.isDefault ? (
            <StatusPill ok={null} label="Built-in default" />
          ) : (
            <StatusPill ok label="Customized" />
          )}
        </div>
      </div>

      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Subject
        </span>
        <input
          type="text"
          name="subject"
          value={draft.subject}
          onChange={(event) => setDraft((prev) => ({ ...prev, subject: event.target.value }))}
          disabled={!canManage || mode === "preview"}
          maxLength={300}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
        />
        {mode === "preview" ? (
          <p className="mt-1 text-xs text-slate-500">Preview subject: {previewSubject}</p>
        ) : null}
      </label>

      {definition && mode === "edit" ? (
        <div className="flex flex-wrap gap-2">
          {definition.variables.map((variable) => (
            <button
              key={variable.key}
              type="button"
              className="cms-smtp-var-chip"
              onClick={() => {
                const token = `{{${variable.key}}}`;
                setDraft((prev) => ({ ...prev, htmlBody: `${prev.htmlBody}${token}` }));
              }}
              title={variable.label}
            >
              {`{{${variable.key}}}`}
            </button>
          ))}
        </div>
      ) : null}

      {mode === "edit" ? (
        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
            HTML body
          </span>
          <textarea
            name="html_body"
            value={draft.htmlBody}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, htmlBody: event.target.value }))
            }
            disabled={!canManage}
            className="cms-smtp-html-editor"
          />
        </label>
      ) : (
        <>
          <input type="hidden" name="html_body" value={draft.htmlBody} />
          <div className="cms-smtp-preview-frame">
            {previewPending ? (
              <p className="p-4 text-sm text-slate-500">Rendering secure preview…</p>
            ) : previewError ? (
              <p className="p-4 text-sm text-red-600">{previewError}</p>
            ) : (
              <iframe
                title="Email template preview"
                sandbox=""
                srcDoc={previewHtml}
              />
            )}
          </div>
        </>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowText((value) => !value)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600"
        >
          <MaterialIcon
            name={showText ? "expand_less" : "expand_more"}
            className="text-[16px]"
          />
          Plain text version
        </button>
        {showText ? (
          <textarea
            name="text_body"
            value={draft.textBody}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, textBody: event.target.value }))
            }
            disabled={!canManage}
            rows={6}
            className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-mono text-xs leading-5 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
          />
        ) : (
          <input type="hidden" name="text_body" value={draft.textBody} />
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!canManage || savePending}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          <MaterialIcon name="save" className="text-[16px]" />
          {savePending ? "Saving…" : "Save template"}
        </button>
        <button
          type="button"
          disabled={!canManage || resetPending || record.isDefault}
          onClick={() => {
            startReset(async () => {
              const result = await resetEmailTemplateAction(
                record.category,
                record.templateKey,
              );
              onSaved(result);
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <MaterialIcon name="restart_alt" className="text-[16px]" />
          {resetPending ? "Resetting…" : "Reset to default"}
        </button>
      </div>
    </form>
  );
}

function TemplatesPanel({
  templates,
  canManage,
  onSaved,
}: {
  templates: EmailTemplateRecord[];
  canManage: boolean;
  onSaved: (state: SmtpSettingsMutationState) => void;
}) {
  const [category, setCategory] = useState<EmailCategory>("booking_payment");
  const operations = useMemo(
    () => listTemplateDefinitionsForCategory(category),
    [category],
  );
  const [templateKey, setTemplateKey] = useState(
    () => operations[0]?.templateKey ?? "booking_confirmation",
  );

  const categoryTemplates = templates.filter((item) => item.category === category);
  const active =
    templates.find((item) => item.category === category && item.templateKey === templateKey) ??
    categoryTemplates[0] ??
    null;

  const selectCategory = (next: EmailCategory) => {
    setCategory(next);
    const first = listTemplateDefinitionsForCategory(next)[0];
    if (first) setTemplateKey(first.templateKey);
  };

  return (
    <div className="cms-smtp-templates">
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Category
        </p>
        <div className="cms-smtp-pill-row" role="tablist" aria-label="Email categories">
          {EMAIL_CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              className="cms-smtp-pill"
              data-active={category === item ? "true" : "false"}
              onClick={() => selectCategory(item)}
            >
              {EMAIL_CATEGORY_META[item].shortLabel}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {EMAIL_CATEGORY_META[category].description}
        </p>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Operation
        </p>
        <div className="cms-smtp-pill-row" role="tablist" aria-label="Email operations">
          {operations.map((item) => {
            const saved = templates.find(
              (tpl) => tpl.category === item.category && tpl.templateKey === item.templateKey,
            );
            return (
              <button
                key={item.templateKey}
                type="button"
                className="cms-smtp-pill"
                data-tone="op"
                data-active={templateKey === item.templateKey ? "true" : "false"}
                onClick={() => setTemplateKey(item.templateKey)}
              >
                {item.name}
                {saved && !saved.isDefault ? (
                  <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Custom</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {active ? (
        <TemplateEditorForm
          key={`${active.category}:${active.templateKey}:${active.updatedAt ?? "default"}:${active.isDefault}`}
          record={active}
          canManage={canManage}
          onSaved={onSaved}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
          No template selected.
        </div>
      )}
    </div>
  );
}

export function SmtpSettingsClient({
  settings: initialSettings,
  templates: initialTemplates,
  migrationPending,
  canManage,
  defaultTestEmail,
}: Props) {
  const [tab, setTab] = useState<TabId>("templates");
  const [settings, setSettings] = useState(initialSettings);
  const [templates, setTemplates] = useState(initialTemplates);
  const [actionState, setActionState] = useState<SmtpSettingsMutationState>(INITIAL);
  const [testingProvider, setTestingProvider] = useState<SmtpProvider | null>(null);
  const [assigningProvider, setAssigningProvider] = useState<SmtpProvider | null>(null);
  const [sendingTestEmailProvider, setSendingTestEmailProvider] =
    useState<SmtpProvider | null>(null);
  const [, startTransition] = useTransition();

  const applySaved = (state: SmtpSettingsMutationState) => {
    if (state.settings) setSettings(state.settings);
    if (state.templates) setTemplates(state.templates);
    setActionState(state);
  };

  const runTest = (provider: SmtpProvider) => {
    setTestingProvider(provider);
    startTransition(async () => {
      const result = await testSmtpProviderAction(provider);
      applySaved(result);
      setTestingProvider(null);
    });
  };

  const runAssignAll = (provider: SmtpProvider) => {
    setAssigningProvider(provider);
    startTransition(async () => {
      const result = await assignAllCategoriesToProviderAction(provider);
      applySaved(result);
      setAssigningProvider(null);
    });
  };

  const runSendTestEmail = (provider: SmtpProvider, toEmail: string) => {
    setSendingTestEmailProvider(provider);
    startTransition(async () => {
      const result = await sendSmtpTestEmailAction(provider, toEmail);
      applySaved(result);
      setSendingTestEmailProvider(null);
    });
  };

  const resendCats = categoriesUsingProvider(settings.categories, "resend");
  const postmarkCats = categoriesUsingProvider(settings.categories, "postmark");

  return (
    <div className="cms-smtp-page">
      <section className="cms-smtp-hero">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-100">
          Settings · Email
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">SMTP &amp; Email Templates</h1>
        <p className="mt-2 max-w-2xl text-sm text-blue-50/90">
          Assign each travel email category to Resend or Postmark, edit operation templates, and
          keep automatic fallback when a provider fails.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold">
            Resend · {resendCats.length} categories
          </span>
          <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold">
            Postmark · {postmarkCats.length} categories
          </span>
          <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold">
            Fallback {settings.fallbackEnabled ? "on" : "off"}
          </span>
        </div>
      </section>

      {migrationPending ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          SMTP schema may need an update. Run{" "}
          <code className="font-mono text-xs">database-ngk-patch.sql</code> in the Supabase SQL
          Editor.
        </div>
      ) : null}

      <FeedbackBanner state={actionState} />

      <div className="cms-smtp-tabs" role="tablist" aria-label="SMTP sections">
        {(
          [
            { id: "templates" as const, label: "Templates", icon: "mail" },
            { id: "routing" as const, label: "Routing", icon: "alt_route" },
            { id: "providers" as const, label: "Providers", icon: "dns" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className="cms-smtp-tab"
            data-active={tab === item.id ? "true" : "false"}
            onClick={() => setTab(item.id)}
          >
            <MaterialIcon name={item.icon} className="text-[18px]" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === "templates" ? (
        <TemplatesPanel
          templates={templates}
          canManage={canManage && !migrationPending}
          onSaved={applySaved}
        />
      ) : null}

      {tab === "routing" ? (
        <RoutingPanel
          key={`routing-${settings.updatedAt ?? "x"}`}
          settings={settings}
          canManage={canManage && !migrationPending}
          onSaved={applySaved}
        />
      ) : null}

      {tab === "providers" ? (
        <div className="cms-smtp-provider-grid">
          <ProviderPanel
            key={`resend-${settings.updatedAt ?? "x"}`}
            provider="resend"
            settings={settings.resend}
            assignedCategories={resendCats}
            canManage={canManage && !migrationPending}
            defaultTestEmail={defaultTestEmail}
            onSaved={applySaved}
            onAssignAll={() => runAssignAll("resend")}
            onTest={() => runTest("resend")}
            onSendTestEmail={(toEmail) => runSendTestEmail("resend", toEmail)}
            testing={testingProvider === "resend"}
            assigning={assigningProvider === "resend"}
            sendingTestEmail={sendingTestEmailProvider === "resend"}
          />
          <ProviderPanel
            key={`postmark-${settings.updatedAt ?? "x"}`}
            provider="postmark"
            settings={settings.postmark}
            assignedCategories={postmarkCats}
            canManage={canManage && !migrationPending}
            defaultTestEmail={defaultTestEmail}
            onSaved={applySaved}
            onAssignAll={() => runAssignAll("postmark")}
            onTest={() => runTest("postmark")}
            onSendTestEmail={(toEmail) => runSendTestEmail("postmark", toEmail)}
            testing={testingProvider === "postmark"}
            assigning={assigningProvider === "postmark"}
            sendingTestEmail={sendingTestEmailProvider === "postmark"}
          />
        </div>
      ) : null}
    </div>
  );
}
