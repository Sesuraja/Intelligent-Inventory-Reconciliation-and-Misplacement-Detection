# AI Intelligence Models, Formulas & Evaluation Documentation

## 1. Intelligence Architecture

The AI Intelligence Engine is a modular, explainable decision-support suite operating under human-in-the-loop governance: AI models infer shelf locations, read reliability, and root causes; official WMS inventory records are only modified through authorized transactions or verified ground-truth audits.

```
                     RAW RFID OBSERVATIONS (30s SLIDING WINDOW)
                                         |
                                         v
                      FEATURE ENGINEERING & PORT AGGREGATION
                                         |
         +-------------------------------+-------------------------------+
         |                               |                               |
         v                               v                               v
[LOCATION INFERENCE ENGINE]     [P0 READ-RELIABILITY]           [P0 ROOT-CAUSE]
- Score = 0.50R + 0.30C + 0.20S - Calibrated GradientBoosting   - 5-Class Hypothesis Ranker
- ConfidenceGap = Score1-Score2 - Lazy-Trained on First Call    - Evidence & Next Action
- Softmax (T = 0.32) & Abstain  - Staleness & Outage Guard      - Packaging/Outage Aware
         |                               |                               |
         +-------------------------------+-------------------------------+
                                         |
                                         v
                              [P1 EXTENSION MODELS]
               ├── Demand Forecasting (1d, 3d, 7d Horizon + Stockout Risk)
               └── Risk-Based Cycle Counting (Weighted Shelf Risk 0-100)
```

---

## 2. Location Inference Engine (`backend/app/ai/location_inference.py`)

### 2.1 Weighted Antenna Scoring Formula
For each active antenna port $p$ mapped to a candidate shelf $s$, the engine computes:

$$\text{Score}_s = 0.50\, R_p + 0.30\, C_p + 0.20\, S_p$$

Where:
- **Normalized RSSI ($R_p$)**:
  $$R_p = \text{clamp}\!\left(\frac{\text{median\_rssi}_p - \text{noise\_floor}_p}{\max(15.0,\ \text{baseline\_rssi}_p - \text{noise\_floor}_p)},\ 0,\ 1\right)$$
  with default `noise_floor` $\le -98.0\text{ dBm}$ and `baseline_rssi` $= -45.0\text{ dBm}$.
- **Normalized Read Count ($C_p$)**:
  $$C_p = \frac{\text{read\_count}_p}{\max_k(\text{read\_count}_k)}$$
- **Read Share ($S_p$)**:
  $$S_p = \frac{\text{read\_count}_p}{\sum_k \text{read\_count}_k}$$
- **Side-Lobe Leakage Damping**: If `median_rssi < leakage_threshold` (default $-68.0\text{ dBm}$) **and** $C_p < 0.35$, then $\text{Score}_s \leftarrow 0.65 \times \text{Score}_s$.

### 2.2 Softmax Calibration & Confidence Gap
Candidate shelf scores are converted into calibrated probabilities with temperature scaling ($T = 0.32$):

$$P(s_i) = \frac{\exp(\text{Score}_{s_i} / 0.32)}{\sum_j \exp(\text{Score}_{s_j} / 0.32)}$$

The **Confidence Gap** between the top two shelves is:

$$\text{ConfidenceGap} = \text{Score}_1 - \text{Score}_2$$

### 2.3 State Classification & Abstain Rules
1. **`AMBIGUOUS`** (`predicted_location = None`, `verification_required = True`):
   - When $\ge 2$ shelves detect the EPC and cross-reading is detected:
     - `confidence_gap < 0.18` with $\min(\text{count}_1, \text{count}_2) \ge 2$, **or**
     - $|\text{RSSI}_1 - \text{RSSI}_2| < 6.0\text{ dB}$ with $\min(\text{count}_1, \text{count}_2) \ge 5$ and either `(prob_1 - prob_2) < 0.28` or `prob_1 < 0.65`.
2. **`IN_PLACE`**: Top shelf matches `expected_shelf` and passes coverage checks.
3. **`MISPLACED`** (`verification_required = True`):
   - Top shelf $\ne$ `expected_shelf`, `cross_reading_detected == False`, and in `PHYSICAL` mode:
     - `confidence_gap >= 0.20`
     - `probability >= 0.72`
     - `read_count >= 3`
     - `median_rssi >= -78.0 dBm`
4. **`uncertain_verify`** (Abstain Band $[0.45, 0.75]$ or weak coverage `< 5` reads / `< -72.0 dBm`): Refuses to relocate without stronger evidence.

---

## 3. P0 Model 1: RFID Read-Reliability Prediction (`backend/app/ai/read_reliability.py`)

### 3.1 Purpose & Staleness Guard
When an EPC has **0 detections** in the current 30-second sliding window:
- If `last_observed_at` is within `<= 120s` and both the reader and expected antenna are online, the item retains its recent observed state.
- If unseen for `> 120s` (or never observed, or reader/expected antenna offline), `ReadReliabilityModel.predict_reliability(feat)` evaluates whether the tag is:
  - **`POSSIBLE_UNREAD`** (reader outage, expected antenna offline, or RF shadowing from `METAL_SHIELDED` / `LIQUID_PROXIMITY` packaging), or
  - **`LIKELY_MISSING`** (`pred_shelf_code = None`, physical absence / shrinkage).

### 3.2 Model Architecture & Lazy Initialization
- **Classifier**: `GradientBoostingClassifier(n_estimators=70, learning_rate=0.08, max_depth=4, subsample=0.85)` wrapped in `CalibratedClassifierCV(method='sigmoid', cv=3)`.
- **Startup Optimization**: Trained lazily on first `ensure_trained()` / `predict_reliability()` call so desktop and API startup remain fast.
- **14 Input Features**: `total_reads`, `ant1_reads`..`ant4_reads`, `ant1_rssi`..`ant4_rssi`, `rssi_var`, `last_seen_age`, `reader_health`, `movement_flag`, `packaging_risk`.

---

## 4. P0 Model 2: Root-Cause Explanation Engine (`backend/app/ai/root_cause.py`)

Classifies discrepancies into 5 operational root causes with confidence scores, evidence clues, and recommended actions:
1. `PHYSICAL_RELOCATION`
2. `RF_SHADOWING`
3. `INCORRECT_WMS_TRANSACTION`
4. `DUPLICATE_EPC_MAPPING`
5. `READER_OUTAGE`

---

## 5. P1 Extension Models & Evaluation Statistics

### 5.1 Demand Forecasting (`backend/app/ai/demand_forecasting.py`)
- Multi-horizon (1-day, 3-day, 7-day) demand projection with `stockout_risk` (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) and reorder recommendations.

### 5.2 Risk-Based Cycle Counting (`backend/app/ai/cycle_counting.py`)
- Computes a 0–100 shelf risk score combining open exceptions, misplaced items, total shelf valuation, and item count to prioritize manual cycle counts.

### 5.3 Evaluation & Calibration Metrics (`backend/app/ai/evaluation_engine.py`, `rules_baseline.py`)
- **Wilson Score 95% Confidence Interval**:
  $$\frac{\hat{p} + \frac{z^2}{2n} \pm z\sqrt{\frac{\hat{p}(1-\hat{p})}{n} + \frac{z^2}{4n^2}}}{1 + \frac{z^2}{n}}, \quad z = 1.96$$
- **Expected Calibration Error (ECE)**: Computed dynamically from held-out predictions across confidence bins.
- **Spatial Precision Policy**: All location metrics are reported strictly at **per-shelf / per-bay** granularity (never unvalidated centimeter coordinates).
