export function App() {
  return (
    <div className="relative overflow-hidden bg-zinc-950 p-5 text-zinc-100">
      {/* Subtle purple ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-purple-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -left-16 h-36 w-36 rounded-full bg-violet-500/15 blur-3xl"
      />

      <div className="relative flex flex-col gap-4">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-500/30 bg-gradient-to-br from-purple-600/30 to-violet-900/40 shadow-lg shadow-purple-950/50">
              <span className="text-lg font-bold tracking-tight text-purple-300">
                B
              </span>
            </div>
            <div>
              <h1 className="bg-gradient-to-r from-white via-purple-100 to-purple-300 bg-clip-text text-xl font-bold tracking-tight text-transparent">
                BaitBuddy
              </h1>
              <p className="text-xs text-zinc-400">
                Watch smarter. Waste less time.
              </p>
            </div>
          </div>
        </header>

        {/* Divider */}
        <div className="h-px w-full bg-gradient-to-r from-transparent via-purple-500/30 to-transparent" />

        {/* Status Card */}
        <section className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3.5 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
              </span>
              <span className="text-sm font-medium text-emerald-400">
                Extension Active
              </span>
            </div>
            <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-300">
              v0.1.0
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;
