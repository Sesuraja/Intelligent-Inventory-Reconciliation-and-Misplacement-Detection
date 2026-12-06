# RFID Hardware & Gateway Integration

## 1. Live Aperture UHF RFID Gateway
The system connects directly to the live Aperture UHF RFID Gateway (`backend/app/rfid/gateway_adapter.py`):
- **Reader ID**: `100EHH5323020053`
- **Latest Telemetry Endpoint**: `https://gateway.apertureventurestudio.com/api/v1/gateway/uhfrfid/telemetry/latest`
- **History Telemetry Endpoint**: `https://gateway.apertureventurestudio.com/api/v1/gateway/uhfrfid/telemetry/history`
- **Default Port-to-Shelf Mapping**:
  - `ANT-01` (Port 1) → `SHELF_A`
  - `ANT-02` (Port 2) → `SHELF_B`

## 2. Telemetry Normalization
Each gateway JSON item `{epc, ant, rssi, count, serialno, timestamp}` is normalized:
- `epc`: Uppercase trimmed EPC string.
- `antenna_port`: `int(ant)`.
- `rssi_dbm`: `-abs(float(rssi))` (e.g., `75` → `-75.0 dBm`).
- `count`: Summed per port in `ReconciliationService.reconcile_all()` so weighted read counts (`C`) and read shares (`S`) reflect true gateway batch counts.

## 3. Event Collector Loop (`backend/app/rfid/event_collector.py`)
1. Polls `GatewayReaderAdapter.poll_observations()` every `2.0s`.
2. Validates and normalizes events via `EventValidator` and `EventNormalizer`.
3. Persists `RFIDEvent` rows and updates `Inventory.last_observed_at` (without overwriting `observed_location_id` from raw un-scored reads).
4. Maintains a 30-second sliding `recent_events_buffer` and broadcasts `RFID_OBSERVATIONS` over WebSocket (`/ws/rfid-events`).
5. Triggers `ReconciliationService.reconcile_all()` every `6.0s` to compute Weighted Antenna Scores, `ConfidenceGap`, staleness checks, and discrepancies.
