'use client';

import React, { useState } from 'react';
import type { ProductImage } from '@/data/products';
import { parseListInput } from '@/lib/admin-validators';
import { sanitizeProductImageUrl } from '@/lib/product-media';
import type { AdminProduct } from './AdminProductsManager';

interface AdminProductEditModalProps {
  product: AdminProduct;
  onClose: () => void;
  onSaved: (updated: AdminProduct) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type EditTab = 'basics' | 'gallery' | 'ingredients' | 'compliance';

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((v) => String(v)).filter((s) => s.trim().length > 0);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v)).filter((s) => s.trim().length > 0);
    } catch {}
  }
  return [];
}

function toGalleryImages(product: AdminProduct): ProductImage[] {
  const raw = product.images;
  let list: ProductImage[] = [];
  if (Array.isArray(raw)) {
    list = raw as ProductImage[];
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed as ProductImage[];
    } catch {}
  }
  if (list.length === 0 && product.image_url) {
    return [
      {
        src: product.image_url,
        webpSrcSet: `${product.image_url} 768w`,
        avifSrcSet: `${product.image_url} 768w`,
        alt: product.name,
        width: 768,
        height: 768,
        blurDataURL: '',
      },
    ];
  }
  return list.map((img) => ({ ...img }));
}

export default function AdminProductEditModal({
  product,
  onClose,
  onSaved,
  onNotify,
}: AdminProductEditModalProps) {
  const [activeTab, setActiveTab] = useState<EditTab>('basics');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [newImageUrl, setNewImageUrl] = useState('');

  const [name, setName] = useState(product.name);
  const [category, setCategory] = useState(product.category || 'skin');
  const [size, setSize] = useState(product.size || '');
  const [price, setPrice] = useState(String(product.price ?? 0));
  const [mrp, setMrp] = useState(String(product.mrp ?? 0));
  const [stockQuantity, setStockQuantity] = useState(String(product.stock_quantity ?? 0));
  const [hsnCode, setHsnCode] = useState(product.hsn_code || '3304');
  const [taxRate, setTaxRate] = useState(String(Number(product.tax_rate ?? 18)));
  const [tagline, setTagline] = useState(product.tagline || '');
  const [description, setDescription] = useState(product.description || '');
  const [badge, setBadge] = useState(product.badge || '');
  const [badgesText, setBadgesText] = useState(toStringArray(product.badges).join('\n'));
  const [isActive, setIsActive] = useState(Boolean(product.is_active));

  const [images, setImages] = useState<ProductImage[]>(() => toGalleryImages(product));
  const [keyIngredientsText, setKeyIngredientsText] = useState(
    toStringArray(product.key_ingredients).join('\n')
  );
  const [benefitsText, setBenefitsText] = useState(
    toStringArray(product.benefits).join('\n')
  );
  const [fullIngredients, setFullIngredients] = useState(product.full_ingredients || '');
  const [howToUse, setHowToUse] = useState(product.how_to_use || '');
  const [storage, setStorage] = useState(product.storage || '');

  const [caution, setCaution] = useState(product.caution || '');
  const [manufacturerDetails, setManufacturerDetails] = useState(
    product.manufacturer_details || ''
  );
  const [marketedBy, setMarketedBy] = useState(product.marketed_by || '');
  const [mfgLicNo, setMfgLicNo] = useState(product.mfg_lic_no || '');

  const handleGalleryUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/admin/products/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Image upload failed');

      setImages((prev) => [
        ...prev,
        {
          src: data.url,
          webpSrcSet: `${data.url} 768w`,
          avifSrcSet: `${data.url} 768w`,
          alt: `${name || product.name} photo ${prev.length + 1}`,
          width: 768,
          height: 768,
          blurDataURL: '',
        },
      ]);
      onNotify('success', 'Image uploaded and added to gallery. Remember to save.');
    } catch (err: unknown) {
      onNotify('error', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  const handleAddImageUrl = () => {
    const safe = sanitizeProductImageUrl(newImageUrl);
    if (!safe) {
      onNotify('error', 'Image URL must start with https:// or /images/.');
      return;
    }
    setImages((prev) => [
      ...prev,
      {
        src: safe,
        webpSrcSet: `${safe} 768w`,
        avifSrcSet: `${safe} 768w`,
        alt: `${name || product.name} photo ${prev.length + 1}`,
        width: 768,
        height: 768,
        blurDataURL: '',
      },
    ]);
    setNewImageUrl('');
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const updateImageAlt = (index: number, alt: string) => {
    setImages((prev) => prev.map((img, i) => (i === index ? { ...img, alt } : img)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseInt(price, 10);
    const parsedMrp = parseInt(mrp, 10);
    const parsedStock = parseInt(stockQuantity, 10);

    if (Number.isNaN(parsedPrice) || Number.isNaN(parsedMrp) || Number.isNaN(parsedStock)) {
      onNotify('error', 'Price, MRP, and stock quantity must be valid whole numbers.');
      return;
    }
    if (parsedMrp < parsedPrice) {
      onNotify('error', `MRP (₹${parsedMrp}) cannot be less than selling price (₹${parsedPrice}).`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          category,
          size,
          price: parsedPrice,
          mrp: parsedMrp,
          stock_quantity: parsedStock,
          hsn_code: hsnCode.trim(),
          tax_rate: parseFloat(taxRate),
          tagline,
          description,
          badge,
          badges: parseListInput(badgesText),
          is_active: isActive,
          images,
          image_url: images[0]?.src ?? '',
          key_ingredients: parseListInput(keyIngredientsText),
          benefits: parseListInput(benefitsText),
          full_ingredients: fullIngredients,
          how_to_use: howToUse,
          storage,
          caution,
          manufacturer_details: manufacturerDetails,
          marketed_by: marketedBy,
          mfg_lic_no: mfgLicNo,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update product');
      }

      onSaved(data.product);
      onNotify('success', `Saved "${data.product.name}" and refreshed storefront cache.`);
    } catch (err: unknown) {
      onNotify('error', err instanceof Error ? err.message : 'Update error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const tabs: Array<{ id: EditTab; label: string }> = [
    { id: 'basics', label: 'Basics & Pricing' },
    { id: 'gallery', label: `Gallery (${images.length})` },
    { id: 'ingredients', label: 'Ingredients & Usage' },
    { id: 'compliance', label: 'Compliance & Labels' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-product-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs overflow-y-auto"
    >
      <div className="bg-white rounded-2xl border border-[#E8E0D5] max-w-3xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto my-8">
        <div className="flex items-center justify-between pb-4 border-b border-[#E8E0D5]">
          <div>
            <h2 id="edit-product-title" className="font-serif text-xl font-bold text-[#5C3D1E]">
              Edit Formulation
            </h2>
            <p className="text-xs text-[#6B6B6B] font-mono">{product.slug}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="p-1 text-[#6B6B6B] hover:text-[#1A1A1A] text-xl font-bold"
          >
            &times;
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex gap-1.5 overflow-x-auto py-3 border-b border-[#E8E0D5]">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#5C3D1E] text-[#FBF6EE]'
                  : 'bg-[#FAF4EA] text-[#5C3D1E] hover:bg-[#F3EBDD]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-4 text-xs">
          {activeTab === 'basics' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#1A1A1A] mb-1">
                    Formulation Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  >
                    <option value="skin">Facial Care (Skin)</option>
                    <option value="lips">Lip Care</option>
                    <option value="hair">Hair Care</option>
                    <option value="sun">Sun Care</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Size / Net Vol</label>
                  <input
                    type="text"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    placeholder="50 ml / 1.69 fl oz"
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">
                    Selling Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">M.R.P. (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={mrp}
                    onChange={(e) => setMrp(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Stock Units *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">HSN Code</label>
                  <input
                    type="text"
                    value={hsnCode}
                    onChange={(e) => setHsnCode(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">GST Rate (%)</label>
                  <select
                    value={taxRate}
                    onChange={(e) => setTaxRate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  >
                    <option value="0">0% (Nil)</option>
                    <option value="5">5%</option>
                    <option value="12">12% (AYUSH)</option>
                    <option value="18">18% (Standard Cosmetic)</option>
                    <option value="28">28%</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Short Badge</label>
                  <input
                    type="text"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    placeholder="e.g. Deep Hydration"
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">
                  Product Badges (one per line)
                </label>
                <textarea
                  rows={3}
                  value={badgesText}
                  onChange={(e) => setBadgesText(e.target.value)}
                  placeholder={'Oil-Free\nBarrier Support\nDaily Hydration'}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="edit_is_active"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded text-[#5C3D1E] focus:ring-[#5C3D1E]"
                />
                <label htmlFor="edit_is_active" className="text-xs font-semibold text-[#1A1A1A]">
                  Published on Storefront (Uncheck to keep as draft)
                </label>
              </div>
            </>
          )}

          {activeTab === 'gallery' && (
            <div className="space-y-4">
              <p className="text-[#6B6B6B]">
                The first image is used as the primary storefront card and thumbnail. Reorder or remove placeholder images below.
              </p>

              {/* Upload New Image */}
              <div className="p-4 rounded-xl bg-[#FAF4EA] border border-[#E8E0D5] space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept="image/webp,image/jpeg,image/png"
                    disabled={isUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleGalleryUpload(file);
                      e.target.value = '';
                    }}
                    className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#5C3D1E] file:text-white hover:file:bg-[#7A532B]"
                  />
                  {isUploading && (
                    <span className="text-xs text-amber-700 font-medium">Uploading...</span>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="Or paste https:// or /images/... path"
                    className="flex-1 px-3 py-2 bg-white border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                  <button
                    type="button"
                    onClick={handleAddImageUrl}
                    className="px-3 py-2 rounded-lg bg-[#5C3D1E] text-white font-semibold hover:bg-[#7A532B]"
                  >
                    Add URL
                  </button>
                </div>
              </div>

              {/* Current Gallery List */}
              {images.length === 0 ? (
                <p className="py-6 text-center text-[#6B6B6B] border border-dashed border-[#E8E0D5] rounded-xl">
                  No images in gallery yet. Upload a photo above.
                </p>
              ) : (
                <div className="space-y-3">
                  {images.map((img, idx) => (
                    <div
                      key={`${img.src}-${idx}`}
                      className="flex flex-col sm:flex-row gap-3 p-3 rounded-xl border border-[#E8E0D5] bg-[#FDFBF7] items-start sm:items-center"
                    >
                      <img
                        src={img.src}
                        alt={img.alt || `Product image ${idx + 1}`}
                        className="w-16 h-16 rounded-lg object-cover border border-[#E8E0D5] bg-white shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-1.5 w-full">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F3EBDD] text-[#5C3D1E]">
                            {idx === 0 ? 'Primary' : `Image ${idx + 1}`}
                          </span>
                          <span className="text-[11px] text-[#6B6B6B] truncate font-mono">
                            {img.src}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={img.alt || ''}
                          onChange={(e) => updateImageAlt(idx, e.target.value)}
                          placeholder="Descriptive alt text for accessibility and SEO"
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E8E0D5] rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                        />
                      </div>
                      <div className="flex sm:flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveImage(idx, -1)}
                          disabled={idx === 0}
                          className="px-2 py-1 rounded border border-[#E8E0D5] bg-white text-[#5C3D1E] hover:bg-[#F3EBDD] disabled:opacity-40"
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImage(idx, 1)}
                          disabled={idx === images.length - 1}
                          className="px-2 py-1 rounded border border-[#E8E0D5] bg-white text-[#5C3D1E] hover:bg-[#F3EBDD] disabled:opacity-40"
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'ingredients' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">
                    Key Ingredients (one per line)
                  </label>
                  <textarea
                    rows={5}
                    value={keyIngredientsText}
                    onChange={(e) => setKeyIngredientsText(e.target.value)}
                    placeholder={'Hyaluronic Acid\nNiacinamide\nCeramides'}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">
                    Key Benefits (one per line)
                  </label>
                  <textarea
                    rows={5}
                    value={benefitsText}
                    onChange={(e) => setBenefitsText(e.target.value)}
                    placeholder={'Lightweight hydration\nNon-greasy finish'}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">
                  Full INCI Ingredient List
                </label>
                <textarea
                  rows={4}
                  value={fullIngredients}
                  onChange={(e) => setFullIngredients(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">How to Use</label>
                <textarea
                  rows={3}
                  value={howToUse}
                  onChange={(e) => setHowToUse(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">
                  Storage Instructions
                </label>
                <input
                  type="text"
                  value={storage}
                  onChange={(e) => setStorage(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>
            </div>
          )}

          {activeTab === 'compliance' && (
            <div className="space-y-4">
              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">
                  Caution / Disclaimer
                </label>
                <textarea
                  rows={3}
                  value={caution}
                  onChange={(e) => setCaution(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#1A1A1A] mb-1">
                  Manufacturer Details
                </label>
                <input
                  type="text"
                  value={manufacturerDetails}
                  onChange={(e) => setManufacturerDetails(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">Marketed By</label>
                  <input
                    type="text"
                    value={marketedBy}
                    onChange={(e) => setMarketedBy(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1A1A] mb-1">
                    Manufacturing License No.
                  </label>
                  <input
                    type="text"
                    value={mfgLicNo}
                    onChange={(e) => setMfgLicNo(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E8E0D5] rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-[#E8E0D5]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#E8E0D5] rounded-lg font-semibold text-[#5C3D1E] hover:bg-[#FAF4EA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="px-5 py-2 bg-[#5C3D1E] text-white rounded-lg font-semibold hover:bg-[#7A532B] disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Save & Persist Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
