import React, { useState, useEffect } from 'react';
import {
  Boxes,
  Tag,
  Layers,
  CheckCircle2,
  RefreshCw,
  Search,
  Save,
  ArrowLeft,
  Package,
  Sparkles,
  Plus,
  Edit2,
  Trash2
} from 'lucide-react';
import { api, subscribeRealtimeSync } from '../../services/api';
import { InventoryItem, ProductItem, ShelfItem, RFIDTagItem } from '../../types';
import { CreateShelfModal } from '../inventory/CreateShelfModal';
import { EditShelfModal } from '../inventory/EditShelfModal';
import { CreateProductModal } from '../inventory/CreateProductModal';
import { EditProductModal } from '../inventory/EditProductModal';

interface RowDraft {
  carton_id: string;
  product_id: number;
  expected_shelf_id: number;
}

export const BasicWMSPortal: React.FC = () => {
  const [activeView, setActiveView] = useState<'assign' | 'shelves' | 'cartons'>('assign');
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [tags, setTags] = useState<RFIDTagItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [shelves, setShelves] = useState<ShelfItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Quick Assign Form
  const [formEpc, setFormEpc] = useState('');
  const [customEpcMode, setCustomEpcMode] = useState(false);
  const [formBoxId, setFormBoxId] = useState('');
  const [formProductId, setFormProductId] = useState<number>(0);
  const [formShelfId, setFormShelfId] = useState<number>(0);
  const [savingForm, setSavingForm] = useState(false);

  // Bulk Multi-Tag Assignment
  const [selectedEpcs, setSelectedEpcs] = useState<string[]>([]);
  const [bulkBoxId, setBulkBoxId] = useState('');
  const [bulkProductId, setBulkProductId] = useState<number>(0);
  const [bulkShelfId, setBulkShelfId] = useState<number>(0);
  const [savingBulk, setSavingBulk] = useState(false);

  // Inline Row Drafts
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingRowEpc, setSavingRowEpc] = useState<string | null>(null);

  // Modals for Shelf & Carton (Product) Create / Edit
  const [showCreateShelfModal, setShowCreateShelfModal] = useState(false);
  const [editingShelf, setEditingShelf] = useState<ShelfItem | null>(null);
  const [showCreateProductModal, setShowCreateProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);

  // Filters & Feedback
  const [searchQuery, setSearchQuery] = useState('');
  const [shelfFilter, setShelfFilter] = useState('ALL');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const [invRes, tagRes, prodRes, shelfRes] = await Promise.allSettled([
        api.getInventory(),
        api.getRFIDTags(),
        api.getProducts(),
        api.getShelves()
      ]);

      const invList = invRes.status === 'fulfilled' ? invRes.value || [] : [];
      const tagList = tagRes.status === 'fulfilled' ? tagRes.value || [] : [];
      const prodList = prodRes.status === 'fulfilled' ? prodRes.value || [] : [];
      const shelfList = shelfRes.status === 'fulfilled' ? shelfRes.value || [] : [];

      setInventory(invList);
      setTags(tagList);
      setProducts(prodList);
      setShelves(shelfList);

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
            const tag = tagByEpc.get(item.epc);
            const matchedProd = prodList.find((p) => p.sku === item.product_sku) || prodList[0];
            const matchedShelf = shelfList.find((s) => s.shelf_code === item.expected_shelf_code) || shelfList[0];
            nextDrafts[item.epc] = {
              carton_id: tag?.carton_id || '',
              product_id: tag?.product_id || matchedProd?.id || 0,
              expected_shelf_id: matchedShelf?.id || 0
            };
          }
        });
        return nextDrafts;
      });
    } catch (err: any) {
      if (!silent) showToast('error', err.message || 'Failed to load WMS data');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Basic WMS Portal | Tag-to-Shelf & Box Assignment';
    loadAll(false);
    const unsubscribeSync = subscribeRealtimeSync(() => {
      loadAll(false);
    });
    return () => {
      unsubscribeSync();
    };
  }, []);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEpc = formEpc.trim().toUpperCase();
    if (!cleanEpc) {
      showToast('error', 'Please enter or select a Tag EPC.');
      return;
    }
    if (!formProductId || !formShelfId) {
      showToast('error', 'Please select both a Carton/Product type and a Shelf.');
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
        reason: 'Basic WMS Shelf & Box Assignment'
      });
      showToast('success', `Assigned ${cleanEpc}${formBoxId.trim() ? ` (${formBoxId.trim()})` : ''} and synced to main software.`);
      setFormEpc('');
      setFormBoxId('');
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message || 'Assignment failed');
    } finally {
      setSavingForm(false);
    }
  };

  const handleSaveRow = async (epc: string) => {
    const draft = drafts[epc];
    if (!draft || !draft.product_id || !draft.expected_shelf_id) {
      showToast('error', 'Please select both a Carton/Product and an Expected Shelf before saving.');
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
        reason: 'Inline WMS Shelf & Box Update'
      });
      showToast('success', `Saved ${epc} → synced with main software.`);
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to update tag');
    } finally {
      setSavingRowEpc(null);
    }
  };

  const handleBulkAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEpcs.length === 0) {
      showToast('error', 'Select at least one tag checkbox from the table below.');
      return;
    }
    if (!bulkProductId || !bulkShelfId) {
      showToast('error', 'Please select both a Carton/Product and a Target Shelf.');
      return;
    }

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
            reason: 'Bulk WMS Tag-to-Carton & Shelf Assignment'
          })
        )
      );
      showToast('success', `Assigned ${selectedEpcs.length} tag(s) to carton & shelf — synced with main software.`);
      setSelectedEpcs([]);
      setBulkBoxId('');
      await loadAll(false);
    } catch (err: any) {
      showToast('error', err.message || 'Bulk assignment failed');
    } finally {
      setSavingBulk(false);
    }
  };

  const handleDeleteShelf = async (shelf: ShelfItem) => {
    if (!window.confirm(`Delete shelf ${shelf.shelf_code}?`)) return;
    try {
      await api.deleteShelf(shelf.id);
      showToast('success', `Shelf ${shelf.shelf_code} deleted.`);
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete shelf');
    }
  };

  const handleDeleteProduct = async (prod: ProductItem) => {
    if (!window.confirm(`Delete carton/product ${prod.sku} (${prod.name})?`)) return;
    try {
      await api.deleteProduct(prod.id);
      showToast('success', `Carton/Product ${prod.sku} deleted.`);
      await loadAll();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete carton/product');
    }
  };

  const handleSyncMain = async () => {
    setSyncing(true);
    try {
      await api.triggerReconciliation();
      await loadAll();
      showToast('success', 'Main software reconciliation synchronized.');
    } catch (err: any) {
      showToast('error', err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const tagMap = new Map<string, RFIDTagItem>();
  tags.forEach((t) => tagMap.set(t.epc, t));

  const assignedBoxesCount = new Set(
    tags.map((t) => t.carton_id).filter((c): c is string => Boolean(c && c.trim()))
  ).size;

  const filteredItems = inventory.filter((item) => {
    const tag = tagMap.get(item.epc);
    const boxId = (drafts[item.epc]?.carton_id ?? tag?.carton_id ?? '').toLowerCase();
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      item.epc.toLowerCase().includes(q) ||
      item.product_name.toLowerCase().includes(q) ||
      item.product_sku.toLowerCase().includes(q) ||
      boxId.includes(q);
    const matchesShelf = shelfFilter === 'ALL' || item.expected_shelf_code === shelfFilter;
    return matchesSearch && matchesShelf;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      {/* Clean Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-sm sm:text-base font-bold text-slate-900">Basic WMS Console</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Connected to Main Software
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Manage Shelves, Cartons/Boxes &amp; RFID Tag Assignments — updates live in the main system
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2.5">
            <button
              onClick={handleSyncMain}
              disabled={syncing}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Main Software'}</span>
            </button>
            <a
              href="/inventory"
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Main App</span>
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 text-xs">
        {/* Toast Feedback */}
        {toast && (
          <div
            className={`px-4 py-3 rounded-xl border font-medium flex items-center justify-between shadow-xs ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast.text}</span>
            </div>
          </div>
        )}

        {/* KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
            <span className="text-[11px] font-semibold text-slate-400 uppercase block">Total Tags</span>
            <div className="mt-1 flex items-center justify-between">
              <strong className="text-xl font-bold font-mono text-slate-900">{inventory.length}</strong>
              <Tag className="w-4 h-4 text-blue-600" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
            <span className="text-[11px] font-semibold text-slate-400 uppercase block">Cartons / Boxes</span>
            <div className="mt-1 flex items-center justify-between">
              <strong className="text-xl font-bold font-mono text-indigo-600">
                {products.length} <span className="text-xs font-normal text-slate-400">SKUs / {assignedBoxesCount} Box IDs</span>
              </strong>
              <Package className="w-4 h-4 text-indigo-600" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
            <span className="text-[11px] font-semibold text-slate-400 uppercase block">Shelves</span>
            <div className="mt-1 flex items-center justify-between">
              <strong className="text-xl font-bold font-mono text-emerald-600">{shelves.length}</strong>
              <Layers className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
            <span className="text-[11px] font-semibold text-slate-400 uppercase block">In-Place Verified</span>
            <div className="mt-1 flex items-center justify-between">
              <strong className="text-xl font-bold font-mono text-emerald-700">
                {inventory.filter((i) => i.status === 'IN_PLACE').length}
              </strong>
              <Sparkles className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white border border-slate-200/90 p-2 rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveView('assign')}
              className={`px-3.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                activeView === 'assign' ? 'bg-white text-blue-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tag → Box &amp; Shelf ({inventory.length})
            </button>
            <button
              onClick={() => setActiveView('shelves')}
              className={`px-3.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                activeView === 'shelves' ? 'bg-white text-blue-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Shelves ({shelves.length})
            </button>
            <button
              onClick={() => setActiveView('cartons')}
              className={`px-3.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                activeView === 'cartons' ? 'bg-white text-blue-700 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cartons / Boxes ({products.length})
            </button>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setShowCreateShelfModal(true)}
              className="flex items-center space-x-1 px-3 py-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 rounded-xl font-semibold transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Shelf</span>
            </button>
            <button
              onClick={() => setShowCreateProductModal(true)}
              className="flex items-center space-x-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Carton / Box</span>
            </button>
          </div>
        </div>

        {/* VIEW 1: TAG -> BOX & SHELF ASSIGNMENT */}
        {activeView === 'assign' && (
          <>
            {/* Quick Assign Card */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
                  <Plus className="w-4 h-4 text-blue-600" />
                  <span>Assign Tag to Box &amp; Shelf</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Pick an existing EPC or scan/type a new tag, set its Box ID &amp; Carton Type, and assign its target Shelf.
                </p>
              </div>

              <form onSubmit={handleAssignSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">Tag EPC *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomEpcMode((v) => !v);
                        setFormEpc('');
                      }}
                      className="text-[10px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      {customEpcMode ? 'Pick from live list' : 'Type custom EPC'}
                    </button>
                  </div>
                  {customEpcMode ? (
                    <input
                      type="text"
                      placeholder="Scan or enter EPC..."
                      value={formEpc}
                      onChange={(e) => setFormEpc(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                      required
                    />
                  ) : (
                    <select
                      value={formEpc}
                      onChange={(e) => setFormEpc(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                      required
                    >
                      <option value="">-- Select Live Tag ({inventory.length}) --</option>
                      {inventory.map((i) => {
                        const tag = tagMap.get(i.epc);
                        return (
                          <option key={i.epc} value={i.epc}>
                            {i.epc} ({tag?.carton_id ? `Box ${tag.carton_id}` : i.product_sku} @ {i.expected_shelf_code})
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Box / Carton ID</label>
                  <input
                    type="text"
                    placeholder="e.g. BOX-01"
                    value={formBoxId}
                    onChange={(e) => setFormBoxId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Carton / Product *</label>
                  <select
                    value={formProductId}
                    onChange={(e) => setFormProductId(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assign Shelf *</label>
                  <select
                    value={formShelfId}
                    onChange={(e) => setFormShelfId(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                  >
                    {shelves.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shelf_code} {s.name ? `(${s.name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={savingForm}
                  className="w-full flex items-center justify-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-xs transition cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingForm ? 'Saving...' : 'Save Assignment'}</span>
                </button>
              </form>
            </div>

            {/* Tag-to-Box & Shelf Directory Table */}
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search EPC, Box ID, or Carton..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setShelfFilter('ALL')}
                    className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                      shelfFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    All Shelves
                  </button>
                  {shelves.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setShelfFilter(s.shelf_code)}
                      className={`px-3 py-1 rounded-lg font-mono font-semibold transition cursor-pointer ${
                        shelfFilter === s.shelf_code ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {s.shelf_code}
                    </button>
                  ))}
                </div>
              </div>

              {selectedEpcs.length > 0 && (
                <form
                  onSubmit={handleBulkAssign}
                  className="px-4 py-3 bg-blue-50/90 border-b border-blue-200 flex flex-wrap items-center gap-2.5"
                >
                  <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px]">
                    {selectedEpcs.length} Tag(s) Selected
                  </span>
                  <input
                    type="text"
                    placeholder="Box / Carton ID (optional)"
                    value={bulkBoxId}
                    onChange={(e) => setBulkBoxId(e.target.value)}
                    className="w-40 bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                  <select
                    value={bulkProductId}
                    onChange={(e) => setBulkProductId(Number(e.target.value))}
                    className="bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-500 max-w-[220px]"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={bulkShelfId}
                    onChange={(e) => setBulkShelfId(Number(e.target.value))}
                    className="bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold text-blue-700 focus:outline-none focus:border-blue-500"
                  >
                    {shelves.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shelf_code} {s.name ? `(${s.name})` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={savingBulk}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs shadow-xs transition cursor-pointer disabled:opacity-50"
                  >
                    {savingBulk ? 'Assigning...' : `Assign ${selectedEpcs.length} Tag(s)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEpcs([])}
                    className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg font-semibold text-xs transition cursor-pointer"
                  >
                    Clear
                  </button>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px]">
                      <th className="py-3 px-3 w-8">
                        <input
                          type="checkbox"
                          checked={filteredItems.length > 0 && filteredItems.every((i) => selectedEpcs.includes(i.epc))}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedEpcs(filteredItems.map((i) => i.epc));
                            } else {
                              setSelectedEpcs([]);
                            }
                          }}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          title="Select all visible tags"
                        />
                      </th>
                      <th className="py-3 px-4">Tag EPC</th>
                      <th className="py-3 px-4">Box / Carton ID</th>
                      <th className="py-3 px-4">Carton / Product</th>
                      <th className="py-3 px-4">Expected Shelf</th>
                      <th className="py-3 px-4">Live Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          Loading live WMS &amp; RFID records...
                        </td>
                      </tr>
                    ) : filteredItems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-400">
                          No tags matched your filter. Use the form above to assign a tag to a box and shelf.
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((item) => {
                        const draft = drafts[item.epc] || { carton_id: '', product_id: 0, expected_shelf_id: 0 };
                        const isSaving = savingRowEpc === item.epc;
                        const isChecked = selectedEpcs.includes(item.epc);
                        return (
                          <tr key={item.id} className={`hover:bg-slate-50/70 transition ${isChecked ? 'bg-blue-50/40' : ''}`}>
                            <td className="py-2.5 px-3">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedEpcs((prev) => [...prev, item.epc]);
                                  } else {
                                    setSelectedEpcs((prev) => prev.filter((x) => x !== item.epc));
                                  }
                                }}
                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-900">
                              {item.epc}
                            </td>
                            <td className="py-2.5 px-4">
                              <input
                                type="text"
                                placeholder="Assign Box ID..."
                                value={draft.carton_id}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.epc]: { ...draft, carton_id: e.target.value }
                                  }))
                                }
                                className="w-32 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
                              />
                            </td>
                            <td className="py-2.5 px-4">
                              <select
                                value={draft.product_id}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.epc]: { ...draft, product_id: Number(e.target.value) }
                                  }))
                                }
                                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 max-w-[200px]"
                              >
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.sku} — {p.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-4">
                              <select
                                value={draft.expected_shelf_id}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [item.epc]: { ...draft, expected_shelf_id: Number(e.target.value) }
                                  }))
                                }
                                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 font-mono text-xs font-bold text-blue-700 focus:bg-white focus:outline-none focus:border-blue-500"
                              >
                                {shelves.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.shelf_code}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  item.status === 'IN_PLACE'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {item.status} {item.observed_shelf_code ? `(${item.observed_shelf_code})` : ''}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                onClick={() => handleSaveRow(item.epc)}
                                disabled={isSaving}
                                className="inline-flex items-center space-x-1 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              >
                                <Save className="w-3 h-3" />
                                <span>{isSaving ? 'Saving...' : 'Update'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* VIEW 2: SHELVES CRUD */}
        {activeView === 'shelves' && (
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Warehouse Shelves</h2>
                <p className="text-[11px] text-slate-500">Create, edit, or remove storage shelves synced with the main layout</p>
              </div>
              <button
                onClick={() => setShowCreateShelfModal(true)}
                className="flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Create Shelf</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px]">
                    <th className="py-3 px-4">Shelf Code</th>
                    <th className="py-3 px-4">Shelf Name</th>
                    <th className="py-3 px-4">Capacity</th>
                    <th className="py-3 px-4">Assigned Tags</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shelves.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No shelves configured yet. Click "+ Create Shelf" to add one.
                      </td>
                    </tr>
                  ) : (
                    shelves.map((s) => {
                      const count = inventory.filter((i) => i.expected_shelf_code === s.shelf_code).length;
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-mono font-bold text-blue-700">{s.shelf_code}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900">{s.name || s.shelf_code}</td>
                          <td className="py-3 px-4 font-mono text-slate-600">{s.capacity ?? 50}</td>
                          <td className="py-3 px-4 font-mono">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px]">
                              {count} tags
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5">
                            <button
                              onClick={() => {
                                setFormShelfId(s.id);
                                setBulkShelfId(s.id);
                                setActiveView('assign');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              title="Assign Tags to this Shelf"
                            >
                              Assign Tags
                            </button>
                            <button
                              onClick={() => setEditingShelf(s)}
                              className="p-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-600 rounded-lg transition cursor-pointer"
                              title="Edit Shelf"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteShelf(s)}
                              className="p-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 rounded-lg transition cursor-pointer"
                              title="Delete Shelf"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VIEW 3: CARTONS / BOXES CRUD */}
        {activeView === 'cartons' && (
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Cartons &amp; Box Types (SKUs)</h2>
                <p className="text-[11px] text-slate-500">Create, rename, or remove carton/box SKUs synced with the main catalog</p>
              </div>
              <button
                onClick={() => setShowCreateProductModal(true)}
                className="flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Create Carton / Box</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold text-[10px]">
                    <th className="py-3 px-4">SKU Code</th>
                    <th className="py-3 px-4">Carton / Product Name</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Assigned Tags</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No carton/box SKUs found. Click "+ Create Carton / Box" to add one.
                      </td>
                    </tr>
                  ) : (
                    products.map((p) => {
                      const count = inventory.filter((i) => i.product_sku === p.sku).length;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">{p.sku}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px]">
                              {p.category}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px]">
                              {count} tags
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5">
                            <button
                              onClick={() => {
                                setFormProductId(p.id);
                                setBulkProductId(p.id);
                                setActiveView('assign');
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              title="Assign Tags to this Carton"
                            >
                              Assign Tags
                            </button>
                            <button
                              onClick={() => setEditingProduct(p)}
                              className="p-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-600 rounded-lg transition cursor-pointer"
                              title="Edit / Rename Carton"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(p)}
                              className="p-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 rounded-lg transition cursor-pointer"
                              title="Delete Carton"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Modals for Shelf & Carton Create / Edit */}
      <CreateShelfModal
        isOpen={showCreateShelfModal}
        onClose={() => setShowCreateShelfModal(false)}
        onSuccess={() => {
          showToast('success', 'Shelf created and synced to main software.');
          loadAll();
        }}
      />
      <EditShelfModal
        isOpen={!!editingShelf}
        onClose={() => setEditingShelf(null)}
        onSuccess={() => {
          showToast('success', 'Shelf updated and synced to main software.');
          loadAll();
        }}
        shelf={editingShelf}
      />
      <CreateProductModal
        isOpen={showCreateProductModal}
        onClose={() => setShowCreateProductModal(false)}
        shelves={shelves}
        tags={tags}
        onSuccess={() => {
          showToast('success', 'Carton / Product created and synced to main software.');
          loadAll(false);
        }}
      />
      <EditProductModal
        isOpen={!!editingProduct}
        onClose={() => setEditingProduct(null)}
        onSuccess={() => {
          showToast('success', 'Carton / Product updated and synced to main software.');
          loadAll();
        }}
        product={editingProduct}
      />
    </div>
  );
};
