"use client";

import { useMemo, useState } from "react";
import { RbacPortalManager } from "@/components/cms/RbacPortalManager";
import type { ManagedPermission, ManagedRole } from "@/lib/cms/rbac-data";
import type { PortalType } from "@/types/rbac";

type PortalBundle = {
  roles: ManagedRole[];
  permissions: ManagedPermission[];
  migrationPending: boolean;
};

type RbacTabsClientProps = {
  initialPortal: PortalType;
  canManage: boolean;
  cms: PortalBundle;
  tms: PortalBundle;
};

const TABS: { id: PortalType; label: string; title: string; subtitle: string }[] = [
  {
    id: "cms",
    label: "CMS Roles & RBAC",
    title: "CMS Roles & Permissions",
    subtitle:
      "Control what internal CMS users can see and manage across the website CMS dashboard.",
  },
  {
    id: "tms",
    label: "TMS Roles & RBAC",
    title: "TMS Roles & Permissions",
    subtitle:
      "Control what TMS Office Staff (Admins, Accounts, Reservation) and B2B Agents can see and manage.",
  },
];

export function RbacTabsClient({
  initialPortal,
  canManage,
  cms,
  tms,
}: RbacTabsClientProps) {
  const [activePortal, setActivePortal] = useState<PortalType>(initialPortal);

  const activeTab = useMemo(
    () => TABS.find((tab) => tab.id === activePortal) ?? TABS[0],
    [activePortal],
  );

  const activeData = activePortal === "cms" ? cms : tms;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Roles & RBAC</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage CMS and TMS roles, permissions, and access control from one place.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Roles and RBAC portals"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-px"
      >
        {TABS.map((tab) => {
          const selected = tab.id === activePortal;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`rbac-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`rbac-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActivePortal(tab.id)}
              className={`-mb-px inline-flex items-center rounded-t-lg border px-4 py-2.5 text-sm font-semibold transition ${
                selected
                  ? "border-slate-200 border-b-white bg-white text-blue-700"
                  : "border-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`rbac-panel-${activeTab.id}`}
        aria-labelledby={`rbac-tab-${activeTab.id}`}
      >
        <RbacPortalManager
          key={activeTab.id}
          portal={activeTab.id}
          title={activeTab.title}
          subtitle={activeTab.subtitle}
          roles={activeData.roles}
          permissions={activeData.permissions}
          canManage={canManage}
          migrationPending={activeData.migrationPending}
          embedded
        />
      </div>
    </div>
  );
}
