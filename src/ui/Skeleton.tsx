export function HomeSkeleton() {
  return (
    <main className="home" aria-busy="true" aria-label="正在載入陣容資料">
      <section className="home-hero">
        <div className="skel skel-title" />
        <div className="skel-chip-row">
          <span className="skel skel-chip" />
          <span className="skel skel-chip" />
          <span className="skel skel-chip" />
          <span className="skel skel-chip" />
        </div>
      </section>
      <div className="tier-window skel-window">
        <div className="skel-bar" />
        <div className="skel-tiers">
          {["S", "A", "B"].map((tier) => (
            <div key={tier} className="skel-tier-row">
              <div className="skel skel-tier-badge" />
              <div className="skel-card-grid">
                <div className="skel skel-card" />
                <div className="skel skel-card" />
                <div className="skel skel-card" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function PageSkeleton({ label = "正在載入頁面" }: { label?: string }) {
  return (
    <main className="page-skeleton" aria-busy="true" aria-label={label}>
      <div className="skel skel-head-line" />
      <div className="skel skel-sub-line" />
      <div className="skel-panel-grid">
        <div className="skel skel-panel-lg" />
        <div className="skel skel-panel-sm" />
      </div>
    </main>
  );
}
