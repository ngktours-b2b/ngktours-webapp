"use client";

import { useMemo, useState, useTransition } from "react";
import {
  setDefaultCurrencyAction,
  setDefaultLanguageAction,
  setExchangeRateAction,
  upsertCurrencyAction,
  upsertLanguageAction,
  type LocalesActionState,
} from "@/app/cmsadmin/dashboard/settings/locales/actions";
import { getExchangeRateStatus } from "@/lib/currency/convert";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { CmsCurrency, ExchangeRateStatus } from "@/types/currency";
import type { CmsLanguage } from "@/types/locales";

type TabId = "languages" | "currencies";

type Props = {
  initialLanguages: CmsLanguage[];
  initialCurrencies: CmsCurrency[];
  migrationPending: boolean;
  canManage: boolean;
};

function rateBadge(status: ExchangeRateStatus): { label: string; className: string } {
  if (status === "configured") {
    return { label: "Configured", className: "bg-emerald-50 text-emerald-700" };
  }
  if (status === "stale") {
    return { label: "Stale", className: "bg-amber-50 text-amber-800" };
  }
  return { label: "Missing rate", className: "bg-slate-100 text-slate-600" };
}

function Feedback({ state }: { state: LocalesActionState }) {
  if (!state.message && !state.error) return null;
  const ok = Boolean(state.message && !state.error);
  return (
    <div
      className={`rounded-lg border px-3 py-2 text-sm ${
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : "border-rose-200 bg-rose-50 text-rose-800"
      }`}
      role="status"
    >
      {state.message ?? state.error}
    </div>
  );
}

export function LanguagesCurrenciesSettingsClient({
  initialLanguages,
  initialCurrencies,
  migrationPending: initialMigrationPending,
  canManage,
}: Props) {
  const [tab, setTab] = useState<TabId>("languages");
  const [languages, setLanguages] = useState(initialLanguages);
  const [currencies, setCurrencies] = useState(initialCurrencies);
  const [migrationPending, setMigrationPending] = useState(initialMigrationPending);
  const [state, setState] = useState<LocalesActionState>({
    ok: false,
    message: null,
    error: null,
  });
  const [isPending, startTransition] = useTransition();
  const [editingLanguageId, setEditingLanguageId] = useState<string | "new" | null>(
    null,
  );
  const [editingCurrencyId, setEditingCurrencyId] = useState<string | "new" | null>(
    null,
  );
  const [rateTarget, setRateTarget] = useState<string | null>(null);

  const enabledLanguageCodes = useMemo(
    () => languages.filter((l) => l.isEnabled).map((l) => l.code),
    [languages],
  );
  const enabledCurrencyCodes = useMemo(
    () => currencies.filter((c) => c.isEnabled).map((c) => c.code),
    [currencies],
  );

  const applyResult = (result: LocalesActionState) => {
    setState(result);
    if (result.languages) setLanguages(result.languages);
    if (result.currencies) setCurrencies(result.currencies);
    if (typeof result.migrationPending === "boolean") {
      setMigrationPending(result.migrationPending);
    }
    if (result.ok) {
      setEditingLanguageId(null);
      setEditingCurrencyId(null);
      setRateTarget(null);
    }
  };

  const run = (
    action: (prev: LocalesActionState, formData: FormData) => Promise<LocalesActionState>,
    formData: FormData,
  ) => {
    startTransition(async () => {
      const result = await action(state, formData);
      applyResult(result);
    });
  };

  const editingLanguage =
    editingLanguageId === "new"
      ? null
      : languages.find((l) => l.id === editingLanguageId) ?? null;
  const editingCurrency =
    editingCurrencyId === "new"
      ? null
      : currencies.find((c) => c.id === editingCurrencyId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Languages &amp; Currencies</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Configure storefront languages, display currencies, defaults, and manual
          exchange rates. Enabling a language adds a tab in future service editors —
          it does not create duplicate service records or auto-translate content.
        </p>
      </div>

      {migrationPending ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Locales schema may need an update. Run{" "}
          <code className="font-mono text-xs">database-ngk-patch.sql</code> in the
          Supabase SQL Editor, then refresh this page.
        </div>
      ) : null}

      <Feedback state={state} />

      <div className="flex gap-2 border-b border-slate-200" role="tablist" aria-label="Locales sections">
        {(
          [
            { id: "languages" as const, label: "Languages", icon: "translate" },
            { id: "currencies" as const, label: "Currencies", icon: "payments" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium ${
              tab === item.id
                ? "border-slate-900 text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
            onClick={() => setTab(item.id)}
          >
            <MaterialIcon name={item.icon} className="!text-[18px]" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === "languages" ? (
        <section className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!canManage || isPending || migrationPending}
              onClick={() => setEditingLanguageId("new")}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              <MaterialIcon name="add" className="!text-[18px]" />
              Add language
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Direction</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Completeness</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {languages.map((language) => (
                  <tr key={language.id} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-mono text-xs">{language.code}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">{language.name}</div>
                      <div className="text-xs text-slate-500">{language.nativeName}</div>
                    </td>
                    <td className="px-3 py-2 uppercase">{language.direction}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {language.isDefault ? (
                          <span className="rounded bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                            Default
                          </span>
                        ) : null}
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            language.isEnabled
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {language.isEnabled ? "Enabled" : "Disabled"}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-500">n/a until modules</td>
                    <td className="px-3 py-2 text-end">
                      <div className="flex justify-end gap-2">
                        {!language.isDefault && language.isEnabled ? (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault();
                              const fd = new FormData(event.currentTarget);
                              run(setDefaultLanguageAction, fd);
                            }}
                          >
                            <input type="hidden" name="code" value={language.code} />
                            <button
                              type="submit"
                              disabled={!canManage || isPending}
                              className="text-xs font-medium text-sky-700 hover:underline disabled:opacity-60"
                            >
                              Set default
                            </button>
                          </form>
                        ) : null}
                        <button
                          type="button"
                          disabled={!canManage || isPending}
                          onClick={() => setEditingLanguageId(language.id)}
                          className="text-xs font-medium text-slate-700 hover:underline disabled:opacity-60"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editingLanguageId ? (
            <form
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
              onSubmit={(event) => {
                event.preventDefault();
                const fd = new FormData(event.currentTarget);
                run(upsertLanguageAction, fd);
              }}
            >
              <h2 className="text-sm font-semibold text-slate-900">
                {editingLanguage ? `Edit ${editingLanguage.code}` : "Add language"}
              </h2>
              {editingLanguage ? (
                <input type="hidden" name="id" value={editingLanguage.id} />
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Code (BCP-47)</span>
                  <input
                    name="code"
                    required
                    defaultValue={editingLanguage?.code ?? ""}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    placeholder="en"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Direction</span>
                  <select
                    name="direction"
                    defaultValue={editingLanguage?.direction ?? "ltr"}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <option value="ltr">LTR</option>
                    <option value="rtl">RTL</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Name</span>
                  <input
                    name="name"
                    required
                    defaultValue={editingLanguage?.name ?? ""}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Native name</span>
                  <input
                    name="native_name"
                    required
                    defaultValue={editingLanguage?.nativeName ?? ""}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Sort order</span>
                  <input
                    name="sort_order"
                    type="number"
                    required
                    defaultValue={editingLanguage?.sortOrder ?? 100}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                <label className="flex items-center gap-2 pt-6 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    name="is_enabled"
                    value="true"
                    defaultChecked={editingLanguage?.isEnabled ?? false}
                  />
                  Enabled
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="make_default" value="true" />
                  Make default (must stay enabled)
                </label>
                {editingLanguage?.isDefault ? (
                  <label className="block text-sm sm:col-span-2">
                    <span className="mb-1 block text-slate-600">
                      Replacement default if disabling this language
                    </span>
                    <select
                      name="new_default_code"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      defaultValue=""
                    >
                      <option value="">Select replacement…</option>
                      {enabledLanguageCodes
                        .filter((code) => code !== editingLanguage.code)
                        .map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!canManage || isPending}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  Save language
                </button>
                <button
                  type="button"
                  onClick={() => setEditingLanguageId(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}

      {tab === "currencies" ? (
        <section className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!canManage || isPending || migrationPending}
              onClick={() => setEditingCurrencyId("new")}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              <MaterialIcon name="add" className="!text-[18px]" />
              Add currency
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Decimals</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Exchange rate</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {currencies.map((currency) => {
                  const status =
                    currency.code === "USD"
                      ? ("configured" as const)
                      : getExchangeRateStatus(currency.latestRate);
                  const badge = rateBadge(status);
                  return (
                    <tr key={currency.id} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-mono text-xs">
                        {currency.code}{" "}
                        <span className="text-slate-500">{currency.symbol}</span>
                      </td>
                      <td className="px-3 py-2">{currency.name}</td>
                      <td className="px-3 py-2">{currency.decimalPlaces}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {currency.isBase ? (
                            <span className="rounded bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">
                              Base USD
                            </span>
                          ) : null}
                          {currency.isDefault ? (
                            <span className="rounded bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                              Default
                            </span>
                          ) : null}
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-semibold ${
                              currency.isEnabled
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {currency.isEnabled ? "Enabled" : "Disabled"}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          {currency.latestRate ? (
                            <div className="text-xs text-slate-500">
                              {currency.latestRate.rate} ·{" "}
                              {new Date(currency.latestRate.effectiveAt).toLocaleString()}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-400">No rate stored</div>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-end">
                        <div className="flex flex-wrap justify-end gap-2">
                          {!currency.isDefault && currency.isEnabled ? (
                            <form
                              onSubmit={(event) => {
                                event.preventDefault();
                                run(setDefaultCurrencyAction, new FormData(event.currentTarget));
                              }}
                            >
                              <input type="hidden" name="code" value={currency.code} />
                              <button
                                type="submit"
                                disabled={!canManage || isPending}
                                className="text-xs font-medium text-sky-700 hover:underline disabled:opacity-60"
                              >
                                Set default
                              </button>
                            </form>
                          ) : null}
                          <button
                            type="button"
                            disabled={!canManage || isPending}
                            onClick={() => setEditingCurrencyId(currency.id)}
                            className="text-xs font-medium text-slate-700 hover:underline disabled:opacity-60"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={!canManage || isPending}
                            onClick={() => setRateTarget(currency.code)}
                            className="text-xs font-medium text-slate-700 hover:underline disabled:opacity-60"
                          >
                            Set rate
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {editingCurrencyId ? (
            <form
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
              onSubmit={(event) => {
                event.preventDefault();
                run(upsertCurrencyAction, new FormData(event.currentTarget));
              }}
            >
              <h2 className="text-sm font-semibold text-slate-900">
                {editingCurrency ? `Edit ${editingCurrency.code}` : "Add currency"}
              </h2>
              {editingCurrency ? (
                <input type="hidden" name="id" value={editingCurrency.id} />
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">ISO 4217 code</span>
                  {editingCurrency?.isBase ? (
                    <>
                      <input type="hidden" name="code" value={editingCurrency.code} />
                      <input
                        value={editingCurrency.code}
                        disabled
                        className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      />
                    </>
                  ) : (
                    <input
                      name="code"
                      required
                      defaultValue={editingCurrency?.code ?? ""}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                    />
                  )}
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Symbol</span>
                  <input
                    name="symbol"
                    required
                    defaultValue={editingCurrency?.symbol ?? ""}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Name</span>
                  <input
                    name="name"
                    required
                    defaultValue={editingCurrency?.name ?? ""}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Decimal places</span>
                  <input
                    name="decimal_places"
                    type="number"
                    min={0}
                    max={4}
                    required
                    defaultValue={editingCurrency?.decimalPlaces ?? 2}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-600">Sort order</span>
                  <input
                    name="sort_order"
                    type="number"
                    required
                    defaultValue={editingCurrency?.sortOrder ?? 100}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </label>
                {editingCurrency?.isBase ? (
                  <div className="flex items-center gap-2 pt-6 text-sm text-slate-700">
                    <input type="hidden" name="is_enabled" value="true" />
                    <input type="checkbox" checked disabled readOnly />
                    Enabled (base currency)
                  </div>
                ) : (
                  <label className="flex items-center gap-2 pt-6 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      name="is_enabled"
                      value="true"
                      defaultChecked={editingCurrency?.isEnabled ?? false}
                    />
                    Enabled
                  </label>
                )}
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="make_default" value="true" />
                  Make default display currency
                </label>
                {editingCurrency?.isDefault && !editingCurrency.isBase ? (
                  <label className="block text-sm sm:col-span-2">
                    <span className="mb-1 block text-slate-600">
                      Replacement default if disabling this currency
                    </span>
                    <select
                      name="new_default_code"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2"
                      defaultValue=""
                    >
                      <option value="">Select replacement…</option>
                      {enabledCurrencyCodes
                        .filter((code) => code !== editingCurrency.code)
                        .map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!canManage || isPending}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  Save currency
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCurrencyId(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          {rateTarget ? (
            <form
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
              onSubmit={(event) => {
                event.preventDefault();
                run(setExchangeRateAction, new FormData(event.currentTarget));
              }}
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Manual exchange rate · USD → {rateTarget}
              </h2>
              <input type="hidden" name="target_currency" value={rateTarget} />
              <label className="block text-sm">
                <span className="mb-1 block text-slate-600">
                  Rate as decimal string (example 3.6725)
                </span>
                <input
                  name="rate"
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  placeholder={rateTarget === "USD" ? "1" : "0.0000"}
                  defaultValue={rateTarget === "USD" ? "1" : ""}
                />
              </label>
              <p className="text-xs text-slate-500">
                Saves a new historical rate row. Does not invent rates for other
                currencies. Storefront conversion refuses missing or stale rates.
              </p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!canManage || isPending}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  Save rate
                </button>
                <button
                  type="button"
                  onClick={() => setRateTarget(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
