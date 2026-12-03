import React, { useState, useEffect } from 'react';
import { X, Package, Plus, DollarSign, Tag, Layers } from 'lucide-react';
import { api } from '../../services/api';
import { ShelfItem, RFIDTagItem } from '../../types';

interface CreateProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  shelves?: ShelfItem[];
  tags?: RFIDTagItem[];
}

export const CreateProductModal: React.FC<CreateProductModalProps> = ({ isOpen, onClose, onSuccess, shelves = [], tags = [] }) => {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Cartons & Packaging');
  const [minStock, setMinStock] = useState('5');
  const [unit, setUnit] = useState('cartons');
  const [description, setDescription] = useState('');
  const [shelfId, setShelfId] = useState<number>(shelves[0]?.id || 0);
  const [epc, setEpc] = useState('');
  const [selectedEpcs, setSelectedEpcs] = useState<string[]>([]);
  const [boxId, setBoxId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && shelves.length > 0 && !shelfId) {
      setShelfId(shelves[0].id);
    }
  }, [isOpen, shelves]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sku.trim()) {
      setError('SKU is required (e.g. SKU-BOX-01)');
      return;
    }
    if (!name.trim()) {
      setError('Carton / Product name is required');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const selectedShelf = shelves.find((s) => s.id === shelfId);
      const created = await api.createProduct({
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        category: category.trim(),
        min_stock: parseInt(minStock) || 5,
        unit: unit.trim(),
        description: description.trim() || (selectedShelf ? `Assigned Shelf: ${selectedShelf.shelf_code}` : undefined)
      });

      // Assign all selected live tags (plus optional manual EPC) to this carton & selected shelf
      const targetEpcs = new Set<string>(selectedEpcs.map((e) => e.trim().toUpperCase()).filter(Boolean));
      if (epc.trim()) {
        targetEpcs.add(epc.trim().toUpperCase());
      }
      if (targetEpcs.size > 0 && shelfId) {
        await Promise.all(
          Array.from(targetEpcs).map((targetEpc) =>
            api.assignTagToProduct({
              epc: targetEpc,
              product_id: created.id,
              expected_shelf_id: shelfId,
              packaging_class: 'CARDBOARD',
              carton_id: boxId.trim() || undefined,
              assigned_by: 'WMS Portal',
              reason: 'Created Carton & Assigned Shelf'
            })
          )
        );
      }

      setSku('');
      setName('');
      setDescription('');
      setEpc('');
      setSelectedEpcs([]);
      setBoxId('');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create carton / product SKU');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div
        className={`bg-white rounded-2xl shadow-2xl border border-slate-200/80 w-full ${
          shelves.length > 0 ? 'max-w-3xl' : 'max-w-lg'
        } max-h-[90vh] flex flex-col overflow-hidden`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Add Master Product SKU</h3>
              <p className="text-[11px] text-slate-500">Register a new product or carton definition for inventory tracking</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 text-xs">
          <div className="p-5 overflow-y-auto space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px]">
                {error}
              </div>
            )}

            <div className={`grid grid-cols-1 ${shelves.length > 0 ? 'md:grid-cols-2 gap-5' : 'gap-4'}`}>
              {/* Left Column: Product Details */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Product SKU <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. SKU-AUTO-016"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition"
                      required
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition font-medium"
                    >
                      <option value="Cartons & Packaging">Cartons &amp; Packaging</option>
                      <option value="Automotive">Automotive</option>
                      <option value="Electronics">Electronics</option>
                      <option value="Industrial">Industrial</option>
                      <option value="Aerospace">Aerospace</option>
                      <option value="Medical">Medical Devices</option>
                      <option value="General">General Merchandise</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Product Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Ceramic Brake Rotor Kit 350mm"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition font-medium"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Min Reorder Level</label>
                    <input
                      type="number"
                      min="1"
                      value={minStock}
                      onChange={(e) => setMinStock(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Unit of Measure</label>
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition font-medium"
                    >
                      <option value="units">units</option>
                      <option value="cartons">cartons</option>
                      <option value="pallets">pallets</option>
                      <option value="boxes">boxes</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Product Description</label>
                  <textarea
                    rows={2}
                    placeholder="Optional description or handling notes..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white transition resize-none"
                  />
                </div>
              </div>

              {/* Right Column: Shelf & Tag Assignment */}
              {shelves.length > 0 && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 flex flex-col">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Initial Shelf &amp; Tag Mapping (Optional)
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Assign to Shelf <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={shelfId}
                      onChange={(e) => setShelfId(Number(e.target.value))}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-blue-700 focus:outline-none focus:border-blue-500 transition"
                    >
                      {shelves.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shelf_code} {s.name ? `(${s.name})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Manual Tag EPC</label>
                      <input
                        type="text"
                        placeholder="e.g. E28011..."
                        value={epc}
                        onChange={(e) => setEpc(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Box / Carton ID</label>
                      <input
                        type="text"
                        placeholder="e.g. BOX-01"
                        value={boxId}
                        onChange={(e) => setBoxId(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {tags.length > 0 && (
                    <div className="flex-1 flex flex-col min-h-0">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Live API Tags ({selectedEpcs.length} selected)
                      </label>
                      <div className="max-h-36 overflow-y-auto bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                        {tags.map((t) => {
                          const checked = selectedEpcs.includes(t.epc);
                          return (
                            <label
                              key={t.epc}
                              className="flex items-center justify-between px-3 py-1.5 hover:bg-blue-50/50 cursor-pointer text-[11px]"
                            >
                              <div className="flex items-center space-x-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedEpcs((prev) => [...prev, t.epc]);
                                    } else {
                                      setSelectedEpcs((prev) => prev.filter((x) => x !== t.epc));
                                    }
                                  }}
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span className="font-mono font-semibold text-slate-800">{t.epc}</span>
                              </div>
                              <span className="text-[10px] text-slate-400">
                                {t.carton_id ? `Box: ${t.carton_id}` : t.product_sku || 'Unassigned'}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Actions Footer */}
          <div className="px-5 py-3.5 bg-slate-50/80 border-t border-slate-200 flex items-center justify-end space-x-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200/60 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition shadow-sm flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Creating Product...' : 'Create Product SKU'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

