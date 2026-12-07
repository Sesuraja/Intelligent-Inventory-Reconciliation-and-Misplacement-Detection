import { Radio } from 'lucide-react';

function WarehouseCrate({ variant = 'std' }: { variant?: 'std' | 'misplaced' | 'missing' }) {
  if (variant === 'missing') {
    return (
      <div className="crate3d crate-missing">
        <span className="face face-top" />
        <span className="face face-front" />
        <span className="face face-right" />
        <span className="crate-badge badge-missing">Missing</span>
      </div>
    );
  }
  return (
    <div className={`crate3d crate-${variant}`}>
      <span className="face face-top" />
      <span className="face face-front" />
      <span className="face face-right" />
      {variant === 'misplaced' && <span className="crate-badge badge-misplaced">Misplaced</span>}
    </div>
  );
}

export function ShelfScanPreview() {
  return (
    <aside className="orange-showcase" aria-label="3D misplacement and missing tag detection preview">
      <div className="showcase-glow showcase-glow-top" aria-hidden="true" />
      <div className="showcase-glow showcase-glow-bottom" aria-hidden="true" />

      <div className="showcase-top">
        <span className="showcase-pill">
          <span className="showcase-dot" />
          RFID Misplacement & Missing Detection
        </span>
        <span className="showcase-icon-badge" aria-hidden="true">
          <Radio size={18} />
        </span>
      </div>

      <div className="warehouse3d-viewport" aria-hidden="true">
        <div className="warehouse3d-scene">
          {/* 3D Floor & Aisle Tracks */}
          <div className="floor3d">
            <div className="aisle-track aisle-track-1" />
            <div className="aisle-track aisle-track-2" />
          </div>

          {/* Rack A: Expected vs Missing Package Slot */}
          <div className="rack3d rack-pos-a">
            <div className="rack-level rack-level-1">
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
            </div>
            <div className="rack-level rack-level-2">
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="missing" />
              <WarehouseCrate variant="std" />
            </div>
          </div>

          {/* Rack B: Misplaced Package Detected */}
          <div className="rack3d rack-pos-b">
            <div className="rack-level rack-level-1">
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="misplaced" />
              <WarehouseCrate variant="std" />
            </div>
            <div className="rack-level rack-level-2">
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
            </div>
          </div>

          {/* Rack C: Normal Verified Stock */}
          <div className="rack3d rack-pos-c">
            <div className="rack-level rack-level-1">
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
            </div>
            <div className="rack-level rack-level-2">
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
              <WarehouseCrate variant="std" />
            </div>
          </div>

          {/* Moving 3D RFID AGV Scanner Bot */}
          <div className="agv3d">
            <span className="agv-pulse" />
            <span className="agv-beam" />
            <div className="agv-body">
              <span className="face face-top" />
              <span className="face face-front" />
              <span className="face face-right" />
            </div>
            <div className="agv-beacon" />
          </div>
        </div>
      </div>

      <div className="showcase-footer">
        <div className="showcase-legend" aria-hidden="true">
          <span><i className="legend-dot legend-ok" />Verified</span>
          <span><i className="legend-dot legend-misplaced" />Misplaced</span>
          <span><i className="legend-dot legend-missing" />Missing</span>
        </div>
        <h2>Misplacement &amp; Missing Tag Detection</h2>
        <p>Spot misplaced packages on wrong shelves and missing RFID tags automatically.</p>
      </div>
    </aside>
  );
}
