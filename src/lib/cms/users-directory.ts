import type { AccountStatus, PortalType } from "@/types/rbac";

export const USERS_DIRECTORY_DEFAULT_PAGE_SIZE = 25;
export const USERS_DIRECTORY_MAX_PAGE_SIZE = 100;

export type UsersDirectoryPortal = PortalType;
export type UsersDirectoryTmsSubFilter = "all" | "office_staff" | "b2b_agent";

export type UsersDirectoryFilters = {
  portal: UsersDirectoryPortal;
  tmsSubFilter: UsersDirectoryTmsSubFilter;
  status: AccountStatus | "all";
  search: string;
  page: number;
  pageSize: number;
};

export type UsersDirectorySummary = {
  cmsCount: number;
  tmsOfficeCount: number;
  tmsAgentCount: number;
  tmsCount: number;
};

const ALLOWED_STATUSES = new Set<AccountStatus>([
  "active",
  "invited",
  "suspended",
  "deactivated",
]);

const ALLOWED_TMS_SUB = new Set<UsersDirectoryTmsSubFilter>([
  "all",
  "office_staff",
  "b2b_agent",
]);

function asNonNegativeInt(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

export function clampUsersDirectoryPageSize(raw: unknown): number {
  const n = asNonNegativeInt(raw, USERS_DIRECTORY_DEFAULT_PAGE_SIZE);
  if (n < 1) return USERS_DIRECTORY_DEFAULT_PAGE_SIZE;
  return Math.min(USERS_DIRECTORY_MAX_PAGE_SIZE, n);
}

export function clampUsersDirectoryPage(raw: unknown): number {
  const n = asNonNegativeInt(raw, 1);
  return Math.max(1, n || 1);
}

export function parseUsersDirectoryFilters(input: {
  portal?: string | null;
  tmsSubFilter?: string | null;
  status?: string | null;
  search?: string | null;
  page?: string | number | null;
  pageSize?: string | number | null;
}): UsersDirectoryFilters {
  const portal: UsersDirectoryPortal = input.portal === "tms" ? "tms" : "cms";
  const tmsRaw = (input.tmsSubFilter ?? "all").trim().toLowerCase();
  const tmsSubFilter: UsersDirectoryTmsSubFilter = ALLOWED_TMS_SUB.has(
    tmsRaw as UsersDirectoryTmsSubFilter,
  )
    ? (tmsRaw as UsersDirectoryTmsSubFilter)
    : "all";

  const statusRaw = (input.status ?? "all").trim().toLowerCase();
  const status: AccountStatus | "all" =
    statusRaw === "all"
      ? "all"
      : ALLOWED_STATUSES.has(statusRaw as AccountStatus)
        ? (statusRaw as AccountStatus)
        : "all";

  const search = typeof input.search === "string" ? input.search.trim().slice(0, 120) : "";

  return {
    portal,
    tmsSubFilter,
    status,
    search,
    page: clampUsersDirectoryPage(input.page),
    pageSize: clampUsersDirectoryPageSize(input.pageSize ?? USERS_DIRECTORY_DEFAULT_PAGE_SIZE),
  };
}

export function buildUsersDirectoryQuery(filters: UsersDirectoryFilters): string {
  const params = new URLSearchParams();
  params.set("portal", filters.portal);
  if (filters.portal === "tms" && filters.tmsSubFilter !== "all") {
    params.set("tmsSub", filters.tmsSubFilter);
  }
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.search) params.set("q", filters.search);
  if (filters.page > 1) params.set("page", String(filters.page));
  if (filters.pageSize !== USERS_DIRECTORY_DEFAULT_PAGE_SIZE) {
    params.set("pageSize", String(filters.pageSize));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function parseUsersDirectorySummary(raw: unknown): UsersDirectorySummary {
  const summaryRaw =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const cmsCount = asNonNegativeInt(summaryRaw.cms_count);
  const tmsOfficeCount = asNonNegativeInt(summaryRaw.tms_office_count);
  const tmsAgentCount = asNonNegativeInt(summaryRaw.tms_agent_count);
  return {
    cmsCount,
    tmsOfficeCount,
    tmsAgentCount,
    tmsCount: asNonNegativeInt(summaryRaw.tms_count, tmsOfficeCount + tmsAgentCount),
  };
}

export { asNonNegativeInt as usersDirectoryNonNegativeInt };
