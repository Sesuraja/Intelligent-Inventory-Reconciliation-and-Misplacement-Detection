# Antenna Calibration & Threshold Guide

## 1. Antenna Calibration Parameters (`antenna_calibrations`)
Each antenna port supports per-port calibration baselines:
- **`median_rssi_baseline`** (default `-45.0 dBm`): Expected RSSI for a tag placed directly on the target shelf.
- **`noise_floor_dbm`** (capped at `<= -98.0 dBm` in `LocationInferenceEngine`): Minimum floor below which reads are ignored.
- **`cross_read_leakage_dbm`** (default `-68.0 dBm`): Reads weaker than this threshold with `count_factor < 0.35` are damped by `0.65` to suppress side-lobe leakage.

## 2. Weighted Scoring & Confidence Gap Tuning
- **Formula**: $\text{Score} = 0.50 R + 0.30 C + 0.20 S$
- **`ConfidenceGap`**: $\text{Score}_1 - \text{Score}_2$
- **Ambiguity Thresholds**:
  - `confidence_gap < 0.18` with $\ge 2$ reads on both shelves → `AMBIGUOUS` (violet in 3D Warehouse & Dashboard).
  - `|RSSI_1 - RSSI_2| < 6.0 dB` with $\ge 5$ reads on both shelves and `prob_gap < 0.28` or `top_prob < 0.65` → `AMBIGUOUS`.
- **Misplacement Thresholds (`PHYSICAL` mode)**:
  - Requires `cross_reading_detected == False`, `confidence_gap >= 0.20`, `probability >= 0.72`, `read_count >= 3`, and `median_rssi >= -78.0 dBm`.
- **Missing / Unread Staleness**:
  - Unseen `<= 120s` (with reader & expected antenna online) retains recent state; unseen `> 120s` triggers `ReadReliabilityModel` (`POSSIBLE_UNREAD` vs `LIKELY_MISSING`).
