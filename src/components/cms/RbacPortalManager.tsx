"use client";

import { useActionState, useMemo, useState } from "react";
import {
  createRoleAction,
  updateRolePermissionsAction,
  type RbacMutationState,
} from "@/app/cmsadmin/dashboard/rbac/actions";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import type { ManagedPermission, ManagedRole } from "@/lib/cms/rbac-data";
import type { PortalType } from "@/types/rbac";

type RbacPortalManagerProps = {
  portal: PortalType;
  title: string;
  subtitle: string;
  roles: ManagedRole[];
  permissions: ManagedPermission[];
  canManage: boolean;
  migrationPending: boolean;
  /** When true, omit the large page title (used inside Roles & RBAC tabs). */
  embedded?: boolean;
};

const INITIAL_STATE: RbacMutationState = { ok: false, message: null, error: null };

function slugifyRoleName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export function RbacPortalManager({
  portal,
  title,
  subtitle,
  roles,
  permissions,
  canManage,
  migrationPending,
  embedded = false,
}: RbacPortalManagerProps) {
  const [selectedRoleId, setSelectedRoleId] = useState<string>(roles[0]?.id ?? "");
  const [createOpen, setCreateOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleSlug, setNewRoleSlug] = useState("");

  const [saveState, saveAction, isSaving] = useActionState(
    updateRolePermissionsAction,
    INITIAL_STATE,
  );
  const [createState, createAction, isCreating] = useActionState(createRoleAction, INITIAL_STATE);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId],
  );

  const permissionsByModule = useMemo(() => {
    const groups = new Map<string, ManagedPermission[]>();
    for (const perm of permissions) {
      const list = groups.get(perm.module) ?? [];
      list.push(perm);
      groups.set(perm.module, list);
    }
    return [...groups.entries()];
  }, [permissions]);

  const isLockedRole = selectedRole?.slug === "super_admin";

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
              Supabase SQL Editor to seed all TMS roles (TMS Admin, TMS Accounts, TMS Reservation, B2B Agent) and
              granular TMS permissions.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {!embedded ? (
            <>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                    portal === "cms"
                      ? "bg-blue-50 text-blue-700"
                      : "bg-indigo-50 text-indigo-700"
                  }`}
                >
                  {portal.toUpperCase()} RBAC
                </span>
              </div>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
            </>
          ) : (
            <span
              className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                portal === "cms"
                  ? "bg-blue-50 text-blue-700"
                  : "bg-indigo-50 text-indigo-700"
              }`}
            >
              {portal.toUpperCase()} RBAC
            </span>
          )}
          <p className={`${embedded ? "mt-2" : "mt-1"} text-sm text-slate-600`}>{subtitle}</p>
        </div>

        {canManage ? (
          <button
            type="button"
            onClick={() => {
              setNewRoleName("");
              setNewRoleSlug("");
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <MaterialIcon name="add_moderator" className="text-[18px]" />
            <span>Create {portal.toUpperCase()} Role</span>
          </button>
        ) : null}
      </div>

      {/* Two-Column RBAC Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Roles List */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-4">
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {portal.toUpperCase()} Roles ({roles.length})
            </h2>
          </div>

          <ul className="space-y-1.5">
            {roles.map((role) => {
              const active = selectedRole?.id === role.id;
              return (
                <li key={role.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-blue-600 bg-blue-50/60"
                        : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{role.name}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        {role.scope === "agent" ? "B2B Agent" : role.scope}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{role.description}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-mono">{role.slug}</span>
                      <span className="font-medium text-slate-600">
                        {role.permissionIds.length} perms
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Right: Permission Matrix */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-8">
          {!selectedRole ? (
            <p className="text-sm text-slate-500">Select a role to view its permissions.</p>
          ) : (
            <form key={selectedRole.id} action={saveAction} className="space-y-5">
              <input type="hidden" name="roleId" value={selectedRole.id} />
              <input type="hidden" name="portal" value={portal} />

              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{selectedRole.name}</h2>
                    {selectedRole.isSystem ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                        System Role
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">
                        Custom Role
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">{selectedRole.description}</p>
                </div>

                {canManage && !isLockedRole ? (
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    <MaterialIcon name="save" className="text-[16px]" />
                    <span>{isSaving ? "Saving..." : "Save Permissions"}</span>
                  </button>
                ) : null}
              </div>

              {isLockedRole ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
                  <strong>Super Admin</strong> has unrestricted system-wide access and cannot have permissions removed.
                </div>
              ) : null}

              {saveState.error ? (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {saveState.error}
                </div>
              ) : null}
              {saveState.ok && saveState.message ? (
                <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
                  {saveState.message}
                </div>
              ) : null}

              <div className="space-y-5">
                {permissionsByModule.map(([moduleName, modulePerms]) => (
                  <div key={moduleName} className="rounded-xl border border-slate-200 p-4">
                    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                      {moduleName}
                    </h3>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {modulePerms.map((perm) => {
                        const checked = selectedRole.permissionIds.includes(perm.id);
                        return (
                          <label
                            key={perm.id}
                            className={`flex items-start gap-2.5 rounded-lg border p-2.5 transition ${
                              canManage && !isLockedRole
                                ? "cursor-pointer border-slate-100 hover:border-slate-200 hover:bg-slate-50"
                                : "border-slate-100 bg-slate-50/50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              name="permissionIds"
                              value={perm.id}
                              defaultChecked={checked}
                              disabled={!canManage || isLockedRole}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-60"
                            />
                            <span className="min-w-0 text-xs">
                              <span className="block font-semibold text-slate-900">{perm.name}</span>
                              <span className="block font-mono text-[10px] text-slate-400">
                                {perm.code}
                              </span>
                              <span className="mt-0.5 block text-slate-500">{perm.description}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </form>
          )}
        </section>
      </div>

      {/* Create Role Modal */}
      {createOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-role-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 id="create-role-title" className="text-lg font-bold text-slate-900">
                  Create Custom {portal.toUpperCase()} Role
                </h2>
                <p className="text-xs text-slate-500">
                  Define a new role and pick the {portal.toUpperCase()} permissions it grants.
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
              <input type="hidden" name="portal" value={portal} />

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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="role-name" className="mb-1 block text-xs font-semibold text-slate-700">
                    Role Name *
                  </label>
                  <input
                    id="role-name"
                    name="name"
                    type="text"
                    required
                    value={newRoleName}
                    onChange={(e) => {
                      setNewRoleName(e.target.value);
                      setNewRoleSlug(slugifyRoleName(e.target.value));
                    }}
                    placeholder={portal === "cms" ? "e.g. SEO Editor" : "e.g. Senior Ticketing"}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="role-slug" className="mb-1 block text-xs font-semibold text-slate-700">
                    Slug *
                  </label>
                  <input
                    id="role-slug"
                    name="slug"
                    type="text"
                    required
                    value={newRoleSlug}
                    onChange={(e) => setNewRoleSlug(e.target.value)}
                    placeholder="e.g. seo_editor"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {portal === "tms" ? (
                <div>
                  <label htmlFor="role-scope" className="mb-1 block text-xs font-semibold text-slate-700">
                    TMS User Scope
                  </label>
                  <select
                    id="role-scope"
                    name="scope"
                    defaultValue="staff"
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="staff">Office Staff (Admin / Accounts / Reservation)</option>
                    <option value="agent">B2B Agent</option>
                  </select>
                </div>
              ) : (
                <input type="hidden" name="scope" value="staff" />
              )}

              <div>
                <label htmlFor="role-desc" className="mb-1 block text-xs font-semibold text-slate-700">
                  Description
                </label>
                <input
                  id="role-desc"
                  name="description"
                  type="text"
                  placeholder="Short description of what this role can access"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-700">
                  Initial {portal.toUpperCase()} Permissions
                </p>
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
                  {permissions.map((perm) => (
                    <label
                      key={perm.id}
                      className="flex cursor-pointer items-start gap-2 rounded-lg p-1 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        name="permissionIds"
                        value={perm.id}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <span className="text-xs">
                        <span className="font-semibold text-slate-900">{perm.name}</span>{" "}
                        <span className="font-mono text-[10px] text-slate-400">({perm.code})</span>
                      </span>
                    </label>
                  ))}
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
                  {isCreating ? "Creating..." : "Create Role"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
