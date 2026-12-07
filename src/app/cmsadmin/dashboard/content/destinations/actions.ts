"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageCmsDestinations } from "@/lib/cms/destinations-permissions";
import { isValidSlug, toKebabSlug } from "@/lib/media/object-keys";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError, parseUuid } from "@/lib/validation/cms";
import type { CmsDestination } from "@/types/media";

export type DestinationActionState = {
  ok: boolean;
  message: string | null;
  error: string | null;
  destination?: CmsDestination | null;
};

function revalidateDestinationPaths() {
  revalidatePath("/cmsadmin/dashboard/content/destinations");
  revalidatePath("/cmsadmin/dashboard/settings/media-gallery");
}

function mapDestinationRow(row: {
  id: string;
  slug: string;
  name: string;
  country_code: string;
  is_active: boolean;
  sort_order: number;
}): CmsDestination {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    countryCode: row.country_code,
    isActive: row.is_active,
    sortOrder: row.sort_order,
  };
}

function parseDestinationFields(input: {
  name?: string | null;
  slug?: string | null;
  countryCode?: string | null;
  isActive?: boolean;
  sortOrder?: number;
}):
  | {
      ok: true;
      name: string;
      slug: string;
      countryCode: string;
      isActive: boolean;
      sortOrder: number;
    }
  | { ok: false; error: string } {
  const name = input.name?.trim() ?? "";
  if (name.length < 2 || name.length > 120) {
    return { ok: false, error: "Destination name must be between 2 and 120 characters." };
  }

  const slugRaw = input.slug?.trim() || name;
  const slug = toKebabSlug(slugRaw, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Destination slug must be a valid kebab-case value." };
  }

  const countryCode = (input.countryCode ?? "").trim().toUpperCase();
  if (countryCode.length > 8) {
    return { ok: false, error: "Country code must be 8 characters or fewer." };
  }

  const sortOrder =
    typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder)
      ? Math.trunc(input.sortOrder)
      : 100;

  return {
    ok: true,
    name,
    slug,
    countryCode,
    isActive: input.isActive !== false,
    sortOrder,
  };
}

async function requireDestinationManager(): Promise<
  | { ok: true; supabase: Awaited<ReturnType<typeof createSupabaseServerClient>> }
  | { ok: false; state: DestinationActionState }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageCmsDestinations(staff)) {
    return {
      ok: false,
      state: {
        ok: false,
        message: null,
        error: "You do not have permission to manage destinations.",
      },
    };
  }

  return { ok: true, supabase };
}

export async function createCmsDestinationAction(input: {
  name: string;
  slug?: string;
  countryCode?: string;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<DestinationActionState> {
  const gate = await requireDestinationManager();
  if (!gate.ok) return gate.state;

  const fields = parseDestinationFields(input);
  if (!fields.ok) {
    return { ok: false, message: null, error: fields.error };
  }

  const { data, error } = await gate.supabase
    .from("cms_destinations")
    .insert({
      name: fields.name,
      slug: fields.slug,
      country_code: fields.countryCode,
      is_active: fields.isActive,
      sort_order: fields.sortOrder,
    })
    .select("id, slug, name, country_code, is_active, sort_order")
    .single();

  if (error || !data) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to create destination."),
    };
  }

  revalidateDestinationPaths();
  return {
    ok: true,
    message: "Destination created.",
    error: null,
    destination: mapDestinationRow(data),
  };
}

export async function updateCmsDestinationAction(input: {
  id: string;
  name: string;
  slug?: string;
  countryCode?: string;
  isActive?: boolean;
  sortOrder?: number;
}): Promise<DestinationActionState> {
  const gate = await requireDestinationManager();
  if (!gate.ok) return gate.state;

  const id = parseUuid(input.id, "Destination id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  const fields = parseDestinationFields(input);
  if (!fields.ok) {
    return { ok: false, message: null, error: fields.error };
  }

  const { data, error } = await gate.supabase
    .from("cms_destinations")
    .update({
      name: fields.name,
      slug: fields.slug,
      country_code: fields.countryCode,
      is_active: fields.isActive,
      sort_order: fields.sortOrder,
    })
    .eq("id", id.data)
    .select("id, slug, name, country_code, is_active, sort_order")
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to update destination."),
    };
  }

  if (!data) {
    return {
      ok: false,
      message: null,
      error: "Destination not found or you do not have permission to update it.",
    };
  }

  revalidateDestinationPaths();
  return {
    ok: true,
    message: "Destination updated.",
    error: null,
    destination: mapDestinationRow(data),
  };
}

export async function deleteCmsDestinationAction(input: {
  id: string;
}): Promise<DestinationActionState> {
  const gate = await requireDestinationManager();
  if (!gate.ok) return gate.state;

  const id = parseUuid(input.id, "Destination id");
  if (!id.ok) {
    return { ok: false, message: null, error: id.error };
  }

  const { data, error } = await gate.supabase
    .from("cms_destinations")
    .delete()
    .eq("id", id.data)
    .select("id, slug, name, country_code, is_active, sort_order")
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      message: null,
      error: mapSafeAdminError(error, "Unable to delete destination."),
    };
  }

  if (!data) {
    return {
      ok: false,
      message: null,
      error: "Destination not found or you do not have permission to delete it.",
    };
  }

  revalidateDestinationPaths();
  return {
    ok: true,
    message: "Destination deleted.",
    error: null,
    destination: mapDestinationRow(data),
  };
}
