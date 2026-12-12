/**
 * Lightweight content-area skeleton used while CMS dashboard pages stream in.
 * Keeps the sidebar/header shell visible for faster-feeling navigation.
 */
export function CmsPageContentSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded bg-slate-100" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}

export function CmsDashboardShellSkeleton() {
  return (
    <div className="flex min-h-screen w-full bg-slate-50">
      <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <div className="h-5 w-24 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="space-y-3 px-4 py-5">
          <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-16 items-center border-b border-slate-200 bg-white px-3 sm:px-4 lg:px-4">
          <div className="h-5 w-40 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="w-full min-w-0 flex-1 px-3 py-4 sm:px-4 lg:px-4">
          <CmsPageContentSkeleton />
        </div>
      </div>
    </div>
  );
}
