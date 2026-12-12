"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { CMS_PAGES_CACHE_TAG } from "@/lib/cms/public-cache-tags";
import { getVerifiedCmsContext } from "@/lib/auth/staff-auth";
import { canManageCmsPages } from "@/lib/cms/pages-permissions";
import { defaultSectionsForSlug } from "@/lib/cms/pages/default-layouts";
import { parseCmsPageEditor } from "@/lib/cms/pages/parse-admin-page";
import { getRouteBinding } from "@/lib/cms/pages/route-bindings";
import { validatePageSections } from "@/lib/cms/pages/validate-page-sections";
import { isValidSlug, toKebabSlug } from "@/lib/media/object-keys";
import { enforceRateLimit } from "@/lib/security/rate-limit-enforce";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { mapSafeAdminError } from "@/lib/validation/cms";
import type { Json } from "@/types/database.types";
import type {
  CmsPageActionState,
  CmsPageContextType,
  CmsPageKind,
  CmsPageSection,
} from "@/types/cms-pages";
import { CMS_PAGE_KINDS, CMS_PAGE_CONTEXT_TYPES } from "@/types/cms-pages";

export type { CmsPageActionState };

function fail(error: string): CmsPageActionState {
  return { ok: false, message: null, error };
}

function ok(message: string, page?: CmsPageActionState["page"]): CmsPageActionState {
  return { ok: true, message, error: null, page: page ?? null };
}

function revalidateCmsPagesPaths(slug?: string) {
  revalidatePath("/cmsadmin/dashboard/content/pages");
  if (slug) {
    revalidatePath(`/cmsadmin/dashboard/content/pages/${slug}`);
  }
}

function revalidatePublicPathsForSlug(slug: string) {
  revalidateTag(CMS_PAGES_CACHE_TAG, { expire: 0 });
  const binding = getRouteBinding(slug);
  if (!binding) return;

  if (binding.slug === "home") {
    revalidatePath("/");
    return;
  }
  if (binding.slug === "all-destinations") {
    revalidatePath("/destinations");
    return;
  }
  if (binding.slug === "destination-detail") {
    revalidatePath("/destinations");
    // Layout template for every destination detail route.
    revalidatePath("/destinations", "layout");
  }
}

function sectionsToJson(sections: CmsPageSection[]): Json {
  return sections as unknown as Json;
}

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = error.message ?? "";
  return (
    code === "PGRST202" ||
    code === "42883" ||
    /could not find the function|does not exist/i.test(message)
  );
}

async function requirePagesManager(): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
      userId: string;
    }
  | { ok: false; state: CmsPageActionState }
> {
  const supabase = await createSupabaseServerClient();
  const staff = await getVerifiedCmsContext(supabase);

  if (!canManageCmsPages(staff)) {
    return {
      ok: false,
      state: fail("You do not have permission to manage CMS pages."),
    };
  }

  return { ok: true, supabase, userId: staff!.userId };
}

async function enforcePagesRateLimit(userId: string): Promise<CmsPageActionState | null> {
  const rate = await enforceRateLimit({
    key: `cms-pages:${userId}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return fail("Too many page updates. Please wait a moment and try again.");
  }
  return null;
}

async function loadEditorPage(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  slug: string,
): Promise<CmsPageActionState["page"]> {
  const { data, error } = await supabase.rpc("admin_get_cms_page_editor", {
    p_slug: slug,
  });
  if (error || data == null) return null;
  return parseCmsPageEditor(data);
}

function parseCreateInput(input: {
  slug: string;
  title: string;
  pageKind: string;
  contextType?: string | null;
}):
  | {
      ok: true;
      slug: string;
      title: string;
      pageKind: CmsPageKind;
      contextType: CmsPageContextType | null;
    }
  | { ok: false; error: string } {
  const title = input.title.trim();
  if (title.length < 1 || title.length > 200) {
    return { ok: false, error: "Page title must be between 1 and 200 characters." };
  }

  const slug = toKebabSlug(input.slug.trim() || title, 80);
  if (!isValidSlug(slug) || slug.length < 2) {
    return { ok: false, error: "Page slug must be a valid kebab-case value." };
  }

  const pageKindRaw = input.pageKind.trim().toLowerCase();
  if (!(CMS_PAGE_KINDS as readonly string[]).includes(pageKindRaw)) {
    return { ok: false, error: "Invalid page kind." };
  }
  const pageKind = pageKindRaw as CmsPageKind;

  let contextType: CmsPageContextType | null = null;
  if (pageKind === "dynamic_template") {
    const contextRaw = (input.contextType ?? "").trim().toLowerCase();
    if (!(CMS_PAGE_CONTEXT_TYPES as readonly string[]).includes(contextRaw)) {
      return {
        ok: false,
        error: "Dynamic template pages require a destination context type.",
      };
    }
    contextType = contextRaw as CmsPageContextType;
  }

  return { ok: true, slug, title, pageKind, contextType };
}

export async function saveCmsPageDraftAction(
  slug: string,
  sections: CmsPageSection[],
): Promise<CmsPageActionState> {
  const gate = await requirePagesManager();
  if (!gate.ok) return gate.state;

  const slugValue = toKebabSlug(slug.trim(), 80);
  if (!isValidSlug(slugValue) || slugValue.length < 2) {
    return fail("Invalid page slug.");
  }

  const validated = validatePageSections(sections);
  if (!validated.ok) {
    return fail(validated.error);
  }

  const limited = await enforcePagesRateLimit(gate.userId);
  if (limited) return limited;

  const { error } = await gate.supabase.rpc("admin_save_cms_page_draft", {
    p_slug: slugValue,
    p_sections: sectionsToJson(validated.sections),
  });

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "CMS pages are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(mapSafeAdminError(error, "Unable to save page draft."));
  }

  const page = await loadEditorPage(gate.supabase, slugValue);
  revalidateCmsPagesPaths(slugValue);
  return ok("Draft saved.", page);
}

export async function publishCmsPageAction(slug: string): Promise<CmsPageActionState> {
  const gate = await requirePagesManager();
  if (!gate.ok) return gate.state;

  const slugValue = toKebabSlug(slug.trim(), 80);
  if (!isValidSlug(slugValue) || slugValue.length < 2) {
    return fail("Invalid page slug.");
  }

  const limited = await enforcePagesRateLimit(gate.userId);
  if (limited) return limited;

  const { error } = await gate.supabase.rpc("admin_publish_cms_page", {
    p_slug: slugValue,
  });

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "CMS pages are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(mapSafeAdminError(error, "Unable to publish page."));
  }

  const page = await loadEditorPage(gate.supabase, slugValue);
  revalidateCmsPagesPaths(slugValue);
  revalidatePublicPathsForSlug(slugValue);
  return ok("Page published.", page);
}

export async function createCmsPageAction(input: {
  slug: string;
  title: string;
  pageKind: string;
  contextType?: string | null;
}): Promise<CmsPageActionState> {
  const gate = await requirePagesManager();
  if (!gate.ok) return gate.state;

  const fields = parseCreateInput(input);
  if (!fields.ok) {
    return fail(fields.error);
  }

  const initialSections = defaultSectionsForSlug(fields.slug) ?? [];
  const validated = validatePageSections(initialSections);
  if (!validated.ok) {
    return fail(validated.error);
  }

  const limited = await enforcePagesRateLimit(gate.userId);
  if (limited) return limited;

  const { data, error } = await gate.supabase.rpc("admin_create_cms_page", {
    p_slug: fields.slug,
    p_title: fields.title,
    p_page_kind: fields.pageKind,
    p_context_type: fields.contextType,
    p_initial_sections: sectionsToJson(validated.sections),
  });

  if (error) {
    if (isMissingRpcError(error)) {
      return fail(
        "CMS pages are not available yet. Apply the latest database-ngk-patch.sql in Supabase.",
      );
    }
    return fail(mapSafeAdminError(error, "Unable to create page."));
  }

  const payload =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  const createdSlug =
    payload && typeof payload.slug === "string" ? payload.slug : fields.slug;
  const createdId =
    payload && typeof payload.id === "string" ? payload.id : crypto.randomUUID();

  const page =
    (await loadEditorPage(gate.supabase, createdSlug)) ??
    ({
      id: createdId,
      slug: createdSlug,
      title: fields.title,
      pageKind: fields.pageKind,
      contextType: fields.contextType,
      status: "draft",
      draftSections: validated.sections,
      publishedSections: validated.sections,
      publishedAt: null,
      updatedAt: new Date().toISOString(),
    } satisfies NonNullable<CmsPageActionState["page"]>);

  revalidateCmsPagesPaths(createdSlug);
  return ok("Page created.", page);
}
