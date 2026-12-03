import React, { useState, useEffect, useMemo } from 'react';
import {
  RefreshCw,
  Search,
  ArrowUpRight,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Boxes,
  Layers,
  Package,
  Tag,
  MapPin,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Filter
} from 'lucide-react';
import { api, subscribeRealtimeSync } from '../../services/api';
import { InventoryItem, ProductItem, ShelfItem, RFIDTagItem, AntennaItem } from '../../types';
import { CreateShelfModal } from '../inventory/CreateShelfModal';
import { EditShelfModal } from '../inventory/EditShelfModal';
import { CreateProductModal } from '../inventory/CreateProductModal';
import { EditProductModal } from '../inventory/EditProductModal';
import { StatusBadge } from '../common/StatusBadge';

interface RowDraft {
  carton_id: string;
  product_id: number;
  expected_shelf_id: number;
}

type StatusFilter = 'ALL' | 'IN_PLACE' | 'ATTENTION' | 'UNASSIGNED';

export const BasicWMSPortal: React.FC = () => {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [tags, setTags] = useState<RFIDTagItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [shelves, setShelves] = useState<ShelfItem[]>([]);
  const [antennas, setAntennas] = useState<AntennaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Quick Assign Form
  const [formEpc, setFormEpc] = useState('');
  const [customEpcMode, setCustomEpcMode] = useState(false);
  const [formBoxId, setFormBoxId] = useState('');
  const [formProductId, setFormProductId] = useState<number>(0);
  const [formShelfId, setFormShelfId] = useState<number>(0);
  const [savingForm, setSavingForm] = useState(false);

  // Multi-Tag Bulk Assign
  const [selectedEpcs, setSelectedEpcs] = useState<string[]>([]);
  const [bulkBoxId, setBulkBoxId] = useState('');
  const [bulkProductId, setBulkProductId] = useState<number>(0);
  const [bulkShelfId, setBulkShelfId] = useState<number>(0);
  const [savingBulk, setSavingBulk] = useState(false);

  // Inline Row Drafts
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingRowEpc, setSavingRowEpc] = useState<string | null>(null);

  // Modals & Confirmations
  const [showCreateShelfModal, setShowCreateShelfModal] = useState(false);
  const [editingShelf, setEditingShelf] = useState<ShelfItem | null>(null);
  const [showCreateProductModal, setShowCreateProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'shelf'; item: ShelfItem }
    | { kind: 'product'; item: ProductItem }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  // Filters & Feedback
  const [searchQuery, setSearchQuery] = useState('');
  const [shelfFilter, setShelfFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3200);
  };

  const getSavedRowValues = (
    item: InventoryItem,
    tagByEpc: Map<string, RFIDTagItem>,
    prodList: ProductItem[],
    shelfList: ShelfItem[]
  ): RowDraft => {
    const tag = tagByEpc.get(item.epc);
    const matchedProd = prodList.find((p) => p.sku === item.product_sku) || prodList[0];
    const matchedShelf = shelfList.find((s) => s.shelf_code === item.expected_shelf_code) || shelfList[0];
    return {
      carton_id: tag?.carton_id || '',
      product_id: tag?.product_id || matchedProd?.id || 0,
      expected_shelf_id: matchedShelf?.id || 0
    };
  };

  const loadAll = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [invRes, tagRes, prodRes, shelfRes, antRes] = await Promise.allSettled([
        api.getInventory(),
        api.getRFIDTags(),
        api.getProducts(),
        api.getShelves(),
        api.getAntennas()
      ]);

      const invList = invRes.status === 'fulfilled' ? invRes.value || [] : [];
      const tagList = tagRes.status === 'fulfilled' ? tagRes.value || [] : [];
      const prodList = prodRes.status === 'fulfilled' ? prodRes.value || [] : [];
      const shelfList = shelfRes.status === 'fulfilled' ? shelfRes.value || [] : [];
      const antList = antRes.status === 'fulfilled' ? antRes.value || [] : [];

      setInventory(invList);
      setTags(tagList);
      setProducts(prodList);
      setShelves(shelfList);
      setAntennas(antList);

      if (prodList.length > 0 && (!formProductId || !prodList.some((p) => p.id === formProductId))) {
        setFormProductId(prodList[0].id);
      }
      if (prodList.length > 0 && (!bulkProductId || !prodList.some((p) => p.id === bulkProductId))) {
        setBulkProductId(prodList[0].id);
      }
      if (shelfList.length > 0 && (!formShelfId || !shelfList.some((s) => s.id === formShelfId))) {
        setFormShelfId(shelfList[0].id);
      }
      if (shelfList.length > 0 && (!bulkShelfId || !shelfList.some((s) => s.id === bulkShelfId))) {
        setBulkShelfId(shelfList[0].id);
      }

      const tagByEpc = new Map<string, RFIDTagItem>();
      tagList.forEach((t) => tagByEpc.set(t.epc, t));

      setDrafts((prev) => {
        const nextDrafts: Record<string, RowDraft> = {};
        invList.forEach((item) => {
          const existing = prev[item.epc];
          if (silent && existing && existing.product_id > 0 && existing.expected_shelf_id > 0) {
            nextDrafts[item.epc] = existing;
          } else {
            nextDrafts[item.epc] = getSavedRowValues(item, tagByEpc, prodList, shelfList);
          }
        });
        return nextDrafts;
      });
    } catch (err: any) {
      if (!silent) showToast('error', err.message || 'Failed to load WMS data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    document.title = 'WMS Console — Inventory & Tag Operations';
    loadAll(false);
    const unsubscribeSync = subscribeRealtimeSync(() => {
      loadAll(true);
    });
    return () => unsubscribeSync();
  }, []);

  const tagMap = useMemo(() => {
    const m = new Map<string, RFIDTagItem>();
    tags.forEach((t) => m.set(t.epc, t));
    return m;
  }, [tags]);

  const metrics = useMemo(() => {
    let inPlace = 0;
    let attention = 0;
    let unassigned = 0;
    inventory.forEach((item) => {
      if (item.status === 'IN_PLACE') inPlace += 1;
      else attention += 1;
      if (!item.product_sku || item.product_sku === 'SKU-UNASSIGNED') unassigned += 1;
    });
    return {
      total: inventory.length,
      inPlace,
      attention,
      unassigned
    };
  }, [inventory]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEpc = formEpc.trim().toUpperCase();
    if (!cleanEpc) {
      showToast('error', 'Select or enter a Tag EPC.');
      return;
    }
    if (!formProductId || !formShelfId) {
      showToast('error', 'Select both a Product/Carton and a Shelf.');
      return;
    }

    setSavingForm(true);
    try {
      await api.assignTagToProduct({
        epc: cleanEpc,
        product_id: formProductId,
        expected_shelf_id: formShelfId,
        packaging_class: 'CARDBOARD',
        carton_id: formBoxId.trim() || undefined,
        assigned_by: 'WMS Portal',
        reason: 'WMS Assignment'
      });
      showToast('success', `Assigned ${cleanEpc}`);
      setFormEpc('');
      setFormBoxId('');
      await loadAll(true);
    } catch (err: any) {
      showToast('error', err.message || 'Assignment failed');
    } finally {
      setSavingForm(false);
    }
  };

  const handleSaveRow = async (epc: string) => {
    const draft = drafts[epc];
    if (!draft || !draft.product_id || !draft.expected_shelf_id) {
      showToast('error', 'Select both a Product/Carton and a Shelf.');
      return;
    }

    setSavingRowEpc(epc);
    try {
      await api.assignTagToProduct({
        epc,
        product_id: draft.product_id,
        expected_shelf_id: draft.expected_shelf_id,
        packaging_class: 'CARDBOARD',
        carton_id: draft.carton_id.trim(),
        assigned_by: 'WMS Portal',
        reason: 'WMS Row Update'
      });
      showToast('success', `Saved changes for ${epc}`);
      await loadAll(true);
    } catch (err: any) {
      showToast('error', err.message || 'Update failed');
    } finally {
      setSavingRowEpc(null);
    }
  };

  const handleResetRow = (item: InventoryItem) => {
    const saved = getSavedRowValues(item, tagMap, products, shelves);
    setDrafts((prev) => ({ ...prev, [item.epc]: saved }));
  };

  const handleBulkAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEpcs.length === 0 || !bulkProductId || !bulkShelfId) return;

    setSavingBulk(true);
    try {
      await Promise.all(
        selectedEpcs.map((epc) =>
          api.assignTagToProduct({
            epc,
            product_id: bulkProductId,
            expected_shelf_id: bulkShelfId,
            packaging_class: 'CARDBOARD',
            carton_id: bulkBoxId.trim() || undefined,
            assigned_by: 'WMS Portal',
            reason: 'Bulk WMS Assignment'
          })
        )
      );
      showToast('success', `Updated ${selectedEpcs.length} tag(s)`);
      setSelectedEpcs([]);
      setBulkBoxId('');
      await loadAll(true);
    } catch (err: any) {
      showToast('error', err.message || 'Bulk assignment failed');
    } finally {
      setSavingBulk(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === 'shelf') {
        const s = confirmDelete.item;
        await api.deleteShelf(s.id);
        if (shelfFilter === s.shelf_code) setShelfFilter('ALL');
        showToast('success', `Deleted shelf ${s.shelf_code}`);
      } else {
        const p = confirmDelete.item;
        await api.deleteProduct(p.id);
        if (productFilter === p.sku) setProductFilter('ALL');
        showToast('success', `Deleted ${p.sku}`);
      }
      setConfirmDelete(null);
      await loadAll(true);
    } catch (err: any) {
      showToast('error', err.message || 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventory.filter((item) => {
      const tag = tagMap.get(item.epc);
      const boxId = (drafts[item.epc]?.carton_id ?? tag?.carton_id ?? '').toLowerCase();
      const matchesSearch =
        !q ||
        item.epc.toLowerCase().includes(q) ||
        item.product_name.toLowerCase().includes(q) ||
        item.product_sku.toLowerCase().includes(q) ||
        (item.expected_shelf_code || '').toLowerCase().includes(q) ||
        (item.observed_shelf_code || '').toLowerCase().includes(q) ||
        boxId.includes(q);
      const matchesShelf = shelfFilter === 'ALL' || item.expected_shelf_code === shelfFilter;
      const matchesProduct = productFilter === 'ALL' || item.product_sku === productFilter;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'IN_PLACE' && item.status === 'IN_PLACE') ||
        (statusFilter === 'ATTENTION' && item.status !== 'IN_PLACE') ||
        (statusFilter === 'UNASSIGNED' && (!item.product_sku || item.product_sku === 'SKU-UNASSIGNED'));

      return matchesSearch && matchesShelf && matchesProduct && matchesStatus;
    });
  }, [inventory, tagMap, drafts, searchQuery, shelfFilter, productFilter, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || shelfFilter !== 'ALL' || productFilter !== 'ALL' || statusFilter !== 'ALL';

  const clearAllFilters = () => {
    setSearchQuery('');
    setShelfFilter('ALL');
    setProductFilter('ALL');
    setStatusFilter('ALL');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-blue-600 selection:text-white">
      {/* Top Application Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm shadow-blue-600/20">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-900">
                  WMS Operations Console
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                  REAL-TIME SYNC
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {inventory.length} tags · {products.length} products · {shelves.length} shelves
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2.5 text-xs">
            <button
              onClick={() => loadAll(true)}
              disabled={refreshing || loading}
              className="inline-flex items-center space-x-1.5 px-3 py-2 text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition cursor-pointer disabled:opacity-60 font-medium shadow-2xs"
              title="Refresh WMS Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">Sync Data</span>
            </button>
            <a
              href="/inventory"
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition shadow-xs shadow-blue-600/20"
            >
              <span>Main App</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-in fade-in slide-in-from-bottom-2">
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center space-x-2 shadow-lg ${
              toast.type === 'success'
                ? 'bg-slate-900 border-slate-800 text-white'
                : 'bg-rose-600 border-rose-700 text-white'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-white shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Summary KPI Filter Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-white border-blue-500 ring-2 ring-blue-500/15 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Tracked Tags
              </span>
              <Tag className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{metrics.total}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">All serialized EPCs</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'IN_PLACE' ? 'ALL' : 'IN_PLACE')}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              statusFilter === 'IN_PLACE'
                ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/15 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Present OK
              </span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">{metrics.inPlace}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Verified on expected shelf</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'ATTENTION' ? 'ALL' : 'ATTENTION')}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              statusFilter === 'ATTENTION'
                ? 'bg-white border-amber-500 ring-2 ring-amber-500/15 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Needs Attention
              </span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">{metrics.attention}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Misplaced, unread, or missing</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED')}
            className={`text-left p-4 rounded-xl border transition cursor-pointer ${
              statusFilter === 'UNASSIGNED'
                ? 'bg-white border-indigo-500 ring-2 ring-indigo-500/15 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Unassigned
              </span>
              <HelpCircle className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums">{metrics.unassigned}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Pending SKU mapping</div>
          </button>
        </div>

        {/* Split Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start text-xs">
          {/* Left Directory Rail: Shelves & Products/Cartons */}
          <aside className="lg:col-span-3 space-y-4">
            {/* Shelves Card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center space-x-2">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">Shelves</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateShelfModal(true)}
                  className="inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-[280px] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setShelfFilter('ALL')}
                  className={`w-full px-4 py-2.5 flex items-center justify-between text-left transition cursor-pointer ${
                    shelfFilter === 'ALL'
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>All Shelves</span>
                  <span
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded tabular-nums ${
                      shelfFilter === 'ALL' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {inventory.length}
                  </span>
                </button>
                {shelves.length === 0 ? (
                  <div className="px-4 py-6 text-center text-slate-400">
                    No shelves configured yet.
                  </div>
                ) : (
                  shelves.map((s) => {
                    const cnt = inventory.filter((i) => i.expected_shelf_code === s.shelf_code).length;
                    const mappedAntennas = antennas.filter((a) => a.shelf_id === s.id || a.shelf_code === s.shelf_code);
                    const active = shelfFilter === s.shelf_code;
                    return (
                      <div
                        key={s.id}
                        className={`px-4 py-2 flex items-center justify-between group transition ${
                          active ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShelfFilter(active ? 'ALL' : s.shelf_code);
                            setFormShelfId(s.id);
                          }}
                          className="flex-1 text-left flex items-center justify-between pr-2 min-w-0 cursor-pointer"
                          title="Filter by shelf and select in Quick Assign"
                        >
                          <div className="truncate">
                            <div>
                              <span className="font-mono font-semibold">{s.shelf_code}</span>
                              {s.name && (
                                <span className={`ml-1.5 text-[11px] ${active ? 'text-blue-600' : 'text-slate-400'}`}>
                                  {s.name}
                                </span>
                              )}
                            </div>
                            {mappedAntennas.length > 0 && (
                              <div className="text-[10px] font-mono text-emerald-700 mt-0.5">
                                {mappedAntennas.map((a) => a.antenna_code).join(', ')}
                              </div>
                            )}
                          </div>
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded tabular-nums ml-2 ${
                              active ? 'bg-blue-100 text-blue-700' : 'text-slate-400'
                            }`}
                          >
                            {cnt}
                          </span>
                        </button>
                        <div className="flex items-center space-x-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingShelf(s)}
                            className="p-1.5 rounded-md hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 cursor-pointer transition"
                            title="Edit Shelf"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ kind: 'shelf', item: s })}
                            className="p-1.5 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer transition"
                            title="Delete Shelf"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Products / Cartons Card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                <div className="flex items-center space-x-2">
                  <Package className="w-3.5 h-3.5 text-blue-600" />
                  <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                    Products & Cartons
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateProductModal(true)}
                  className="inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setProductFilter('ALL')}
                  className={`w-full px-4 py-2.5 flex items-center justify-between text-left transition cursor-pointer ${
                    productFilter === 'ALL'
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>All Products</span>
                  <span
                    className={`font-mono text-[11px] px-1.5 py-0.5 rounded tabular-nums ${
                      productFilter === 'ALL' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {products.length}
                  </span>
                </button>
                {products.length === 0 ? (
                  <div className="px-4 py-6 text-center text-slate-400">
                    No products created yet.
                  </div>
                ) : (
                  products.map((p) => {
                    const cnt = inventory.filter((i) => i.product_sku === p.sku).length;
                    const active = productFilter === p.sku;
                    return (
                      <div
                        key={p.id}
                        className={`px-4 py-2 flex items-center justify-between group transition ${
                          active ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setProductFilter(active ? 'ALL' : p.sku);
                            setFormProductId(p.id);
                          }}
                          className="flex-1 text-left pr-2 min-w-0 cursor-pointer"
                          title="Filter table and select in Quick Assign"
                        >
                          <div className={`font-semibold truncate ${active ? 'text-blue-800' : 'text-slate-900'}`}>
                            {p.name}
                          </div>
                          <div className={`font-mono text-[10px] ${active ? 'text-blue-600' : 'text-slate-400'}`}>
                            {p.sku} · {cnt} tag{cnt === 1 ? '' : 's'}
                          </div>
                        </button>
                        <div className="flex items-center space-x-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingProduct(p)}
                            className="p-1.5 rounded-md hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 cursor-pointer transition"
                            title="Edit Product"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ kind: 'product', item: p })}
                            className="p-1.5 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer transition"
                            title="Delete Product"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </aside>

          {/* Right Main Workspace */}
          <section className="lg:col-span-9 space-y-4">
            {/* Quick Assign Card */}
            <form
              onSubmit={handleAssignSubmit}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <span className="w-2 h-2 rounded-full bg-blue-600" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Quick Tag Assignment
                  </h2>
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomEpcMode(false);
                      setFormEpc('');
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                      !customEpcMode ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Live Tags
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomEpcMode(true);
                      setFormEpc('');
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                      customEpcMode ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Manual EPC
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
                <div className="xl:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tag EPC</label>
                  {customEpcMode ? (
                    <input
                      type="text"
                      placeholder="e.g. E28011700000020F..."
                      value={formEpc}
                      onChange={(e) => setFormEpc(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      required
                    />
                  ) : (
                    <select
                      value={formEpc}
                      onChange={(e) => setFormEpc(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      required
                    >
                      <option value="">Select tag ({inventory.length})</option>
                      {inventory.map((i) => (
                        <option key={i.epc} value={i.epc}>
                          {i.epc} — {i.expected_shelf_code}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="xl:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Box / Carton ID</label>
                  <input
                    type="text"
                    placeholder="BOX-01"
                    value={formBoxId}
                    onChange={(e) => setFormBoxId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>

                <div className="xl:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Product / SKU</label>
                  <select
                    value={formProductId}
                    onChange={(e) => setFormProductId(Number(e.target.value))}
                    disabled={products.length === 0}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60"
                  >
                    {products.length === 0 ? (
                      <option value={0}>Create a product first</option>
                    ) : (
                      products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="xl:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Expected Shelf</label>
                  <select
                    value={formShelfId}
                    onChange={(e) => setFormShelfId(Number(e.target.value))}
                    disabled={shelves.length === 0}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60"
                  >
                    {shelves.length === 0 ? (
                      <option value={0}>Add shelf first</option>
                    ) : (
                      shelves.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shelf_code}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="xl:col-span-1">
                  <button
                    type="submit"
                    disabled={savingForm || products.length === 0 || shelves.length === 0}
                    className="w-full px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold text-xs transition cursor-pointer disabled:opacity-50 shadow-2xs"
                  >
                    {savingForm ? '...' : 'Assign'}
                  </button>
                </div>
              </div>
            </form>

            {/* Tag Directory Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
              {/* Filter Toolbar */}
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search EPC, Box ID, SKU, or Shelf..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg pl-8.5 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium transition cursor-pointer"
                    >
                      <Filter className="w-3 h-3" />
                      <span>Clear filters</span>
                    </button>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                  Showing <strong className="text-slate-800">{filteredItems.length}</strong> of {inventory.length}
                </span>
              </div>

              {/* Bulk Selection Bar */}
              {selectedEpcs.length > 0 && (
                <form
                  onSubmit={handleBulkAssign}
                  className="px-4 py-2.5 bg-blue-50/80 border-b border-blue-200 flex flex-wrap items-center gap-2.5"
                >
                  <span className="text-[11px] font-bold text-blue-800 font-mono bg-blue-100 px-2 py-0.5 rounded-md">
                    {selectedEpcs.length} selected
                  </span>
                  <input
                    type="text"
                    placeholder="Box ID (optional)"
                    value={bulkBoxId}
                    onChange={(e) => setBulkBoxId(e.target.value)}
                    className="w-32 bg-white border border-blue-200 rounded-lg px-2.5 py-1 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <select
                    value={bulkProductId}
                    onChange={(e) => setBulkProductId(Number(e.target.value))}
                    className="bg-white border border-blue-200 rounded-lg px-2.5 py-1 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                  <select
                    value={bulkShelfId}
                    onChange={(e) => setBulkShelfId(Number(e.target.value))}
                    className="bg-white border border-blue-200 rounded-lg px-2.5 py-1 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {shelves.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shelf_code}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={savingBulk}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer transition"
                  >
                    {savingBulk ? 'Applying...' : 'Apply to Selected'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEpcs([])}
                    className="px-2 py-1 text-slate-600 hover:text-slate-900 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-[11px] uppercase tracking-wider">
                      <th className="py-2.5 px-3 w-9">
                        <input
                          type="checkbox"
                          checked={filteredItems.length > 0 && filteredItems.every((i) => selectedEpcs.includes(i.epc))}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedEpcs(filteredItems.map((i) => i.epc));
                            else setSelectedEpcs([]);
                          }}
                          className="rounded border-slate-300 text-blue-600 cursor-pointer"
                        />
                      </th>
                      <th className="py-2.5 px-3">Tag EPC</th>
                      <th className="py-2.5 px-3">Box ID</th>
                      <th className="py-2.5 px-3">Product / SKU</th>
                      <th className="py-2.5 px-3">Expected Shelf</th>
                      <th className="py-2.5 px-3">Observed</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-400">
                          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                          Loading WMS inventory...
                        </td>
                      </tr>
                    ) : filteredItems.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-400">
                          <p className="font-medium text-slate-600">No matching inventory records</p>
                          <p className="text-[11px] mt-1">
                            {hasActiveFilters
                              ? 'Try adjusting or clearing your active filters.'
                              : 'Assign a live EPC tag above to register it in the WMS.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((item) => {
                        const saved = getSavedRowValues(item, tagMap, products, shelves);
                        const draft = drafts[item.epc] || saved;
                        const isDirty =
                          draft.carton_id.trim() !== saved.carton_id.trim() ||
                          draft.product_id !== saved.product_id ||
                          draft.expected_shelf_id !== saved.expected_shelf_id;
                        const isSaving = savingRowEpc === item.epc;
                        const isChecked = selectedEpcs.includes(item.epc);
                        const isMismatch =
                          item.observed_shelf_code &&
                          item.expected_shelf_code &&
                          item.observed_shelf_code !== item.expected_shelf_code;

                        return (
                          <tr
                            key={item.id}
                            className={`transition ${
                              isDirty
                                ? 'bg-blue-50/40 hover:bg-blue-50/70'
                                : isChecked
                                ? 'bg-slate-100/70'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-2 px-3">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) setSelectedEpcs((prev) => [...prev, item.epc]);
                                  else setSelectedEpcs((prev) => prev.filter((x) => x !== item.epc));
                                }}
                                className="rounded border-slate-300 text-blue-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                              {item.epc}
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                placeholder="—"
                                value={draft.carton_id}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.epc]: { ...draft, carton_id: e.target.value }
                                  }))
                                }
                                className="w-24 bg-white/70 hover:bg-white focus:bg-white border border-slate-200/80 focus:border-blue-600 rounded-md px-2 py-1 font-mono text-xs text-slate-900 focus:outline-none"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <select
                                value={draft.product_id}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.epc]: { ...draft, product_id: Number(e.target.value) }
                                  }))
                                }
                                className="bg-white/70 hover:bg-white focus:bg-white border border-slate-200/80 focus:border-blue-600 rounded-md px-2 py-1 text-xs text-slate-900 focus:outline-none max-w-[190px]"
                              >
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.sku})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3">
                              <select
                                value={draft.expected_shelf_id}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.epc]: { ...draft, expected_shelf_id: Number(e.target.value) }
                                  }))
                                }
                                className="bg-white/70 hover:bg-white focus:bg-white border border-slate-200/80 focus:border-blue-600 rounded-md px-2 py-1 font-mono text-xs font-semibold text-slate-900 focus:outline-none"
                              >
                                {shelves.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.shelf_code}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {item.observed_shelf_code ? (
                                <span
                                  className={`inline-flex items-center space-x-1 font-mono text-[11px] font-medium ${
                                    isMismatch ? 'text-amber-700 font-semibold' : 'text-slate-600'
                                  }`}
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>{item.observed_shelf_code}</span>
                                </span>
                              ) : (
                                <span className="text-slate-400 font-mono text-[11px]">—</span>
                              )}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <StatusBadge status={item.status} />
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              {isDirty ? (
                                <div className="inline-flex items-center space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => handleResetRow(item)}
                                    disabled={isSaving}
                                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition cursor-pointer"
                                    title="Discard changes"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveRow(item.epc)}
                                    disabled={isSaving}
                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-[11px] font-semibold transition cursor-pointer shadow-2xs"
                                  >
                                    {isSaving ? 'Saving...' : 'Save'}
                                  </button>
                                </div>
                              ) : (
                                <span className="inline-flex items-center space-x-1 text-[11px] text-slate-400 font-medium px-1.5">
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  <span>Synced</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4">
            <div className="flex items-start space-x-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Delete {confirmDelete.kind === 'shelf' ? 'Shelf' : 'Product'}?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete{' '}
                  <strong className="text-slate-800">
                    {confirmDelete.kind === 'shelf'
                      ? confirmDelete.item.shelf_code
                      : `${confirmDelete.item.name} (${confirmDelete.item.sku})`}
                  </strong>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end space-x-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={deleting}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <CreateShelfModal
        isOpen={showCreateShelfModal}
        onClose={() => setShowCreateShelfModal(false)}
        antennas={antennas}
        onSuccess={() => {
          showToast('success', 'Shelf created');
          loadAll(true);
        }}
      />
      <EditShelfModal
        isOpen={!!editingShelf}
        onClose={() => setEditingShelf(null)}
        onSuccess={() => {
          showToast('success', 'Shelf updated');
          loadAll(true);
        }}
        shelf={editingShelf}
      />
      <CreateProductModal
        isOpen={showCreateProductModal}
        onClose={() => setShowCreateProductModal(false)}
        shelves={shelves}
        tags={tags}
        onSuccess={() => {
          showToast('success', 'Product created');
          loadAll(true);
        }}
      />
      <EditProductModal
        isOpen={!!editingProduct}
        onClose={() => setEditingProduct(null)}
        onSuccess={() => {
          showToast('success', 'Product updated');
          loadAll(true);
        }}
        product={editingProduct}
      />
    </div>
  );
};
