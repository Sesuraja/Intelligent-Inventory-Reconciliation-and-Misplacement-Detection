import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Search,
  ArrowUpRight,
  Plus,
  Pencil,
  Trash2,
  Check,
  X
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
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [tags, setTags] = useState<RFIDTagItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [shelves, setShelves] = useState<ShelfItem[]>([]);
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

  // Modals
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
    setTimeout(() => setToast(null), 3200);
  };

  const loadAll = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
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
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    document.title = 'WMS Console';
    loadAll(false);
    const unsubscribeSync = subscribeRealtimeSync(() => {
      loadAll(false);
    });
    return () => unsubscribeSync();
  }, []);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEpc = formEpc.trim().toUpperCase();
    if (!cleanEpc) {
      showToast('error', 'Select or enter a Tag EPC.');
      return;
    }
    if (!formProductId || !formShelfId) {
      showToast('error', 'Select both a Carton and a Shelf.');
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
      await loadAll(false);
    } catch (err: any) {
      showToast('error', err.message || 'Assignment failed');
    } finally {
      setSavingForm(false);
    }
  };

  const handleSaveRow = async (epc: string) => {
    const draft = drafts[epc];
    if (!draft || !draft.product_id || !draft.expected_shelf_id) {
      showToast('error', 'Select both a Carton and a Shelf.');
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
      showToast('success', `Saved ${epc}`);
      await loadAll(false);
    } catch (err: any) {
      showToast('error', err.message || 'Update failed');
    } finally {
      setSavingRowEpc(null);
    }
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
      showToast('success', `Assigned ${selectedEpcs.length} tag(s)`);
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
      if (shelfFilter === shelf.shelf_code) setShelfFilter('ALL');
      showToast('success', `Deleted ${shelf.shelf_code}`);
      await loadAll(false);
    } catch (err: any) {
      showToast('error', err.message || 'Delete failed');
    }
  };

  const handleDeleteProduct = async (prod: ProductItem) => {
    if (!window.confirm(`Delete ${prod.name}?`)) return;
    try {
      await api.deleteProduct(prod.id);
      showToast('success', `Deleted ${prod.sku}`);
      await loadAll(false);
    } catch (err: any) {
      showToast('error', err.message || 'Delete failed');
    }
  };

  const tagMap = new Map<string, RFIDTagItem>();
  tags.forEach((t) => tagMap.set(t.epc, t));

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
    <div className="min-h-screen bg-zinc-50 text-zinc-900 font-sans antialiased selection:bg-zinc-900 selection:text-white">
      {/* Top Application Bar */}
      <header className="bg-white border-b border-zinc-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <span className="text-sm font-semibold tracking-tight text-zinc-950">WMS Console</span>
            <span className="text-zinc-300">/</span>
            <span className="text-xs text-zinc-500 font-mono tabular-nums">
              {inventory.length} tags · {products.length} cartons · {shelves.length} shelves
            </span>
          </div>

          <div className="flex items-center space-x-2 text-xs">
            <button
              onClick={() => loadAll(false)}
              className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-md transition cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline font-medium">Sync</span>
            </button>
            <a
              href="/inventory"
              className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-md font-medium transition"
            >
              <span>Main App</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`px-3.5 py-2 rounded-md border text-xs font-medium flex items-center space-x-2 shadow-lg ${
              toast.type === 'success'
                ? 'bg-zinc-900 border-zinc-800 text-white'
                : 'bg-rose-600 border-rose-700 text-white'
            }`}
          >
            {toast.type === 'success' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <X className="w-3.5 h-3.5" />}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start text-xs">
        {/* Left Directory Rail: Shelves & Cartons */}
        <aside className="lg:col-span-3 space-y-4">
          {/* Shelves Section */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/60">
              <span className="font-semibold text-zinc-800 text-[11px] uppercase tracking-wider">Shelves</span>
              <button
                onClick={() => setShowCreateShelfModal(true)}
                className="inline-flex items-center space-x-1 text-[11px] font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>
            <div className="divide-y divide-zinc-100">
              <button
                onClick={() => setShelfFilter('ALL')}
                className={`w-full px-3.5 py-2 flex items-center justify-between text-left transition cursor-pointer ${
                  shelfFilter === 'ALL' ? 'bg-zinc-900 text-white font-medium' : 'hover:bg-zinc-50 text-zinc-700'
                }`}
              >
                <span>All Shelves</span>
                <span className={`font-mono text-[11px] tabular-nums ${shelfFilter === 'ALL' ? 'text-zinc-300' : 'text-zinc-400'}`}>
                  {inventory.length}
                </span>
              </button>
              {shelves.map((s) => {
                const cnt = inventory.filter((i) => i.expected_shelf_code === s.shelf_code).length;
                const active = shelfFilter === s.shelf_code;
                return (
                  <div
                    key={s.id}
                    className={`px-3.5 py-2 flex items-center justify-between group transition ${
                      active ? 'bg-zinc-900 text-white' : 'hover:bg-zinc-50 text-zinc-800'
                    }`}
                  >
                    <button
                      onClick={() => setShelfFilter(s.shelf_code)}
                      className="flex-1 text-left flex items-center justify-between pr-2 cursor-pointer"
                    >
                      <div className="truncate">
                        <span className="font-mono font-semibold">{s.shelf_code}</span>
                        {s.name && (
                          <span className={`ml-1.5 text-[11px] ${active ? 'text-zinc-300' : 'text-zinc-400'}`}>
                            {s.name}
                          </span>
                        )}
                      </div>
                      <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-zinc-300' : 'text-zinc-400'}`}>
                        {cnt}
                      </span>
                    </button>
                    <div className="flex items-center space-x-1 opacity-70 group-hover:opacity-100">
                      <button
                        onClick={() => setEditingShelf(s)}
                        className={`p-1 rounded cursor-pointer ${active ? 'hover:bg-zinc-800 text-zinc-300' : 'hover:bg-zinc-200 text-zinc-500'}`}
                        title="Edit Shelf"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDeleteShelf(s)}
                        className={`p-1 rounded cursor-pointer ${active ? 'hover:bg-zinc-800 text-rose-300' : 'hover:bg-rose-50 text-zinc-400 hover:text-rose-600'}`}
                        title="Delete Shelf"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cartons Section */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/60">
              <span className="font-semibold text-zinc-800 text-[11px] uppercase tracking-wider">Cartons</span>
              <button
                onClick={() => setShowCreateProductModal(true)}
                className="inline-flex items-center space-x-1 text-[11px] font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>
            <div className="divide-y divide-zinc-100 max-h-[340px] overflow-y-auto">
              {products.map((p) => {
                const cnt = inventory.filter((i) => i.product_sku === p.sku).length;
                return (
                  <div
                    key={p.id}
                    className="px-3.5 py-2 flex items-center justify-between hover:bg-zinc-50 group transition"
                  >
                    <button
                      type="button"
                      onClick={() => setFormProductId(p.id)}
                      className="flex-1 text-left pr-2 truncate cursor-pointer"
                      title="Select in assignment bar"
                    >
                      <div className="font-medium text-zinc-900 truncate">{p.name}</div>
                      <div className="font-mono text-[10px] text-zinc-400">{p.sku} · {cnt} tags</div>
                    </button>
                    <div className="flex items-center space-x-1 opacity-70 group-hover:opacity-100">
                      <button
                        onClick={() => setEditingProduct(p)}
                        className="p-1 rounded hover:bg-zinc-200 text-zinc-500 cursor-pointer"
                        title="Edit Carton"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(p)}
                        className="p-1 rounded hover:bg-rose-50 text-zinc-400 hover:text-rose-600 cursor-pointer"
                        title="Delete Carton"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Main Workspace */}
        <section className="lg:col-span-9 space-y-4">
          {/* Quick Assign Bar */}
          <form
            onSubmit={handleAssignSubmit}
            className="bg-white border border-zinc-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2.5 items-end"
          >
            <div className="xl:col-span-4">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-zinc-600">Tag EPC</label>
                <button
                  type="button"
                  onClick={() => {
                    setCustomEpcMode((v) => !v);
                    setFormEpc('');
                  }}
                  className="text-[10px] font-medium text-zinc-500 hover:text-zinc-900 underline cursor-pointer"
                >
                  {customEpcMode ? 'Use live list' : 'Manual EPC'}
                </button>
              </div>
              {customEpcMode ? (
                <input
                  type="text"
                  placeholder="Enter EPC..."
                  value={formEpc}
                  onChange={(e) => setFormEpc(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
                  required
                />
              ) : (
                <select
                  value={formEpc}
                  onChange={(e) => setFormEpc(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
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
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">Box ID</label>
              <input
                type="text"
                placeholder="BOX-01"
                value={formBoxId}
                onChange={(e) => setFormBoxId(e.target.value)}
                className="w-full bg-zinc-50 border border-zinc-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
              />
            </div>

            <div className="xl:col-span-3">
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">Carton</label>
              <select
                value={formProductId}
                onChange={(e) => setFormProductId(Number(e.target.value))}
                className="w-full bg-zinc-50 border border-zinc-200 rounded-md px-2.5 py-1.5 text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
            </div>

            <div className="xl:col-span-2">
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">Shelf</label>
              <select
                value={formShelfId}
                onChange={(e) => setFormShelfId(Number(e.target.value))}
                className="w-full bg-zinc-50 border border-zinc-200 rounded-md px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
              >
                {shelves.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shelf_code}
                  </option>
                ))}
              </select>
            </div>

            <div className="xl:col-span-1">
              <button
                type="submit"
                disabled={savingForm}
                className="w-full px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-md font-medium text-xs transition cursor-pointer disabled:opacity-50"
              >
                {savingForm ? '...' : 'Assign'}
              </button>
            </div>
          </form>

          {/* Tag Directory Table */}
          <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-zinc-200 flex items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter by EPC, Box ID, or Carton..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-md pl-8 pr-2.5 py-1 text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-zinc-900"
                />
              </div>
              <span className="text-[11px] font-mono text-zinc-400 tabular-nums shrink-0">
                {filteredItems.length} of {inventory.length}
              </span>
            </div>

            {selectedEpcs.length > 0 && (
              <form
                onSubmit={handleBulkAssign}
                className="px-3.5 py-2 bg-zinc-100 border-b border-zinc-200 flex flex-wrap items-center gap-2"
              >
                <span className="text-[11px] font-semibold text-zinc-800 font-mono">
                  {selectedEpcs.length} selected
                </span>
                <input
                  type="text"
                  placeholder="Box ID"
                  value={bulkBoxId}
                  onChange={(e) => setBulkBoxId(e.target.value)}
                  className="w-28 bg-white border border-zinc-300 rounded px-2 py-1 font-mono text-xs text-zinc-900"
                />
                <select
                  value={bulkProductId}
                  onChange={(e) => setBulkProductId(Number(e.target.value))}
                  className="bg-white border border-zinc-300 rounded px-2 py-1 text-xs text-zinc-900"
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
                  className="bg-white border border-zinc-300 rounded px-2 py-1 font-mono text-xs text-zinc-900"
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
                  className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white rounded text-xs font-medium cursor-pointer"
                >
                  {savingBulk ? 'Saving...' : 'Apply'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedEpcs([])}
                  className="px-2 py-1 text-zinc-600 hover:text-zinc-900 text-xs cursor-pointer"
                >
                  Clear
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-zinc-50/80 border-b border-zinc-200 text-zinc-500 font-medium text-[11px]">
                    <th className="py-2 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={filteredItems.length > 0 && filteredItems.every((i) => selectedEpcs.includes(i.epc))}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedEpcs(filteredItems.map((i) => i.epc));
                          else setSelectedEpcs([]);
                        }}
                        className="rounded border-zinc-300 text-zinc-900 cursor-pointer"
                      />
                    </th>
                    <th className="py-2 px-3">EPC</th>
                    <th className="py-2 px-3">Box ID</th>
                    <th className="py-2 px-3">Carton</th>
                    <th className="py-2 px-3">Expected Shelf</th>
                    <th className="py-2 px-3">State</th>
                    <th className="py-2 px-3 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-zinc-400">
                        Loading...
                      </td>
                    </tr>
                  ) : filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-zinc-400">
                        No matching tags.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const draft = drafts[item.epc] || { carton_id: '', product_id: 0, expected_shelf_id: 0 };
                      const isSaving = savingRowEpc === item.epc;
                      const isChecked = selectedEpcs.includes(item.epc);
                      const dotColor =
                        item.status === 'IN_PLACE'
                          ? 'bg-emerald-500'
                          : item.status === 'MISPLACED'
                          ? 'bg-amber-500'
                          : 'bg-rose-500';

                      return (
                        <tr key={item.id} className={`hover:bg-zinc-50/80 transition ${isChecked ? 'bg-zinc-100/70' : ''}`}>
                          <td className="py-1.5 px-3">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedEpcs((prev) => [...prev, item.epc]);
                                else setSelectedEpcs((prev) => prev.filter((x) => x !== item.epc));
                              }}
                              className="rounded border-zinc-300 text-zinc-900 cursor-pointer"
                            />
                          </td>
                          <td className="py-1.5 px-3 font-mono text-[11px] font-medium text-zinc-900">
                            {item.epc}
                          </td>
                          <td className="py-1.5 px-3">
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
                              className="w-24 bg-transparent hover:bg-zinc-50 focus:bg-white border border-transparent hover:border-zinc-200 focus:border-zinc-900 rounded px-1.5 py-1 font-mono text-xs text-zinc-900 focus:outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-3">
                            <select
                              value={draft.product_id}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [item.epc]: { ...draft, product_id: Number(e.target.value) }
                                }))
                              }
                              className="bg-transparent hover:bg-zinc-50 focus:bg-white border border-transparent hover:border-zinc-200 focus:border-zinc-900 rounded px-1.5 py-1 text-xs text-zinc-900 focus:outline-none max-w-[180px]"
                            >
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.sku})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3">
                            <select
                              value={draft.expected_shelf_id}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [item.epc]: { ...draft, expected_shelf_id: Number(e.target.value) }
                                }))
                              }
                              className="bg-transparent hover:bg-zinc-50 focus:bg-white border border-transparent hover:border-zinc-200 focus:border-zinc-900 rounded px-1.5 py-1 font-mono text-xs font-medium text-zinc-900 focus:outline-none"
                            >
                              {shelves.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.shelf_code}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-3">
                            <span className="inline-flex items-center space-x-1.5 text-[11px] font-mono text-zinc-600">
                              <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                              <span>{item.status}</span>
                              {item.observed_shelf_code && (
                                <span className="text-zinc-400">({item.observed_shelf_code})</span>
                              )}
                            </span>
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <button
                              onClick={() => handleSaveRow(item.epc)}
                              disabled={isSaving}
                              className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-900 text-zinc-700 hover:text-white rounded text-[11px] font-medium transition cursor-pointer"
                            >
                              {isSaving ? '...' : 'Save'}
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
        </section>
      </div>

      {/* Modals */}
      <CreateShelfModal
        isOpen={showCreateShelfModal}
        onClose={() => setShowCreateShelfModal(false)}
        onSuccess={() => {
          showToast('success', 'Shelf created');
          loadAll(false);
        }}
      />
      <EditShelfModal
        isOpen={!!editingShelf}
        onClose={() => setEditingShelf(null)}
        onSuccess={() => {
          showToast('success', 'Shelf updated');
          loadAll(false);
        }}
        shelf={editingShelf}
      />
      <CreateProductModal
        isOpen={showCreateProductModal}
        onClose={() => setShowCreateProductModal(false)}
        shelves={shelves}
        tags={tags}
        onSuccess={() => {
          showToast('success', 'Carton created');
          loadAll(false);
        }}
      />
      <EditProductModal
        isOpen={!!editingProduct}
        onClose={() => setEditingProduct(null)}
        onSuccess={() => {
          showToast('success', 'Carton updated');
          loadAll(false);
        }}
        product={editingProduct}
      />
    </div>
  );
};
