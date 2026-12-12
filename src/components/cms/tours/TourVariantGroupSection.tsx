"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  removeTourFromVariantGroupAction,
  saveTourVariantGroupAction,
} from "@/app/cmsadmin/dashboard/content/tours/actions";
import { LanguageTabs } from "@/components/cms/LanguageTabs";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { TOUR_VARIANT_PILL_TRANSLATION_REGISTRY } from "@/lib/cms/tours-content-validation";
import { setTranslationField } from "@/lib/i18n/translations";
import type {
  CmsTourVariantGroup,
  CmsTourVariantGroupMember,
  CmsTourVariantPickerOption,
  TourPublicationStatus,
} from "@/types/cms-tours";
import type { PublicLanguage } from "@/types/locales";

type Props = {
  currentTourId: string | null;
  currentTourTitle: string;
  currentTourSlug: string;
  currentTourStatus: TourPublicationStatus;
  initialGroup: CmsTourVariantGroup | null;
  availableTours: CmsTourVariantPickerOption[];
  languages: PublicLanguage[];
  disabled: boolean;
  migrationPending?: boolean;
  onGroupChange?: (next: CmsTourVariantGroup | null) => void;
};

type DraftMember = CmsTourVariantGroupMember;

function normalizeMembers(list: DraftMember[]): DraftMember[] {
  let primaryAssigned = false;
  const normalized = list.map((m, idx) => {
    const isPrimary = !primaryAssigned && m.isPrimary;
    if (isPrimary) primaryAssigned = true;
    return {
      ...m,
      isPrimary,
      sortOrder: (idx + 1) * 10,
    };
  });
  if (!primaryAssigned && normalized.length > 0) {
    normalized[0] = { ...normalized[0], isPrimary: true };
  }
  return normalized;
}

export function TourVariantGroupSection({
  currentTourId,
  currentTourTitle,
  currentTourSlug,
  currentTourStatus,
  initialGroup,
  availableTours,
  languages,
  disabled,
  migrationPending = false,
  onGroupChange,
}: Props) {
  const [groupId, setGroupId] = useState<string | null>(initialGroup?.id ?? null);
  const [groupName, setGroupName] = useState<string>(initialGroup?.name ?? "");
  const [members, setMembers] = useState<DraftMember[]>(() =>
    initialGroup ? normalizeMembers(initialGroup.members) : [],
  );
  const [selectedAddTourId, setSelectedAddTourId] = useState<string>("");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const memberTourIds = useMemo(
    () => new Set(members.map((m) => m.tourId)),
    [members],
  );

  const selectableTours = useMemo(() => {
    return availableTours.filter((option) => {
      if (memberTourIds.has(option.id)) return false;
      if (option.id === currentTourId) return false;
      // Prevent adding a tour that already belongs to a different variant group
      if (option.variantGroupId && option.variantGroupId !== groupId) return false;
      return true;
    });
  }, [availableTours, memberTourIds, currentTourId, groupId]);

  const busy = disabled || isPending || migrationPending;

  const startNewGroup = () => {
    if (!currentTourId) return;
    setFeedback(null);
    setGroupName(currentTourTitle.trim());
    setMembers([
      {
        id: null,
        tourId: currentTourId,
        slug: currentTourSlug,
        title: currentTourTitle || "Current Tour",
        status: currentTourStatus,
        pillLabel: "Standard",
        translations: {},
        sortOrder: 10,
        isPrimary: true,
      },
    ]);
  };

  const handleAddMember = () => {
    if (!selectedAddTourId) return;
    const option = availableTours.find((t) => t.id === selectedAddTourId);
    if (!option) return;
    if (memberTourIds.has(option.id)) return;

    const baseList: DraftMember[] =
      members.length === 0 && currentTourId
        ? [
            {
              id: null,
              tourId: currentTourId,
              slug: currentTourSlug,
              title: currentTourTitle || "Current Tour",
              status: currentTourStatus,
              pillLabel: "Standard",
              translations: {},
              sortOrder: 10,
              isPrimary: true,
            },
          ]
        : members;

    const nextMember: DraftMember = {
      id: null,
      tourId: option.id,
      slug: option.slug,
      title: option.title,
      status: option.status,
      pillLabel: "",
      translations: {},
      sortOrder: (baseList.length + 1) * 10,
      isPrimary: baseList.length === 0,
    };

    setMembers(normalizeMembers([...baseList, nextMember]));
    setSelectedAddTourId("");
    setFeedback(null);
  };

  const updateMemberAt = (
    index: number,
    updater: (current: DraftMember) => DraftMember,
  ) => {
    const next = members.map((item, idx) => (idx === index ? updater(item) : item));
    setMembers(normalizeMembers(next));
  };

  const setPrimaryAt = (index: number) => {
    setMembers(
      members.map((item, idx) => ({
        ...item,
        isPrimary: idx === index,
      })),
    );
  };

  const moveAt = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= members.length) return;
    const copy = [...members];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setMembers(normalizeMembers(copy));
  };

  const removeMemberFromDraft = (index: number) => {
    const target = members[index];
    if (!target) return;
    if (target.tourId === currentTourId && groupId) {
      handleRemoveCurrentTourFromGroup();
      return;
    }
    const next = members.filter((_, idx) => idx !== index);
    setMembers(normalizeMembers(next));
    setFeedback(null);
  };

  const handleSaveGroup = () => {
    setFeedback(null);
    if (members.length < 2) {
      setFeedback({
        ok: false,
        message: "Add at least two independent tours to save a Variant Group.",
      });
      return;
    }
    startTransition(async () => {
      const result = await saveTourVariantGroupAction({
        groupId,
        name: groupName,
        members: members.map((m, idx) => ({
          tourId: m.tourId,
          pillLabel: m.pillLabel,
          translations: m.translations,
          sortOrder: (idx + 1) * 10,
          isPrimary: m.isPrimary,
        })),
      });
      if (!result.ok) {
        setFeedback({
          ok: false,
          message: result.error ?? "Unable to save variant group.",
        });
        return;
      }
      const saved = result.variantGroup ?? null;
      setGroupId(saved?.id ?? null);
      setGroupName(saved?.name ?? "");
      setMembers(saved ? normalizeMembers(saved.members) : []);
      onGroupChange?.(saved);
      setFeedback({
        ok: true,
        message: result.message ?? "Variant group saved.",
      });
    });
  };

  const handleRemoveCurrentTourFromGroup = () => {
    if (!currentTourId || !groupId) {
      setMembers([]);
      setGroupName("");
      setFeedback(null);
      return;
    }
    const confirmed = window.confirm(
      "Remove this tour from its Variant Group? The tour itself will NOT be deleted.",
    );
    if (!confirmed) return;

    setFeedback(null);
    startTransition(async () => {
      const result = await removeTourFromVariantGroupAction({
        tourId: currentTourId,
      });
      if (!result.ok) {
        setFeedback({
          ok: false,
          message: result.error ?? "Unable to remove tour from variant group.",
        });
        return;
      }
      setGroupId(null);
      setGroupName("");
      setMembers([]);
      onGroupChange?.(null);
      setFeedback({
        ok: true,
        message:
          result.message ??
          "Tour removed from variant group. The tour itself was not deleted.",
      });
    });
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Tour Variant Group
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Connect two or more independent tours as sibling variants (e.g. Standard,
            VIP, Private). Each variant keeps its own URL, content, gallery, itinerary,
            and future pricing. Only the primary tour represents the group in storefront
            listings, while variant pills link directly to each sibling tour.
          </p>
        </div>

        {currentTourId && members.length === 0 && !migrationPending ? (
          <button
            type="button"
            disabled={busy}
            onClick={startNewGroup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <MaterialIcon name="link" className="!text-[16px]" />
            Create Variant Group
          </button>
        ) : null}
      </div>

      {migrationPending ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
          Variant Groups require applying the latest{" "}
          <code>database-ngk-patch.sql</code> in Supabase SQL Editor.
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {!currentTourId ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500">
          Save this tour first to link it into a Variant Group with other independent
          tours.
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
          This tour is currently standalone (not part of a Variant Group). Click{" "}
          <strong>Create Variant Group</strong> to link it with sibling tours.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Group Label (Internal CMS Reference)
              </label>
              <input
                type="text"
                value={groupName}
                disabled={busy}
                maxLength={140}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Petra & Wadi Rum Editions"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Add Existing Independent Tour to Group
              </label>
              <div className="mt-1 flex gap-2">
                <select
                  value={selectedAddTourId}
                  disabled={busy || selectableTours.length === 0}
                  onChange={(e) => setSelectedAddTourId(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">
                    {selectableTours.length > 0
                      ? "Select an ungrouped tour..."
                      : "No other ungrouped tours available"}
                  </option>
                  {selectableTours.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.title} ({opt.status}) — /{opt.slug}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !selectedAddTourId}
                  onClick={handleAddMember}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <MaterialIcon name="add" className="!text-[16px]" />
                  Add
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {members.map((member, idx) => {
              const isCurrent = member.tourId === currentTourId;
              return (
                <div
                  key={member.tourId}
                  className={`space-y-3 rounded-lg border p-4 ${
                    member.isPrimary
                      ? "border-blue-300 bg-blue-50/20"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {member.title}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        /tours/{member.slug}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          member.status === "published"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {member.status}
                      </span>
                      {isCurrent ? (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                          Current Tour
                        </span>
                      ) : (
                        <Link
                          href={`/cmsadmin/dashboard/content/tours/${member.tourId}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          Edit Tour
                          <MaterialIcon name="open_in_new" className="!text-[13px]" />
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy || member.isPrimary}
                        onClick={() => setPrimaryAt(idx)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          member.isPrimary
                            ? "bg-blue-600 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {member.isPrimary ? "Primary Tour" : "Set Primary"}
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() => moveAt(idx, -1)}
                        aria-label="Move variant up"
                        className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <MaterialIcon name="arrow_upward" className="!text-[15px]" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === members.length - 1}
                        onClick={() => moveAt(idx, 1)}
                        aria-label="Move variant down"
                        className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <MaterialIcon name="arrow_downward" className="!text-[15px]" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removeMemberFromDraft(idx)}
                        title="Remove from group (does not delete the tour)"
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                      >
                        <MaterialIcon name="link_off" className="!text-[14px]" />
                        Remove
                      </button>
                    </div>
                  </div>

                  <LanguageTabs
                    languages={languages}
                    registry={TOUR_VARIANT_PILL_TRANSLATION_REGISTRY}
                    englishValues={{
                      pill_label: member.pillLabel,
                    }}
                    translations={member.translations}
                    onEnglishChange={(field, value) => {
                      if (field === "pill_label") {
                        updateMemberAt(idx, (cur) => ({
                          ...cur,
                          pillLabel: String(value ?? ""),
                        }));
                      }
                    }}
                    onTranslationChange={(locale, field, value) => {
                      updateMemberAt(idx, (cur) => ({
                        ...cur,
                        translations: setTranslationField(
                          cur.translations,
                          locale,
                          field,
                          String(value ?? ""),
                        ),
                      }));
                    }}
                    disabled={busy}
                    renderField={({ field, locale, value, onChange: onFieldChange, disabled: fieldDisabled }) => (
                      <label className="block text-xs">
                        <span className="mb-1 block font-medium text-slate-600">
                          {field.label} ({locale.toUpperCase()}){" "}
                          {locale === "en" ? <span className="text-rose-600">*</span> : null}
                        </span>
                        <input
                          value={typeof value === "string" ? value : ""}
                          onChange={(event) => onFieldChange(event.target.value)}
                          maxLength={field.maxLength ?? 80}
                          disabled={fieldDisabled}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                          placeholder={
                            locale === "en"
                              ? "e.g. Standard, VIP, Private"
                              : "Optional — falls back to English"
                          }
                        />
                      </label>
                    )}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-500">
              {members.length < 2
                ? "Add at least one more independent tour to save this Variant Group."
                : `${members.length} independent tours linked. Removing a tour unlinks it without deleting the tour.`}
            </p>
            <div className="flex items-center gap-2">
              {groupId ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRemoveCurrentTourFromGroup}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  <MaterialIcon name="link_off" className="!text-[15px]" />
                  Leave Group
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy || members.length < 2}
                onClick={handleSaveGroup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <MaterialIcon name="save" className="!text-[15px]" />
                {isPending ? "Saving Group..." : "Save Variant Group"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
