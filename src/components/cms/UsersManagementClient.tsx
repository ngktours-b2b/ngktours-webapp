"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import {
  createPortalUserAction,
  deletePortalUserAction,
  updatePortalUserAction,
  type UserMutationState,
} from "@/app/cmsadmin/dashboard/users/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { ManagedRole, ManagedUser, UsersDirectoryFilters, UsersDirectorySummary } from "@/lib/cms/rbac-data";
import { buildUsersDirectoryQuery } from "@/lib/cms/users-directory";
import type { AccountStatus } from "@/types/rbac";

type UsersManagementClientProps = {
  users: ManagedUser[];
  cmsRoles: ManagedRole[];
  tmsRoles: ManagedRole[];
  summary: UsersDirectorySummary;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  filters: UsersDirectoryFilters;
  canManage: boolean;
  canDelete: boolean;
  currentUserId: string;
  isSuperAdmin: boolean;
  migrationPending: boolean;
};

type PortalTab = "cms" | "tms";
type TmsSubFilter = "all" | "office_staff" | "b2b_agent";
type CreateUserGroup = "cms_staff" | "tms_staff" | "tms_agent";

const INITIAL_MUTATION_STATE: UserMutationState = { ok: false, message: null, error: null };

const STATUS_STYLES: Record<AccountStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  invited: "bg-blue-50 text-blue-700 border-blue-200",
  suspended: "bg-amber-50 text-amber-700 border-amber-200",
  deactivated: "bg-slate-100 text-slate-600 border-slate-200",
};

function getInitials(fullName: string, email: string): string {
  const src = fullName.trim() || email.trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function isTmsUser(user: ManagedUser): boolean {
  if (user.accountType === "agent") return true;
  return user.roles.some((r) => r.portal === "tms");
}

export function UsersManagementClient({
  users,
  cmsRoles,
  tmsRoles,
  summary,
  total,
  page,
  pageSize,
  totalPages,
  filters,
  canManage,
  canDelete,
  currentUserId,
  isSuperAdmin,
  migrationPending,
}: UsersManagementClientProps) {
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [syncedSearch, setSyncedSearch] = useState(filters.search);

  // Keep the draft input aligned when URL/server filters change (React render-time sync).
  if (filters.search !== syncedSearch) {
    setSyncedSearch(filters.search);
    setSearchDraft(filters.search);
  }

  const [createOpen, setCreateOpen] = useState(false);
  const [createGroup, setCreateGroup] = useState<CreateUserGroup>(
    filters.portal === "cms" ? "cms_staff" : "tms_staff",
  );
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<ManagedUser | null>(null);

  const [createState, createAction, isCreating] = useActionState(
    createPortalUserAction,
    INITIAL_MUTATION_STATE,
  );
  const [updateState, updateAction, isUpdating] = useActionState(
    updatePortalUserAction,
    INITIAL_MUTATION_STATE,
  );
  const [deleteState, deleteAction, isDeleting] = useActionState(
    deletePortalUserAction,
    INITIAL_MUTATION_STATE,
  );

  const showActions = canManage || canDelete;
  const activeTab: PortalTab = filters.portal;
  const tmsSubFilter: TmsSubFilter = filters.tmsSubFilter;
  const statusFilter = filters.status;

  useEffect(() => {
    if (searchDraft === filters.search) return;
    const handle = window.setTimeout(() => {
      const next = {
        ...filters,
        search: searchDraft.trim(),
        page: 1,
      };
      const href = `/cmsadmin/dashboard/users${buildUsersDirectoryQuery(next)}`;
      startNavigation(() => {
        router.push(href);
      });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchDraft, filters, router, startNavigation]);

  function navigateDirectory(
    patch: Partial<{
      portal: PortalTab;
      tmsSubFilter: TmsSubFilter;
      status: AccountStatus | "all";
      search: string;
      page: number;
    }>,
  ) {
    const next = {
      ...filters,
      ...patch,
      search: patch.search !== undefined ? patch.search.trim() : filters.search,
    };
    const href = `/cmsadmin/dashboard/users${buildUsersDirectoryQuery(next)}`;
    startNavigation(() => {
      router.push(href);
    });
  }

  const assignableRolesForCreate = useMemo(() => {
    if (createGroup === "cms_staff") {
      return cmsRoles.filter((r) => r.isActive && (isSuperAdmin || r.slug !== "super_admin"));
    }
    if (createGroup === "tms_agent") {
      return tmsRoles.filter((r) => r.isActive && r.scope === "agent");
    }
    return tmsRoles.filter((r) => r.isActive && r.scope === "staff");
  }, [createGroup, cmsRoles, tmsRoles, isSuperAdmin]);

  const assignableRolesForEdit = useMemo(() => {
    if (!editingUser) return [];
    if (editingUser.accountType === "agent") {
      return tmsRoles.filter((r) => r.isActive && r.scope === "agent");
    }
    if (
      activeTab === "tms" &&
      isTmsUser(editingUser) &&
      !editingUser.roles.some((r) => r.portal === "cms")
    ) {
      return tmsRoles.filter((r) => r.isActive && r.scope === "staff");
    }
    return [...cmsRoles, ...tmsRoles].filter(
      (r) => r.isActive && r.scope !== "agent" && (isSuperAdmin || r.slug !== "super_admin"),
    );
  }, [editingUser, activeTab, cmsRoles, tmsRoles, isSuperAdmin]);

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, total);

  return (
    <div className="space-y-6">
      {migrationPending ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          <MaterialIcon name="info" className="mt-0.5 shrink-0 text-[20px] text-amber-600" />
          <div>
            <p className="font-semibold">Dual-Portal RBAC Migration (05) Pending in Supabase</p>
            <p className="mt-0.5 text-xs text-amber-700">
              Run <code className="font-mono">supabase/migrations/20261204000001_05_dual_portal_rbac_cms_tms.sql</code> in
              Supabase SQL Editor to activate the new TMS roles (TMS Admin, TMS Accounts, TMS Reservation, B2B Agent)
              and portal column.
            </p>
          </div>
        </div>
      ) : null}

      {/* Top Header & Portal Switcher */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">User Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage internal CMS users separately from TMS office staff (Admin, Accounts, Reservation) and B2B Agents.
          </p>
        </div>

        {canManage ? (
          <button
            type="button"
            onClick={() => {
              setCreateGroup(activeTab === "cms" ? "cms_staff" : "tms_staff");
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <MaterialIcon name="person_add" className="text-[18px]" />
            <span>Add User</span>
          </button>
        ) : null}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">CMS Users</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <MaterialIcon name="admin_panel_settings" className="text-[20px]" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{summary.cmsCount}</p>
          <p className="mt-1 text-xs text-slate-500">Controlled by CMS RBAC roles</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">TMS Office Staff</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <MaterialIcon name="badge" className="text-[20px]" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{summary.tmsOfficeCount}</p>
          <p className="mt-1 text-xs text-slate-500">Admins, Accounts, Reservation</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">TMS B2B Agents</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <MaterialIcon name="business_center" className="text-[20px]" />
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{summary.tmsAgentCount}</p>
          <p className="mt-1 text-xs text-slate-500">Travel agency portal accounts</p>
        </div>
      </div>

      {/* Main Table Card (TailAdmin style) */}
      <div
        className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs ${
          isNavigating ? "opacity-70" : ""
        }`}
      >
        {/* Segmented Portal Tabs */}
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-6" role="tablist" aria-label="User portal type">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cms"}
              onClick={() =>
                navigateDirectory({
                  portal: "cms",
                  tmsSubFilter: "all",
                  page: 1,
                })
              }
              className={`border-b-2 pb-3.5 text-sm font-semibold transition ${
                activeTab === "cms"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              CMS Users ({summary.cmsCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "tms"}
              onClick={() =>
                navigateDirectory({
                  portal: "tms",
                  tmsSubFilter: "all",
                  page: 1,
                })
              }
              className={`border-b-2 pb-3.5 text-sm font-semibold transition ${
                activeTab === "tms"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              TMS Users — Office Staff &amp; B2B Agents ({summary.tmsCount})
            </button>
          </div>

          {activeTab === "tms" ? (
            <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-slate-100 p-1 sm:mb-2">
              {(
                [
                  { id: "all", label: "All TMS" },
                  { id: "office_staff", label: "Office Staff" },
                  { id: "b2b_agent", label: "B2B Agents" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    navigateDirectory({
                      tmsSubFilter: chip.id,
                      page: 1,
                    })
                  }
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    tmsSubFilter === chip.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <MaterialIcon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-slate-400"
            />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search name, email, or role..."
              aria-label="Search users"
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="user-status-filter" className="text-xs font-medium text-slate-500">
              Status:
            </label>
            <select
              id="user-status-filter"
              value={statusFilter}
              onChange={(e) =>
                navigateDirectory({
                  status: e.target.value as AccountStatus | "all",
                  page: 1,
                })
              }
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="invited">Invited</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5">Assigned Roles</th>
                <th className="px-5 py-3.5">Status</th>
                {showActions ? <th className="px-5 py-3.5 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={showActions ? 5 : 4} className="px-5 py-12 text-center text-slate-500">
                    No {activeTab.toUpperCase()} users match your current filter.
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id} className="transition hover:bg-slate-50/60">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                          {getInitials(user.fullName, user.email)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {user.fullName || "Unnamed User"}
                          </p>
                          <p className="truncate text-xs text-slate-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      {user.accountType === "agent" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          B2B Agent
                        </span>
                      ) : activeTab === "tms" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          TMS Office Staff
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                          CMS Staff
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {user.roles.length === 0 ? (
                          <span className="text-xs text-slate-400">No role assigned</span>
                        ) : (
                          user.roles.map((role) => (
                            <span
                              key={role.id}
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                                role.portal === "cms"
                                  ? "border-blue-200 bg-blue-50/70 text-blue-700"
                                  : "border-indigo-200 bg-indigo-50/70 text-indigo-700"
                              }`}
                            >
                              {role.name}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[user.status]}`}
                      >
                        {user.status}
                      </span>
                    </td>
                    {showActions ? (
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => setEditingUser(user)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                            >
                              <MaterialIcon name="edit" className="text-[15px]" />
                              <span>Manage</span>
                            </button>
                          ) : null}
                          {canDelete && user.id !== currentUserId ? (
                            <button
                              type="button"
                              onClick={() => setDeletingUser(user)}
                              aria-label={`Permanently delete ${user.fullName || user.email}`}
                              className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-white p-1.5 text-red-600 transition hover:bg-red-50"
                            >
                              <MaterialIcon name="delete" className="text-[18px]" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            {total === 0
              ? "No users on this page."
              : `Showing ${rangeStart}–${rangeEnd} of ${total} users`}
            {isNavigating ? " · Loading…" : null}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || isNavigating}
              onClick={() => navigateDirectory({ page: Math.max(1, page - 1) })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-xs font-medium text-slate-600">
              Page {totalPages === 0 ? 0 : page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={totalPages === 0 || page >= totalPages || isNavigating}
              onClick={() => navigateDirectory({ page: page + 1 })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create User Modal */}
      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 id="create-user-title" className="text-lg font-bold text-slate-900">
                  Add Portal User
                </h2>
                <p className="text-xs text-slate-500">
                  Create a CMS user, TMS Office Staff member, or B2B Agent with portal-specific roles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <form action={createAction} className="mt-4 space-y-4">
              {createState.error ? (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {createState.error}
                </div>
              ) : null}
              {createState.ok && createState.message ? (
                <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
                  {createState.message}
                </div>
              ) : null}

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  User Portal &amp; Type
                </label>
                <input type="hidden" name="userGroup" value={createGroup} />
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "cms_staff", label: "CMS User" },
                      { id: "tms_staff", label: "TMS Office Staff" },
                      { id: "tms_agent", label: "TMS B2B Agent" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCreateGroup(opt.id)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        createGroup === opt.id
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-full-name" className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Name *
                  </label>
                  <input
                    id="new-full-name"
                    name="fullName"
                    type="text"
                    required
                    placeholder="e.g. Ayesha Khan"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="new-status" className="mb-1 block text-xs font-semibold text-slate-700">
                    Status
                  </label>
                  <select
                    id="new-status"
                    name="status"
                    defaultValue="active"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="invited">Invited</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="new-email" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Address *
                </label>
                <input
                  id="new-email"
                  name="email"
                  type="email"
                  required
                  placeholder="user@ngktours.com"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-password" className="mb-1 block text-xs font-semibold text-slate-700">
                  Initial Password (min 12 chars) *
                </label>
                <input
                  id="new-password"
                  name="password"
                  type="password"
                  required
                  minLength={12}
                  placeholder="Strong temporary password"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-700">
                  Assign {createGroup === "cms_staff" ? "CMS" : "TMS"} Roles *
                </p>
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
                  {assignableRolesForCreate.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No roles available for this category yet. Apply Migration 05 or create a role first.
                    </p>
                  ) : (
                    assignableRolesForCreate.map((role) => (
                      <label
                        key={role.id}
                        className="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          name="roleIds"
                          value={role.id}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span className="text-xs">
                          <span className="block font-semibold text-slate-900">{role.name}</span>
                          <span className="text-slate-500">{role.description}</span>
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {isCreating ? "Creating..." : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Edit User Modal */}
      {editingUser ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 id="edit-user-title" className="text-lg font-bold text-slate-900">
                  Manage User
                </h2>
                <p className="text-xs text-slate-500">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <form action={updateAction} className="mt-4 space-y-4">
              <input type="hidden" name="userId" value={editingUser.id} />

              {updateState.error ? (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {updateState.error}
                </div>
              ) : null}
              {updateState.ok && updateState.message ? (
                <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
                  {updateState.message}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-full-name" className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="edit-full-name"
                    name="fullName"
                    type="text"
                    required
                    defaultValue={editingUser.fullName}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-status" className="mb-1 block text-xs font-semibold text-slate-700">
                    Account Status
                  </label>
                  <select
                    id="edit-status"
                    name="status"
                    defaultValue={editingUser.status}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="invited">Invited (pending activation)</option>
                    <option value="suspended">Suspended</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <p className="text-xs font-semibold text-slate-700">Login MFA / OTP</p>
                {editingUser.accountType === "agent" ? (
                  <>
                    <input type="hidden" name="mfaEnabled" value="true" />
                    <input type="hidden" name="mfaBypass" value="false" />
                    <p className="text-xs text-slate-600">
                      Email OTP MFA is mandatory for B2B agent accounts and cannot be disabled or
                      bypassed.
                    </p>
                  </>
                ) : (
                  <>
                    <label className="flex items-start gap-2.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        name="mfaEnabled"
                        value="true"
                        defaultChecked={editingUser.mfaEnabled}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <span>
                        Require email OTP after password (recommended). Disabling this alone never
                        grants MFA bypass.
                      </span>
                    </label>
                    {isSuperAdmin ? (
                      <label className="flex items-start gap-2.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          name="mfaBypass"
                          value="true"
                          defaultChecked={editingUser.mfaBypass}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          Bypass OTP (Super Admin break-glass for authorized staff with an active
                          staff role).
                        </span>
                      </label>
                    ) : (
                      <input
                        type="hidden"
                        name="mfaBypass"
                        value={editingUser.mfaBypass ? "true" : "false"}
                      />
                    )}
                  </>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-700">Assigned Roles</p>
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
                  {assignableRolesForEdit.map((role) => {
                    const checked = editingUser.roles.some((r) => r.id === role.id);
                    return (
                      <label
                        key={role.id}
                        className="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          name="roleIds"
                          value={role.id}
                          defaultChecked={checked}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span className="text-xs">
                          <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                            {role.name}
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                              {role.portal}
                            </span>
                          </span>
                          <span className="text-slate-500">{role.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {isUpdating ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Permanent Delete Modal */}
      {deletingUser ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 id="delete-user-title" className="text-lg font-bold text-slate-900">
                  Permanently delete user
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  This removes the Auth account and profile. Soft-delete is not implemented yet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                aria-label="Close delete dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            {deleteState.ok && deleteState.message ? (
              <div className="mt-4 space-y-4">
                <div
                  role="status"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700"
                >
                  {deleteState.message}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDeletingUser(null)}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form action={deleteAction} className="mt-4 space-y-4">
                <input type="hidden" name="userId" value={deletingUser.id} />
                {deleteState.error ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                  >
                    {deleteState.error}
                  </div>
                ) : null}
                <div className="rounded-xl border border-red-100 bg-red-50/70 px-3.5 py-3 text-xs text-red-800">
                  <p className="font-semibold">
                    {deletingUser.fullName || "Unnamed User"} · {deletingUser.email}
                  </p>
                  <p className="mt-1">
                    Type the email address below to confirm permanent deletion.
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="confirm-delete-email"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Confirm email *
                  </label>
                  <input
                    id="confirm-delete-email"
                    name="confirmEmail"
                    type="email"
                    required
                    autoComplete="off"
                    placeholder={deletingUser.email}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-red-600 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDeletingUser(null)}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isDeleting}
                    className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    {isDeleting ? "Deleting..." : "Delete permanently"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
