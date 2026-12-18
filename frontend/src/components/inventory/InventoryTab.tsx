import React, { useState, useEffect } from 'react';
import {
  Boxes,
  Plus,
  Search,
  ArrowRightLeft,
  CheckCircle2,
  AlertTriangle,
  Radio,
  EyeOff,
  HelpCircle,
  Shield,
  Layers,
  MapPin,
  Tag,
  Package,
  Check
} from 'lucide-react';
import { InventoryItem, ProductItem, ShelfItem, AntennaItem, RFIDTagItem, RFIDEvent } from '../../types';
import { api, subscribeRealtimeSync } from '../../services/api';
import { StatusBadge } from '../common/StatusBadge';
import { LoadingState } from '../common/LoadingState';
import { EmptyState } from '../common/EmptyState';
import { AssignTagModal } from './AssignTagModal';
import { CreateProductModal } from './CreateProductModal';
import { EditProductModal } from './EditProductModal';
import { CreateShelfModal } from './CreateShelfModal';
import { EditShelfModal } from './EditShelfModal';
import { AssignAntennaModal } from '../monitoring/AssignAntennaModal';
import { ReaderStatusView } from '../monitoring/ReaderStatusView';
import { AntennaStatusView } from '../monitoring/AntennaStatusView';
import { BasicWMSPortal } from '../wms/BasicWMSPortal';
import { useAppSettings } from '../../context/SettingsContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Edit2, Trash2, RefreshCw, ExternalLink } from 'lucide-react';

interface InventoryTabProps {
  liveEvents?: RFIDEvent[];
  isLiveConnected?: boolean;
  onRefreshData?: () => void;
  onDeleteAntenna?: (antennaId: number) => void;
  subPage?: string;
  onNavigateSubPage?: (subPageId: string) => void;
}

export const InventoryTab: React.FC<InventoryTabProps> = ({
  liveEvents = [],
  isLiveConnected = false,
  onRefreshData,
  onDeleteAntenna,
  subPage,
  onNavigateSubPage
}) => {
  const { settings } = useAppSettings();
  const { confirm, notify } = useConfirm();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [rfidTags, setRfidTags] = useState<RFIDTagItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [shelves, setShelves] = useState<ShelfItem[]>([]);
  const [antennas, setAntennas] = useState<AntennaItem[]>([]);
  const [readers, setReaders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [selectedProductCategory, setSelectedProductCategory] = useState<string>('ALL');
  const [selectedProductTagState, setSelectedProductTagState] = useState<'ALL' | 'WITH_TAGS' | 'NO_TAGS'>('ALL');
  const [selectedShelf, setSelectedShelf] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedTagCategory, setSelectedTagCategory] = useState<string>('ALL');
  const [shelfSearchQuery, setShelfSearchQuery] = useState('');
  const [selectedZone, setSelectedZone] = useState<string>('ALL');
  const [activeSubView, setActiveSubView] = useState<'products' | 'tags' | 'shelves' | 'wms' | 'readers' | 'antennas'>('products');
  const [selectedPortForAntenna, setSelectedPortForAntenna] = useState(1);

  useEffect(() => {
    if (subPage === 'inventory-tags') setActiveSubView('tags');
    else if (subPage === 'inventory-shelves') setActiveSubView('shelves');
    else if (subPage === 'inventory-wms') setActiveSubView('wms');
    else if (subPage === 'inventory-readers') setActiveSubView('readers');
    else if (subPage === 'inventory-antennas') setActiveSubView('antennas');
    else if (subPage === 'inventory-products') setActiveSubView('products');
  }, [subPage]);

  // Modals
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showAssignTagModal, setShowAssignTagModal] = useState(false);
  const [assignTagInitial, setAssignTagInitial] = useState<{ epc?: string; product_id?: number; expected_shelf_id?: number } | null>(null);
  const [showCreateProductModal, setShowCreateProductModal] = useState(false);
  const [showAssignAntennaModal, setShowAssignAntennaModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [showCreateShelfModal, setShowCreateShelfModal] = useState(false);
  const [editingShelf, setEditingShelf] = useState<ShelfItem | null>(null);

  // Movement Modal State
  const [moveEpc, setMoveEpc] = useState('');
  const [targetShelfId, setTargetShelfId] = useState<number>(1);
  const [moveNotes, setMoveNotes] = useState('');

  const handleDeleteProduct = async (id: number) => {
    const ok = await confirm({
      title: 'Delete Master Product',
      message: 'Are you sure you want to delete this master product?',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteProduct(id);
      loadData();
    } catch (err: any) {
      await notify({ title: 'Delete Failed', message: `Error deleting product: ${err.message}`, tone: 'danger' });
    }
  };

  const handleDeleteTag = async (epc: string) => {
    const ok = await confirm({
      title: 'Delete RFID Tag',
      message: `Are you sure you want to delete RFID Tag ${epc}?`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteRFIDTag(epc);
      loadData();
    } catch (err: any) {
      await notify({ title: 'Delete Failed', message: `Error deleting tag: ${err.message}`, tone: 'danger' });
    }
  };

  const handleDeleteShelf = async (id: number, shelfCode?: string) => {
    const ok = await confirm({
      title: 'Delete Shelf',
      message: `Are you sure you want to delete Shelf ${shelfCode || id}?`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteShelf(id);
      loadData();
      onRefreshData?.();
    } catch (err: any) {
      await notify({ title: 'Delete Failed', message: `Error deleting shelf: ${err.message}`, tone: 'danger' });
    }
  };

  useEffect(() => {
    loadData(false);
    const interval = setInterval(() => {
      loadData(true);
    }, 5000);
    const unsubscribeSync = subscribeRealtimeSync(() => {
      loadData(true);
    });
    return () => {
      clearInterval(interval);
      unsubscribeSync();
    };
  }, []);

  const loadData = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const [invRes, tagRes, prodRes, shelfRes, antRes, readerRes] = await Promise.allSettled([
        api.getInventory(),
        api.getRFIDTags(),
        api.getProducts(),
        api.getShelves(),
        api.getAntennas(),
        api.getReaders()
      ]);
      if (invRes.status === 'fulfilled') setItems(invRes.value || []);
      if (tagRes.status === 'fulfilled') setRfidTags(tagRes.value || []);
      if (prodRes.status === 'fulfilled') setProducts(prodRes.value || []);
      if (shelfRes.status === 'fulfilled') {
        const shelfData = shelfRes.value || [];
        setShelves(shelfData);
        if (shelfData.length > 0 && !silent) {
          setTargetShelfId(shelfData[0].id);
        }
      }
      if (antRes.status === 'fulfilled') setAntennas(antRes.value || []);
      if (readerRes.status === 'fulfilled') setReaders(readerRes.value || []);
    } catch (err) {
      console.error('Error loading inventory data:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveEpc) return;
    try {
      await api.recordMovement({
        epc: moveEpc,
        to_shelf_id: targetShelfId,
        movement_type: 'AUTHORIZED_MOVE',
        authorized_by: settings.currentUser.name || 'Warehouse Operator',
        notes: moveNotes || 'Stock transfer initiated via WMS console'
      });
      setShowMoveModal(false);
      setMoveNotes('');
      await loadData();
    } catch (err: any) {
      await notify({ title: 'Movement Error', message: `Error recording movement: ${err.message}`, tone: 'danger' });
    }
  };

  const productCategories = Array.from(
    new Set(products.map((p) => p.category).filter(Boolean))
  ).sort();

  const shelfZones = Array.from(
    new Set(shelves.map((s) => (s as any).zone_name || `Zone #${s.zone_id || 1}`))
  ).sort();

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.epc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.product_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.product_sku.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesShelf = selectedShelf === 'ALL' || item.expected_shelf_code === selectedShelf;
    const matchesStatus = selectedStatus === 'ALL' || item.status === selectedStatus;
    const itemCategory =
      (item as any).category || products.find((p) => p.sku === item.product_sku)?.category || '';
    const matchesCategory = selectedTagCategory === 'ALL' || itemCategory === selectedTagCategory;
    return matchesSearch && matchesShelf && matchesStatus && matchesCategory;
  });

  const filteredProducts = products.filter((prod) => {
    const q = productSearchQuery.toLowerCase();
    const matchesSearch =
      prod.sku.toLowerCase().includes(q) ||
      prod.name.toLowerCase().includes(q) ||
      prod.category.toLowerCase().includes(q);
    const matchesCategory =
      selectedProductCategory === 'ALL' || prod.category === selectedProductCategory;
    const tagCount = items.filter((i) => i.product_sku === prod.sku).length;
    const matchesTagState =
      selectedProductTagState === 'ALL' ||
      (selectedProductTagState === 'WITH_TAGS' ? tagCount > 0 : tagCount === 0);
    return matchesSearch && matchesCategory && matchesTagState;
  });

  const filteredShelves = shelves.filter((s) => {
    const zoneName = (s as any).zone_name || `Zone #${s.zone_id || 1}`;
    const ant = antennas.find((a) => a.shelf_id === s.id);
    const q = shelfSearchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      s.shelf_code.toLowerCase().includes(q) ||
      (s.name || '').toLowerCase().includes(q) ||
      zoneName.toLowerCase().includes(q) ||
      (ant?.antenna_code || '').toLowerCase().includes(q);
    const matchesZone = selectedZone === 'ALL' || zoneName === selectedZone;
    return matchesSearch && matchesZone;
  });

  return (
    <div className="space-y-6">

      {/* Header with Subviews & Actions */}
      <div className="work-panel work-toolbar">
        <div className="subnav module-nav">
          <button
            aria-pressed={activeSubView === 'products'}
            onClick={() => { setActiveSubView('products'); onNavigateSubPage?.('inventory-products'); }}
          >
            Products & SKUs ({products.length})
          </button>
          <button
            aria-pressed={activeSubView === 'tags'}
            onClick={() => { setActiveSubView('tags'); onNavigateSubPage?.('inventory-tags'); }}
          >
            EPC / Tags ({items.length})
          </button>
          <button
            aria-pressed={activeSubView === 'shelves'}
            onClick={() => { setActiveSubView('shelves'); onNavigateSubPage?.('inventory-shelves'); }}
          >
            Shelves ({shelves.length})
          </button>
          <button
            aria-pressed={activeSubView === 'wms'}
            onClick={() => { setActiveSubView('wms'); onNavigateSubPage?.('inventory-wms'); }}
          >
            WMS Operations
          </button>
          <button
            aria-pressed={activeSubView === 'readers'}
            onClick={() => { setActiveSubView('readers'); onNavigateSubPage?.('inventory-readers'); }}
          >
            Readers
          </button>
          <button
            aria-pressed={activeSubView === 'antennas'}
            onClick={() => { setActiveSubView('antennas'); onNavigateSubPage?.('inventory-antennas'); }}
          >
            Antennas
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSubView === 'products' && (
            <button
              onClick={() => setShowCreateProductModal(true)}
              className="action-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          )}

          {activeSubView === 'shelves' && (
            <button
              onClick={() => setShowCreateShelfModal(true)}
              className="action-primary"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Shelf</span>
            </button>
          )}

          {activeSubView === 'tags' && (
            <>
              <button
                onClick={() => {
                  setAssignTagInitial(null);
                  setShowAssignTagModal(true);
                }}
                className="action-primary"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign Tag</span>
              </button>
              <button
                onClick={() => {
                  if (filteredItems.length > 0) {
                    setMoveEpc(filteredItems[0].epc);
                  }
                  setShowMoveModal(true);
                }}
                className="action-secondary"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Log Movement</span>
              </button>
            </>
          )}

          <button
            onClick={() => loadData(false)}
            className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl transition cursor-pointer"
            title="Refresh Inventory Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* View: 2.1 Products & SKUs (Master Catalog) */}
      {activeSubView === 'products' && (
        <div className="space-y-4">
          {/* Catalog Metrics & Actions Bar */}
          <div className="work-panel p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
              <input
                type="text"
                aria-label="Search products by SKU, name or category"
                placeholder="Search SKU, product or category"
                value={productSearchQuery}
                onChange={(e) => setProductSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-[#ebe8e4] rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[var(--utility)] transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter products by category"
                value={selectedProductCategory}
                onChange={(e) => setSelectedProductCategory(e.target.value)}
                className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
              >
                <option value="ALL">All Categories ({productCategories.length})</option>
                {productCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter products by tag assignment"
                value={selectedProductTagState}
                onChange={(e) => setSelectedProductTagState(e.target.value as 'ALL' | 'WITH_TAGS' | 'NO_TAGS')}
                className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
              >
                <option value="ALL">All Tag States</option>
                <option value="WITH_TAGS">With Tags</option>
                <option value="NO_TAGS">No Tags</option>
              </select>

              {(productSearchQuery || selectedProductCategory !== 'ALL' || selectedProductTagState !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setProductSearchQuery('');
                    setSelectedProductCategory('ALL');
                    setSelectedProductTagState('ALL');
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#ebe8e4] bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
                >
                  Reset
                </button>
              )}

              <span className="text-xs text-slate-500 font-medium hidden md:inline pl-1">
                {filteredProducts.length} of {products.length} SKUs Listed
              </span>
            </div>
          </div>

          {/* Master Product Catalog Table */}
          <div className="work-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="work-table">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                    <th className="py-3 px-4">Master SKU</th>
                    <th className="py-3 px-4">Product Name</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Safety Stock (Min)</th>
                    <th className="py-3 px-4">Active RFID Tags</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-12">
                        <LoadingState message="Loading master product database catalog..." />
                      </td>
                    </tr>
                  ) : filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12">
                        <EmptyState
                          title="No Master Products Found"
                          description={productSearchQuery ? "No products matched your search term." : "Your warehouse product database has no registered master SKUs yet. Create them in WMS Operations."}
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => {
                      const boundTags = items.filter((i) => i.product_sku === p.sku);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">
                            {p.sku}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-900 block">{p.name}</span>
                            {p.description && (
                              <span className="text-[13px] text-slate-400 line-clamp-1">{p.description}</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium text-[13px] border border-slate-200">
                              {p.category}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600">
                            {p.min_stock} {p.unit || 'units'}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[13px] font-mono font-semibold ${boundTags.length > 0
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500'
                              }`}>
                              {boundTags.length} Serialized Tags
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setEditingProduct(p)}
                                className="inline-flex items-center justify-center w-8 h-8 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-500 rounded-lg transition cursor-pointer"
                                title="Edit Master SKU"
                                aria-label={`Edit ${p.sku}`}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteProduct(p.id)}
                                className="inline-flex items-center justify-center w-8 h-8 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 rounded-lg transition cursor-pointer"
                                title="Delete Master SKU"
                                aria-label={`Delete ${p.sku}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="py-3 px-4 border-t border-slate-200/80 bg-slate-50/50 flex justify-between items-center text-xs text-slate-500">
              <span>Showing {filteredProducts.length} of {products.length} master catalog items</span>
              <span className="font-mono text-blue-700 font-medium"></span>
            </div>
          </div>
        </div>
      )}

      {/* View: 2.2 EPC / Tags (Tracked Stock & EPC Records Table) */}
      {activeSubView === 'tags' && (
        <div className="space-y-4">

          {/* Search & Filter Bar */}
          <div className="work-panel work-toolbar">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                aria-label="Search tags by EPC, SKU or product"
                placeholder="Search EPC, SKU or product"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-[#ebe8e4] rounded-xl pl-10 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[var(--utility)] shadow-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter tags by category"
                value={selectedTagCategory}
                onChange={(e) => setSelectedTagCategory(e.target.value)}
                className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
              >
                <option value="ALL">All Categories ({productCategories.length})</option>
                {productCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter tags by shelf"
                value={selectedShelf}
                onChange={(e) => setSelectedShelf(e.target.value)}
                className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
              >
                <option value="ALL">All Shelves ({shelves.length})</option>
                {shelves.map((s) => (
                  <option key={s.id} value={s.shelf_code}>
                    {s.shelf_code} {s.name ? `(${s.name})` : ''}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter tags by status"
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="IN_PLACE">In-Place</option>
                <option value="MISPLACED">Misplaced</option>
                <option value="LIKELY_MISSING">Likely Missing</option>
                <option value="POSSIBLE_UNREAD">RF Unread</option>
                <option value="AMBIGUOUS">Ambiguous</option>
              </select>

              {(searchQuery || selectedShelf !== 'ALL' || selectedStatus !== 'ALL' || selectedTagCategory !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedShelf('ALL');
                    setSelectedStatus('ALL');
                    setSelectedTagCategory('ALL');
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#ebe8e4] bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Main Inventory Table */}
          <div className="work-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="work-table">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                    <th className="py-3 px-4">Tag EPC</th>
                    <th className="py-3 px-4">Box / Carton ID</th>
                    <th className="py-3 px-4">SKU / Product</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Expected Shelf</th>
                    <th className="py-3 px-4">Observed Shelf</th>
                    <th className="py-3 px-4">Reconciliation Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12">
                        <LoadingState message="Fetching registered EPC items from database..." />
                      </td>
                    </tr>
                  ) : filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12">
                        <EmptyState
                          title="No Inventory Found"
                          description="No tracked inventory items matched your active search or shelf filters."
                          actionLabel="Reset Filters"
                          onAction={() => {
                            setSearchQuery('');
                            setSelectedShelf('ALL');
                            setSelectedStatus('ALL');
                          }}
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const tagMeta = rfidTags.find((t) => t.epc === item.epc);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                            {item.epc}
                          </td>
                          <td className="py-3 px-4 font-mono">
                            {tagMeta?.carton_id ? (
                              <span className="px-2 py-0.5 rounded-md bg-[#fff3eb] text-[#b83b00] border border-[#ffd1b3] font-semibold text-[13px]">
                                {tagMeta.carton_id}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-slate-900 block">{item.product_name}</span>
                            <span className="text-[12px] text-slate-400 font-mono">{item.product_sku}</span>
                          </td>
                          <td className="py-3 px-4 text-slate-600">{item.category}</td>
                          <td className="py-3 px-4 font-mono font-bold text-blue-600">
                            {item.expected_shelf_code}
                          </td>
                          <td className="py-3 px-4 font-mono">
                            {item.observed_shelf_code ? (
                              <span className={item.observed_shelf_code === item.expected_shelf_code ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"}>
                                {item.observed_shelf_code}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">None (0 reads)</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              onClick={() => {
                                const prod = products.find((p) => p.sku === item.product_sku);
                                const sh = shelves.find((s) => s.shelf_code === item.expected_shelf_code);
                                setAssignTagInitial({
                                  epc: item.epc,
                                  product_id: prod?.id,
                                  expected_shelf_id: sh?.id
                                });
                                setShowAssignTagModal(true);
                              }}
                              className="p-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-500 rounded-lg transition cursor-pointer"
                              title="Reassign / Edit Tag Product & Shelf"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteTag(item.epc)}
                              className="p-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 rounded-lg transition cursor-pointer"
                              title="Delete RFID Tag"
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

            <div className="py-3 px-4 border-t border-slate-200/80 bg-slate-50/50 flex justify-between items-center text-xs text-slate-500">
              <span>Showing {filteredItems.length} of {items.length} registered items</span>
              <span className="font-mono text-emerald-700 font-medium">WMS Master Records Synchronized</span>
            </div>
          </div>
        </div>
      )}

      {/* View: Shelves (Separate Management) */}
      {activeSubView === 'shelves' && (
        <div className="space-y-4">
          <div className="work-panel p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
              <input
                type="text"
                placeholder="Search shelf code, name, zone, or antenna..."
                value={shelfSearchQuery}
                onChange={(e) => setShelfSearchQuery(e.target.value)}
                className="w-full bg-white border border-[#ebe8e4] rounded-xl pl-10 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[var(--utility)] shadow-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter shelves by zone"
                value={selectedZone}
                onChange={(e) => setSelectedZone(e.target.value)}
                className="bg-white border border-[#ebe8e4] rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none shadow-xs"
              >
                <option value="ALL">All Zones ({shelfZones.length})</option>
                {shelfZones.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>

              {(shelfSearchQuery || selectedZone !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setShelfSearchQuery('');
                    setSelectedZone('ALL');
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#ebe8e4] bg-white text-slate-600 hover:text-[var(--utility)] hover:border-[var(--utility)] transition"
                >
                  Reset
                </button>
              )}

              <span className="text-[13px] font-mono text-slate-500 pl-1">
                {filteredShelves.length} of {shelves.length} Shelves
              </span>
            </div>
          </div>

          <div className="work-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Warehouse Shelves &amp; Zones</h3>
              <p className="text-[13px] text-slate-500">Add, edit, or remove physical storage shelves and inspect assigned antennas.</p>
            </div>
            <span className="text-xs font-mono text-slate-500">{filteredShelves.length} Shelves Shown</span>
          </div>
          <div className="overflow-x-auto">
            <table className="work-table">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase tracking-wider font-semibold">
                  <th className="py-3 px-4">Shelf Code</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Zone</th>
                  <th className="py-3 px-4">Antenna Port</th>
                  <th className="py-3 px-4">Capacity</th>
                  <th className="py-3 px-4">Assigned Boxes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredShelves.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12">
                      <EmptyState
                        title={shelves.length === 0 ? 'No Shelves Configured' : 'No Matching Shelves'}
                        description={
                          shelves.length === 0
                            ? 'Click Add Shelf to create a warehouse storage shelf.'
                            : 'Try adjusting your shelf search or zone filter.'
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredShelves.map((s) => {
                    const ant = antennas.find((a) => a.shelf_id === s.id);
                    const boxCount = items.filter((i) => i.expected_location_id === s.id).length;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{s.shelf_code}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{s.name || '—'}</td>
                        <td className="py-3 px-4 text-slate-600">{(s as any).zone_name || `Zone #${s.zone_id || 1}`}</td>
                        <td className="py-3 px-4">
                          {ant ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[13px] font-semibold">
                              {ant.antenna_code} (P{ant.port_number})
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[13px]">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{s.capacity}</td>
                        <td className="py-3 px-4 font-mono font-semibold text-blue-700">{boxCount}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center space-x-1">
                            <button
                              onClick={() => setEditingShelf(s)}
                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                              title="Edit Shelf"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteShelf(s.id, s.shelf_code)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="Delete Shelf"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* View: WMS Operations */}
      {activeSubView === 'wms' && (
        <BasicWMSPortal embedded />
      )}

      {/* View: Readers */}
      {activeSubView === 'readers' && (
        <ReaderStatusView
          readers={readers}
          onRefresh={() => {
            loadData(false);
            onRefreshData?.();
          }}
        />
      )}

      {/* View: Antennas */}
      {activeSubView === 'antennas' && (
        <AntennaStatusView
          antennas={antennas}
          shelves={shelves}
          liveEvents={liveEvents}
          onConfigureAntenna={(port) => {
            setSelectedPortForAntenna(port);
            setShowAssignAntennaModal(true);
          }}
          onDeleteAntenna={onDeleteAntenna}
          onRefresh={() => {
            loadData(false);
            onRefreshData?.();
          }}
        />
      )}

      {/* Movement Modal */}
      {showMoveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="form-panel w-full max-w-md p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
              <ArrowRightLeft className="w-4 h-4 text-blue-600" />
              <span>Record Authorized Inventory Movement</span>
            </h3>
            <p className="text-slate-500">
              Logging an authorized movement updates expected WMS locations and prevents false misplacement alerts.
            </p>
            <form onSubmit={handleCreateMovement} className="space-y-3 pt-2">
              <div>
                <label className="text-slate-700 font-semibold block mb-1">Select Tag EPC</label>
                <select
                  value={moveEpc}
                  onChange={(e) => setMoveEpc(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono focus:bg-white focus:outline-none"
                >
                  {items.map((i) => (
                    <option key={i.epc} value={i.epc}>
                      {i.epc} - {i.product_name} (Current: {i.expected_shelf_code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-700 font-semibold block mb-1">Destination Shelf</label>
                <select
                  value={targetShelfId}
                  onChange={(e) => setTargetShelfId(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:bg-white focus:outline-none"
                >
                  {shelves.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shelf_code} ({s.name || 'Shelf'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-700 font-semibold block mb-1">Authorization Notes / Work Order</label>
                <input
                  type="text"
                  placeholder="e.g. Work Order WO-4491 Pick & Relocate"
                  value={moveNotes}
                  onChange={(e) => setMoveNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="pt-3 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowMoveModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl font-semibold hover:bg-slate-200 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="action-primary"
                >
                  Authorize Movement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Product Modal */}
      <CreateProductModal
        isOpen={showCreateProductModal}
        onClose={() => setShowCreateProductModal(false)}
        onSuccess={loadData}
      />

      {/* Assign Tag Modal */}
      <AssignTagModal
        isOpen={showAssignTagModal}
        onClose={() => {
          setShowAssignTagModal(false);
          setAssignTagInitial(null);
        }}
        onSuccess={loadData}
        products={products}
        shelves={shelves}
        availableTags={items}
        initialTag={assignTagInitial}
      />

      {/* Edit Product Modal */}
      <EditProductModal
        isOpen={!!editingProduct}
        onClose={() => setEditingProduct(null)}
        onSuccess={loadData}
        product={editingProduct}
      />

      {/* Assign Antenna Modal */}
      <AssignAntennaModal
        isOpen={showAssignAntennaModal}
        onClose={() => setShowAssignAntennaModal(false)}
        onSuccess={loadData}
        shelves={shelves}
        readers={readers}
        initialPort={selectedPortForAntenna}
      />

      {/* Create Shelf Modal */}
      <CreateShelfModal
        isOpen={showCreateShelfModal}
        onClose={() => setShowCreateShelfModal(false)}
        antennas={antennas}
        onSuccess={() => {
          loadData();
          onRefreshData?.();
        }}
      />

      {/* Edit Shelf Modal */}
      <EditShelfModal
        isOpen={!!editingShelf}
        onClose={() => setEditingShelf(null)}
        onSuccess={() => {
          loadData();
          onRefreshData?.();
        }}
        shelf={editingShelf}
        antennas={antennas}
        onDelete={(id) => handleDeleteShelf(id, editingShelf?.shelf_code)}
      />

    </div>
  );
};
