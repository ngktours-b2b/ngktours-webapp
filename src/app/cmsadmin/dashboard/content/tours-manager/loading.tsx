export default function ToursManagerLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading Tours Manager dashboard"
      className="animate-pulse space-y-6"
    >
      {/* Header skeleton */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="h-6 w-44 rounded-md bg-slate-200" />
          <div className="h-4 w-80 max-w-full rounded-md bg-slate-100" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-32 rounded-lg bg-slate-200" />
          <div className="h-9 w-32 rounded-lg bg-slate-100" />
          <div className="h-9 w-40 rounded-lg bg-slate-100" />
        </div>
      </div>

      {/* 4 Summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-24 rounded bg-slate-200" />
              <div className="h-9 w-9 rounded-lg bg-slate-100" />
            </div>
            <div className="mt-4 h-8 w-16 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-36 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      {/* Pricing & Availability overview skeleton */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="h-5 w-52 rounded bg-slate-200" />
        <div className="mt-2 h-3.5 w-80 max-w-full rounded bg-slate-100" />
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-lg border border-slate-100 bg-slate-50"
            />
          ))}
        </div>
      </div>

      {/* Attention + Recent Tours */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="h-72 rounded-xl border border-slate-200 bg-white xl:col-span-5" />
        <div className="h-72 rounded-xl border border-slate-200 bg-white xl:col-span-7" />
      </div>
    </div>
  );
}
