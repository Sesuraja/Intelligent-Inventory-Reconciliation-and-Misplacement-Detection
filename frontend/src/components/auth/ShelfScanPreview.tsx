import { AlertTriangle, Wifi, ScanBarcode, Layers, BarChart2, Monitor, Mic } from 'lucide-react';

export function ShelfScanPreview() {
  return (
    <aside className="hero-showcase" aria-label="Intelligent Inventory & Misplacement Detection">
      <img
        src="/warehouse-login-hero.jpg?v=3"
        alt=""
        aria-hidden="true"
        className="hero-bg-img"
        fetchPriority="high"
      />
      <div className="hero-scrim" aria-hidden="true" />
      <div className="hero-scan-sweep" aria-hidden="true" />
      <svg className="hero-curve" viewBox="0 0 80 600" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,0 L80,0 C20,170 20,430 80,600 L0,600 Z" fill="#ffffff" />
      </svg>

      {/* Animated HUD: Misplacement Detected & RFID Target */}
      <div className="hero-hud" aria-hidden="true">
        <div className="hud-card">
          <div className="hud-grid">
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell is-alert" />
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell" />
            <span className="hud-cell is-alert" />
            <span className="hud-cell is-alert-soft" />
          </div>
          <div className="hud-alert-box">
            <span className="hud-alert-icon">
              <AlertTriangle size={20} />
            </span>
            <strong>Misplacement<br />Detected</strong>
          </div>
        </div>

        <span className="hud-link-line" />

        <div className="hud-rfid-target">
          <Wifi size={22} className="hud-wifi" />
          <div className="hud-bracket">
            <i className="corner tl" />
            <i className="corner tr" />
            <i className="corner bl" />
            <i className="corner br" />
            <span className="hud-bracket-laser" />
            <span className="hud-tag-chip" />
          </div>
        </div>
      </div>

      {/* Headline + Bottom Feature Strip */}
      <div className="hero-bottom">
        <div className="hero-copy">
          <span className="hero-bar" aria-hidden="true" />
          <div>
            <h2>AI Enabled Inventory Warehouse</h2>
          </div>
        </div>

        <div className="hero-features">
          <div className="hero-feature">
            <ScanBarcode size={20} />
            <span>RFID Tracking</span>
          </div>
          <div className="hero-feature is-highlight">
            <Layers size={20} />
            <span>Inventory Control</span>
          </div>
          <div className="hero-feature">
            <BarChart2 size={20} />
            <span>AI Exceptions</span>
          </div>
          <div className="hero-feature">
            <Monitor size={20} />
            <span>Reports</span>
          </div>
          <div className="hero-feature">
            <Mic size={20} />
            <span>Voice Control</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
