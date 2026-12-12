export default function BookingDashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true">
      <div className="h-32 rounded-2xl border border-slate-200 bg-white p-5" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div
            key={i}
            className="h-24 rounded-xl border border-slate-200 bg-white p-4"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-44 rounded-xl border border-slate-200 bg-white" />
        <div className="h-44 rounded-xl border border-slate-200 bg-white" />
      </div>
      <div className="h-72 rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}
