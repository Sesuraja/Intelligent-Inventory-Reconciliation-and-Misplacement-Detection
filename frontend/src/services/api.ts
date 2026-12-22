import {
  DashboardSummary,
  InventoryItem,
  ProductItem,
  RFIDTagItem,
  ShelfItem,
  ReaderItem,
  AntennaItem,
  RFIDEvent,
  DiscrepancyItem,
  AIModelItem,
  DemandForecastItem,
  CycleCountingItem
} from '../types';

function normalizeHostToApiBase(rawHost: string): string {
  let clean = rawHost.trim().replace(/\/+$/, '');
  if (!clean) return '/api/v1';
  if (clean.startsWith('/')) {
    return clean.endsWith('/api/v1') ? clean : `${clean}/api/v1`;
  }
  if (!/^https?:\/\//i.test(clean)) {
    const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'https://' : 'http://';
    clean = `${proto}${clean}`;
  }
  clean = clean.replace(/\/api\/v1$/i, '');
  return `${clean}/api/v1`;
}

function getBaseUrl(): string {
  try {
    const customHost = localStorage.getItem('app_api_host');
    if (customHost && customHost.trim()) {
      return normalizeHostToApiBase(customHost);
    }
  } catch {}
  return '/api/v1';
}

interface CacheEntry {
  timestamp: number;
  data: any;
}

const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<any>>();
const syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('wms_realtime_sync') : null;

function clearLocalCache(pattern?: string) {
  if (!pattern) {
    memoryCache.clear();
  } else {
    for (const key of memoryCache.keys()) {
      if (key.includes(pattern)) {
        memoryCache.delete(key);
      }
    }
  }
}

export function invalidateApiCache(pattern?: string) {
  clearLocalCache(pattern);
  try {
    syncChannel?.postMessage({ type: 'INVALIDATE', pattern, ts: Date.now() });
    if (typeof window !== 'undefined') {
      localStorage.setItem('wms_last_sync', String(Date.now()));
      window.dispatchEvent(new CustomEvent('app:realtime-sync', { detail: { pattern } }));
    }
  } catch {}
}

export function subscribeRealtimeSync(onSync: () => void): () => void {
  const handleMessage = (ev: MessageEvent) => {
    if (ev.data?.type === 'INVALIDATE') {
      clearLocalCache(ev.data.pattern);
      onSync();
    }
  };
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === 'wms_last_sync') {
      clearLocalCache();
      onSync();
    }
  };
  const handleSameWindow = () => {
    clearLocalCache();
    onSync();
  };
  syncChannel?.addEventListener('message', handleMessage);
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    window.addEventListener('app:realtime-sync', handleSameWindow);
  }
  return () => {
    syncChannel?.removeEventListener('message', handleMessage);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('app:realtime-sync', handleSameWindow);
    }
  };
}

async function fetchCachedJSON<T>(endpoint: string, ttlMs: number = 10000): Promise<T> {
  const cached = memoryCache.get(endpoint);
  if (cached && (Date.now() - cached.timestamp) < ttlMs) {
    return cached.data as T;
  }
  
  if (inFlightRequests.has(endpoint)) {
    return inFlightRequests.get(endpoint)! as Promise<T>;
  }

  const p = fetchJSON<T>(endpoint).then((data) => {
    memoryCache.set(endpoint, { timestamp: Date.now(), data });
    inFlightRequests.delete(endpoint);
    return data;
  }).catch((err) => {
    inFlightRequests.delete(endpoint);
    throw err;
  });

  inFlightRequests.set(endpoint, p);
  return p;
}

async function fetchJSON<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('app_auth_token') : null;
  const baseUrl = getBaseUrl();
  const { headers: optHeaders, ...restOptions } = options || {};
  const res = await fetch(`${baseUrl}${endpoint}`, {
    ...restOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(optHeaders || {})
    }
  });
  if (!res.ok) {
    if (res.status === 401 && !endpoint.startsWith('/auth/login') && typeof window !== 'undefined') {
      try {
        localStorage.removeItem('app_auth_token');
      } catch {}
      window.dispatchEvent(new Event('app:unauthorized'));
    }
    const errorText = await res.text();
    throw new Error(errorText || `API error ${res.status}`);
  }
  return res.json();
}

export const api = {
  // Dashboard
  getDashboardSummary: () => fetchCachedJSON<DashboardSummary>('/dashboard/summary', 3000),

  // Inventory
  getInventory: (status?: string, shelf?: string, search?: string) => {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (shelf) params.append('shelf', shelf);
    if (search) params.append('search', search);
    return fetchJSON<InventoryItem[]>(`/inventory?${params.toString()}`);
  },
  getInventoryItem: (id: number) => fetchJSON<InventoryItem>(`/inventory/${id}`),

  // Products
  getProducts: () => fetchCachedJSON<ProductItem[]>('/products', 15000),
  createProduct: (data: Partial<ProductItem>) => {
    invalidateApiCache('/products');
    return fetchJSON<ProductItem>('/products', { method: 'POST', body: JSON.stringify(data) });
  },

  // Tags
  getRFIDTags: () => fetchJSON<RFIDTagItem[]>('/rfid-tags'),
  registerRFIDTag: (data: { epc: string; product_id: number; packaging_class: string }) => {
    invalidateApiCache();
    return fetchJSON<RFIDTagItem>('/rfid-tags', { method: 'POST', body: JSON.stringify(data) });
  },
  assignTagToProduct: (data: {
    epc: string;
    product_id: number;
    expected_shelf_id: number;
    packaging_class: string;
    tag_type?: string;
    carton_id?: string;
    pallet_id?: string;
    assigned_by?: string;
    reason?: string;
  }) => {
    invalidateApiCache();
    return fetchJSON<any>('/inventory/assign-tag', { method: 'POST', body: JSON.stringify(data) });
  },
  deleteRFIDTag: (epc: string) => {
    invalidateApiCache();
    return fetchJSON<any>(`/rfid-tags/${encodeURIComponent(epc)}`, { method: 'DELETE' });
  },

  // Movements
  getMovements: () => fetchJSON<any[]>('/movements'),
  recordMovement: (data: { epc: string; to_shelf_id: number; movement_type: string; authorized_by: string; notes?: string }) => {
    invalidateApiCache();
    return fetchJSON<any>('/movements', { method: 'POST', body: JSON.stringify(data) });
  },

  // Locations
  getShelves: () => fetchCachedJSON<ShelfItem[]>('/locations/shelves', 15000),
  createShelf: (data: { shelf_code: string; name?: string; zone_id?: number; capacity?: number; category_restriction?: string }) => {
    invalidateApiCache('/locations');
    return fetchJSON<ShelfItem>('/locations/shelves', { method: 'POST', body: JSON.stringify(data) });
  },
  getLocations: () => fetchCachedJSON<any[]>('/locations', 15000),

  // Readers & Antennas
  getReaders: () => fetchCachedJSON<ReaderItem[]>('/readers', 15000),
  createReader: (data: { reader_code: string; name?: string; ip_address?: string; port?: number; protocol?: string; status?: string; location_desc?: string }) => {
    invalidateApiCache('/readers');
    invalidateApiCache('/dashboard');
    return fetchJSON<ReaderItem>('/readers', { method: 'POST', body: JSON.stringify(data) });
  },
  updateReaderStatus: (id: number, status: 'ONLINE' | 'OFFLINE') => {
    invalidateApiCache('/readers');
    invalidateApiCache('/dashboard');
    return fetchJSON<{ success: boolean; id: number; reader_code: string; status: string }>(`/readers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  getAntennas: () => fetchCachedJSON<AntennaItem[]>('/antennas', 15000),
  assignAntenna: (data: { reader_id: number; port_number: number; shelf_id: number; antenna_code?: string; tx_power_dbm?: number; gain_dbi?: number; purpose?: string }) => {
    invalidateApiCache('/antennas');
    invalidateApiCache('/readers');
    return fetchJSON<AntennaItem>('/readers/antennas/assign', { method: 'POST', body: JSON.stringify(data) });
  },
  deleteAntenna: (id: number) => {
    invalidateApiCache('/antennas');
    invalidateApiCache('/readers');
    return fetchJSON<any>(`/readers/antennas/${id}`, { method: 'DELETE' });
  },

  // Events
  getRFIDEvents: (limit: number = 50) => fetchJSON<RFIDEvent[]>(`/rfid-events?limit=${limit}`),

  // Exceptions & Discrepancies
  getExceptions: (status?: string, shelf?: string, type?: string) => {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (shelf) params.append('shelf', shelf);
    if (type) params.append('type', type);
    return fetchJSON<DiscrepancyItem[]>(`/exceptions?${params.toString()}`);
  },
  getExceptionDetails: (id: number) => fetchJSON<DiscrepancyItem>(`/exceptions/${id}`),
  verifyException: (id: number, data: { verification_result: string; actual_location_id?: number | null; notes?: string; verified_by_name?: string }) => {
    invalidateApiCache();
    return fetchJSON<any>(`/exceptions/${id}/verify`, { method: 'POST', body: JSON.stringify(data) });
  },
  resolveException: (id: number, data: { resolution_action: string; notes?: string }) => {
    invalidateApiCache();
    return fetchJSON<any>(`/exceptions/${id}/resolve`, { method: 'POST', body: JSON.stringify(data) });
  },

  // AI & Models
  getAIModels: () => fetchCachedJSON<AIModelItem[]>('/ai/models', 20000),
  getAIEvaluation: () => fetchCachedJSON<any>('/ai/evaluation', 20000),
  getAIBaselineComparison: () => fetchJSON<any>('/ai/baseline-comparison'),
  configureBaselineThresholds: (zoneKey: string, timeoutSec: number, minSweeps: number, minRssi: number) =>
    fetchJSON<any>(`/ai/baseline-thresholds?zone_key=${encodeURIComponent(zoneKey)}&timeout_seconds=${timeoutSec}&min_sweeps=${minSweeps}&min_rssi=${minRssi}`, { method: 'POST' }),
  retrainModel: (id: number) => fetchJSON<any>(`/ai/models/${id}/retrain`, { method: 'POST' }),
  getDemandForecast: () => fetchJSON<DemandForecastItem[]>('/ai/demand-forecast'),
  getCycleCountingPriorities: () => fetchJSON<CycleCountingItem[]>('/ai/cycle-counting'),
  getMisplacementDestination: (epc: string) => fetchJSON<any>(`/ai/destination/${encodeURIComponent(epc)}`),
  getScoredEvents: () => fetchCachedJSON<any[]>('/ai/scored-events', 10000),
  getDiscrepancyPrediction: () => fetchCachedJSON<any[]>('/ai/discrepancy-prediction', 10000),
  getDuplicateDetection: () => fetchCachedJSON<any>('/ai/duplicate-detection', 10000),
  getMovementPatterns: () => fetchCachedJSON<any>('/ai/movement-patterns', 10000),
  getAuditSchedule: () => fetchCachedJSON<any[]>('/ai/audit-schedule', 10000),
  getSearchIntelligence: (query: string, limit: number = 10) =>
    fetchJSON<any>(`/ai/search-intelligence?q=${encodeURIComponent(query)}&limit=${limit}`),
  queryAIAssistant: (question: string) =>
    fetchJSON<any>('/ai/assistant', { method: 'POST', body: JSON.stringify({ question }) }),
  getAIAssistantSuggestions: () =>
    fetchJSON<{ suggestions: string[] }>('/ai/assistant/suggestions'),
  inferReadReliability: (payload: any) =>
    fetchJSON<any>('/ai/infer/read-reliability', { method: 'POST', body: JSON.stringify(payload) }),
  inferRootCause: (payload: any) =>
    fetchJSON<any>('/ai/infer/root-cause', { method: 'POST', body: JSON.stringify(payload) }),

  // Calibration
  runCalibrationExperiment: (data: any) =>
    fetchJSON<any>('/antennas/calibrate', { method: 'POST', body: JSON.stringify(data) }),

  // Reports
  getReconciliationReport: (params?: {
    mode?: 'live' | 'history';
    days?: number;
    start_date?: string;
    end_date?: string;
    shelf?: string;
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.mode) qs.set('mode', params.mode);
    if (params?.days) qs.set('days', String(params.days));
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.shelf && params.shelf !== 'ALL') qs.set('shelf', params.shelf);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString();
    return fetchJSON<any>(`/reports/reconciliation${query ? `?${query}` : ''}`);
  },
  getAccuracyReport: () => fetchJSON<any>('/reports/accuracy'),
  getReaderPerformanceReport: () => fetchJSON<any>('/reports/readers'),
  getUnifiedHistory: (params?: {
    category?: string;
    days?: number;
    start_date?: string;
    end_date?: string;
    search?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.days) qs.set('days', String(params.days));
    if (params?.start_date) qs.set('start_date', params.start_date);
    if (params?.end_date) qs.set('end_date', params.end_date);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return fetchJSON<any>(`/reports/history${query ? `?${query}` : ''}`);
  },

  // Audit Sessions
  getSessions: () => fetchJSON<any[]>('/sessions'),
  createSession: (data: { name: string; description?: string; created_by?: string }) =>
    fetchJSON<any>('/sessions', { method: 'POST', body: JSON.stringify(data) }),

  // System Mode & Hardware Verification
  getOperatingMode: () =>
    fetchJSON<{ mode: string; is_simulation: boolean; is_physical: boolean; is_offline: boolean; description: string }>('/system/mode'),
  setOperatingMode: (mode: string) =>
    fetchJSON<any>('/system/mode', { method: 'POST', body: JSON.stringify({ mode }) }),
  testReaderPhysicalConnection: (readerId: number = 1) =>
    fetchJSON<any>(`/readers/${readerId}/test-connection`, { method: 'POST' }),

  // Handheld RFID & Ground Truth Verification
  getHandheldReaders: () => fetchJSON<any[]>('/handheld/readers'),
  getHandheldSessions: () => fetchJSON<any[]>('/handheld/sessions'),
  registerHandheldReader: (data: any) =>
    fetchJSON<any>('/handheld/readers/register', { method: 'POST', body: JSON.stringify(data) }),
  createHandheldSession: (data: any) =>
    fetchJSON<any>('/handheld/sessions', { method: 'POST', body: JSON.stringify(data) }),
  recordHandheldEvents: (sessionId: number, data: any) =>
    fetchJSON<any>(`/handheld/sessions/${sessionId}/events`, { method: 'POST', body: JSON.stringify(data) }),
  completeHandheldSession: (sessionId: number) =>
    fetchJSON<any>(`/handheld/sessions/${sessionId}/complete`, { method: 'POST' }),
  submitGroundTruthVerification: (data: {
    discrepancy_id?: number;
    epc: string;
    actual_shelf_code: string;
    verification_status: string;
    verified_by?: string;
    device_code?: string;
    barcode_scanned?: string;
    notes?: string;
    auto_reconcile?: boolean;
  }) => fetchJSON<any>('/handheld/verification', { method: 'POST', body: JSON.stringify(data) }),
  getHandheldScans: (limit: number = 50) => fetchJSON<any[]>(`/handheld/scans?limit=${limit}`),
  getHandheldVerificationHistory: () => fetchJSON<any[]>('/handheld/verification/history'),
  syncHandheldBatch: (data: any) =>
    fetchJSON<any>('/handheld/sync', { method: 'POST', body: JSON.stringify(data) }),

  // WMS Sandbox & Inventory State Engine
  getWMSInventory: (status?: string, shelf?: string) => {
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (shelf) params.append('shelf', shelf);
    return fetchJSON<any[]>(`/wms/inventory?${params.toString()}`);
  },
  wmsReceive: (data: { sku: string; quantity: number; target_shelf_code: string; lot_number?: string; epc_prefix?: string }) =>
    fetchJSON<any>('/wms/receive', { method: 'POST', body: JSON.stringify(data) }),
  wmsPutaway: (data: { epc: string; to_shelf_code: string; user_name?: string }) =>
    fetchJSON<any>('/wms/putaway', { method: 'POST', body: JSON.stringify(data) }),
  wmsMove: (data: { epc: string; to_shelf_code: string; user_name?: string; reason?: string }) =>
    fetchJSON<any>('/wms/move', { method: 'POST', body: JSON.stringify(data) }),
  wmsPick: (data: { epc?: string; sku?: string; order_number?: string }) =>
    fetchJSON<any>('/wms/pick', { method: 'POST', body: JSON.stringify(data) }),
  wmsShip: (data: { epc?: string; order_number?: string }) =>
    fetchJSON<any>('/wms/ship', { method: 'POST', body: JSON.stringify(data) }),
  wmsAdjust: (data: { epc: string; new_shelf_code?: string; quantity?: number; reason: string }) =>
    fetchJSON<any>('/wms/adjust', { method: 'POST', body: JSON.stringify(data) }),
  wmsSync: () => fetchJSON<any>('/wms/sync', { method: 'POST' }),
  wmsInjectError: (data: { error_type: string; epc?: string; target_shelf_code?: string; notes?: string }) =>
    fetchJSON<any>('/wms/inject-error', { method: 'POST', body: JSON.stringify(data) }),
  getWMSTransactions: (limit: number = 50) => fetchJSON<any[]>(`/wms/transactions?limit=${limit}`),

  // Reconciliation Engine
  triggerReconciliation: () => {
    invalidateApiCache();
    return fetchJSON<any>('/reconciliation/run', { method: 'POST' });
  },
  getReconciliationStatus: () => fetchJSON<any>('/reconciliation/status'),

  // Auth & System Administration
  getUsers: () => fetchJSON<any[]>('/auth/users'),
  createUser: (data: { name: string; email: string; role: string; password?: string }) => {
    invalidateApiCache();
    return fetchJSON<any>('/auth/users', { method: 'POST', body: JSON.stringify(data) });
  },
  updateUser: (id: number, updates: { name?: string; email?: string; role?: string; password?: string; current_password?: string; avatar_url?: string | null }) => {
    invalidateApiCache();
    return fetchJSON<any>(`/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  deleteUser: (id: number) => {
    invalidateApiCache();
    return fetchJSON<any>(`/auth/users/${id}`, { method: 'DELETE' });
  },
  getRoles: () => fetchJSON<any[]>('/auth/roles'),
  createRole: (data: { role_name: string; description?: string }) => {
    invalidateApiCache();
    return fetchJSON<any>('/auth/roles', { method: 'POST', body: JSON.stringify(data) });
  },
  getPermissions: () => fetchJSON<any>('/auth/permissions'),
  updatePermission: (data: { role_name: string; module_key: string; allowed: boolean }) => {
    invalidateApiCache();
    return fetchJSON<any>('/auth/permissions', { method: 'PUT', body: JSON.stringify(data) });
  },
  getMe: () => fetchJSON<any>('/auth/me'),
  login: async (email: string, pass: string, companyCode?: string) => {
    const formData = new URLSearchParams();
    formData.append('username', email);
    formData.append('password', pass);
    if (companyCode && companyCode.trim()) {
      formData.append('company_code', companyCode.trim().toUpperCase());
    }
    const baseUrl = getBaseUrl();
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString()
    });
    if (!res.ok) throw new Error('Authentication failed');
    const data = await res.json();
    if (data?.access_token && typeof window !== 'undefined') {
      try {
        localStorage.setItem('app_auth_token', data.access_token);
      } catch {}
    }
    return data;
  },
  registerCompany: async (payload: {
    company_code: string;
    company_name: string;
    store_code: string;
    admin_name: string;
    admin_email: string;
    admin_password: string;
  }) => {
    const data = await fetchJSON<any>('/auth/register-company', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (data?.access_token && typeof window !== 'undefined') {
      try {
        localStorage.setItem('app_auth_token', data.access_token);
      } catch {}
    }
    return data;
  },
  updateProduct: (id: number, updates: Partial<ProductItem>) => {
    invalidateApiCache('/products');
    return fetchJSON<ProductItem>(`/products/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  deleteProduct: (id: number) => {
    invalidateApiCache('/products');
    return fetchJSON<any>(`/products/${id}`, { method: 'DELETE' });
  },
  updateShelf: (id: number, updates: Partial<ShelfItem>) => {
    invalidateApiCache('/locations/shelves');
    invalidateApiCache('/shelves');
    invalidateApiCache('/locations');
    return fetchJSON<ShelfItem>(`/locations/shelves/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  deleteShelf: (id: number) => {
    invalidateApiCache('/locations/shelves');
    invalidateApiCache('/shelves');
    invalidateApiCache('/locations');
    return fetchJSON<any>(`/locations/shelves/${id}`, { method: 'DELETE' });
  },
  updateWarehouse: (id: number, updates: { name?: string; code?: string; description?: string }) => {
    invalidateApiCache('/locations');
    return fetchJSON<any>(`/warehouses/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  getZones: () => fetchJSON<any[]>('/zones'),
  createZone: (data: { name: string; code: string; warehouse_id?: number }) => {
    invalidateApiCache('/locations');
    return fetchJSON<any>(`/zones?name=${encodeURIComponent(data.name)}&code=${encodeURIComponent(data.code)}&warehouse_id=${data.warehouse_id || 1}`, { method: 'POST' });
  },
  updateZone: (id: number, updates: { name?: string; code?: string }) => {
    invalidateApiCache('/locations');
    return fetchJSON<any>(`/zones/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  deleteZone: (id: number) => {
    invalidateApiCache('/locations');
    return fetchJSON<any>(`/zones/${id}`, { method: 'DELETE' });
  },
  updateReader: (id: number, updates: Partial<ReaderItem>) => {
    invalidateApiCache('/readers');
    return fetchJSON<ReaderItem>(`/readers/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  updateAntenna: (id: number, updates: Partial<AntennaItem>) => {
    invalidateApiCache('/antennas');
    return fetchJSON<AntennaItem>(`/antennas/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
  },
  getSystemSettings: () => fetchJSON<any>('/system/settings'),
  getHealthDiagnostic: () => fetchJSON<any>('/system/health-diagnostic'),
  updateSystemSettings: (data: any) =>
    fetchJSON<any>('/system/settings', { method: 'POST', body: JSON.stringify(data) }),
  testConnection: async (host?: string) => {
    const base = host && host.trim() ? normalizeHostToApiBase(host) : getBaseUrl();
    const targetUrl = `${base}/system/health`;
    const t0 = performance.now();
    const res = await fetch(targetUrl);
    const dt = Math.round(performance.now() - t0);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { status: data.status, latencyMs: dt };
  },

  // System Lifecycle
  reseedSystem: () => fetchJSON<any>('/system/reseed', { method: 'POST' }),
  syncGateway: () => fetchJSON<any>('/system/sync-gateway', { method: 'POST' }),
  getSystemHealth: () => fetchJSON<any>('/system/health'),

  // Alerts Management Module
  getAlerts: (status?: string) =>
    fetchJSON<any[]>(`/alerts${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  acknowledgeAlert: (id: string, user: string = 'operator') => {
    invalidateApiCache();
    return fetchJSON<any>(`/alerts/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ actor: user })
    });
  },
  snoozeAlert: (id: string, minutes: number = 30) => {
    invalidateApiCache();
    return fetchJSON<any>(`/alerts/${id}/snooze`, {
      method: 'POST',
      body: JSON.stringify({ snooze_minutes: minutes })
    });
  },
  resolveAlert: (id: string, user: string = 'operator') => {
    invalidateApiCache();
    return fetchJSON<any>(`/alerts/${id}/resolve?actor=${encodeURIComponent(user)}`, { method: 'POST' });
  },

  // Prioritized Cycle Counting Workflow
  generateCycleCount: (payload: { time_budget_minutes: number; created_by: string; min_risk_threshold?: number }) =>
    fetchJSON<any>('/cycle-counts/generate', { method: 'POST', body: JSON.stringify(payload) }),
  getCycleCounts: () => fetchJSON<any[]>('/cycle-counts'),
  getCycleCount: (id: string) => fetchJSON<any>(`/cycle-counts/${id}`),
  assignCycleCount: (id: string, assignedTo: string) =>
    fetchJSON<any>(`/cycle-counts/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ assigned_to: assignedTo })
    }),
  scanCycleCountTask: (taskId: string, scannedEpcs: string[], operator: string) =>
    fetchJSON<any>(`/cycle-counts/tasks/${taskId}/scan`, {
      method: 'POST',
      body: JSON.stringify({ scanned_epcs: scannedEpcs, operator })
    }),
  closeCycleCount: (id: string, operator: string) =>
    fetchJSON<any>(`/cycle-counts/${id}/close?operator=${encodeURIComponent(operator)}`, { method: 'POST' }),

  // System Settings & Thresholds
  getSettingsCategories: () => fetchJSON<any>('/settings'),
  updateSettingsCategory: (category: string, payload: { category: string; value: any; admin_user?: string }) =>
    fetchJSON<any>(`/settings/${category}`, { method: 'PUT', body: JSON.stringify(payload) }),
  purgeDatabase: async (days: number, adminUser?: string) => {
    const res = await fetchJSON<any>('/settings/purge-database', {
      method: 'POST',
      body: JSON.stringify({ days, admin_user: adminUser || 'admin' })
    });
    invalidateApiCache();
    return res;
  },

  // Safe Manual Override with Audit Log
  overrideException: (
    id: number,
    payload: { override_state: string; confirmation: boolean; reason: string; supervisor_name: string }
  ) => fetchJSON<any>(`/exceptions/${id}/override`, { method: 'POST', body: JSON.stringify(payload) }),

  // Dated Test Report
  getDatedTestReport: (format: 'json' | 'markdown' = 'json') => {
    const baseUrl = getBaseUrl();
    return fetch(`${baseUrl}/reports/dated-test-report?format=${format}`).then((r) =>
      format === 'markdown' ? r.text() : r.json()
    );
  },

  // AI Warehouse Assistant
  getAssistantStatus: () => fetchJSON<any>('/ai/assistant/status'),
  listAssistantConversations: () => fetchJSON<{ conversations: any[] }>('/ai/assistant/conversations'),
  createAssistantConversation: (title?: string) =>
    fetchJSON<any>('/ai/assistant/conversations', {
      method: 'POST',
      body: JSON.stringify({ title: title || 'New Warehouse Conversation' })
    }),
  getAssistantConversation: (id: string) => fetchJSON<any>(`/ai/assistant/conversations/${encodeURIComponent(id)}`),
  deleteAssistantConversation: (id: string) =>
    fetchJSON<any>(`/ai/assistant/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteAllAssistantConversations: () =>
    fetchJSON<any>('/ai/assistant/conversations', { method: 'DELETE' }),
  sendAssistantMessage: (conversationId: string, message: string) =>
    fetchJSON<any>(`/ai/assistant/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message })
    }),
  streamAssistantMessage: async (
    conversationId: string,
    message: string,
    onEvent: (ev: any) => void,
    signal?: AbortSignal
  ): Promise<void> => {
    const baseUrl = getBaseUrl();
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('app_auth_token') : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${baseUrl}/ai/assistant/conversations/${encodeURIComponent(conversationId)}/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ message }),
      signal
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = await res.json();
        if (err?.detail) detail = String(err.detail);
      } catch {}
      throw new Error(detail);
    }
    if (!res.body) throw new Error('Streaming response body unavailable');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';
      for (const part of parts) {
        for (const line of part.split('\n')) {
          if (line.startsWith('data: ')) {
            try {
              onEvent(JSON.parse(line.slice(6)));
            } catch {}
          }
        }
      }
    }
  },
  approveAssistantAction: (proposalId: string) =>
    fetchJSON<any>(`/ai/assistant/actions/${encodeURIComponent(proposalId)}/approve`, { method: 'POST' }),
  rejectAssistantAction: (proposalId: string) =>
    fetchJSON<any>(`/ai/assistant/actions/${encodeURIComponent(proposalId)}/reject`, { method: 'POST' }),
  listAssistantDocs: () => fetchJSON<{ documents: any[] }>('/ai/assistant/docs'),
  indexWorkspaceDocs: () => fetchJSON<any>('/ai/assistant/docs/index-workspace', { method: 'POST' }),
  uploadAssistantDoc: async (file: File, title?: string) => {
    const baseUrl = getBaseUrl();
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('app_auth_token') : null;
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}/ai/assistant/docs/upload`, {
      method: 'POST',
      headers,
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.detail || `Upload failed (${res.status})`);
    }
    return res.json();
  },
  deleteAssistantDoc: (docId: string) =>
    fetchJSON<any>(`/ai/assistant/docs/${encodeURIComponent(docId)}`, { method: 'DELETE' })
};

