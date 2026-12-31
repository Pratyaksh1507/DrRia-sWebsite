-- Migration: 20261229000000_add_gel_moisturizer_draft.sql
-- Adds Gel Moisturizer as an UNPUBLISHED draft (is_active = false) using
-- temporary placeholder data copied from spf50-sunscreen per owner request.
-- Idempotent: ON CONFLICT (slug) DO NOTHING ensures admin edits are never overwritten.
-- IMPORTANT: Update images, copy, ingredients, badges, pricing, licensing, and tax
-- details in Admin Dashboard before publishing (setting is_active = true).

INSERT INTO public.products (
  id,
  slug,
  name,
  category,
  tagline,
  description,
  price,
  mrp,
  stock_quantity,
  hsn_code,
  tax_rate,
  is_active,
  badge,
  image_url,
  rating,
  reviews_count,
  size,
  images,
  key_ingredients,
  benefits,
  full_ingredients,
  how_to_use,
  storage,
  caution,
  manufacturer_details,
  marketed_by,
  mfg_lic_no,
  badges
) VALUES (
  'a1000000-0000-4000-8000-000000000006',
  'gel-moisturizer',
  'Gel Moisturizer',
  'skin',
  'With Liquorice + Aloe Vera + Vitamin E',
  'High-protection broad spectrum sunscreen shielding skin from both UVA and UVB rays while deeply hydrating and brightening with botanical liquorice and aloe.',
  555,
  555,
  100,
  '3304',
  18.00,
  false,
  'PA+++ Certified',
  '/images/spf50-sunscreen-lifestyle-768.webp',
  NULL,
  0,
  '50 ml / 1.69 fl oz',
  '[{"src":"/images/spf50-sunscreen-lifestyle-768.webp","webpSrcSet":"/images/spf50-sunscreen-lifestyle-480.webp 480w, /images/spf50-sunscreen-lifestyle-768.webp 768w, /images/spf50-sunscreen-lifestyle-1200.webp 1200w","avifSrcSet":"/images/spf50-sunscreen-lifestyle-480.avif 480w, /images/spf50-sunscreen-lifestyle-768.avif 768w, /images/spf50-sunscreen-lifestyle-1200.avif 1200w","alt":"Dr Ria''s Botanical SPF-50 Sunscreen still life displayed in soft natural lighting","width":768,"height":768,"blurDataURL":"data:image/webp;base64,UklGRs4AAABXRUJQVlA4IMIAAACwBQCdASoUABQAPtFgqU+oJSOiKAgBABoJQBYj6u3/xbJRxlXqEMCCz/eyJXKl7Hcu+glMsAAA/dViu3bZLIBnsu6dMXaD7nzT7sb7nQ39Kk02QfECIxqw2IXAzS3jdOyeusdVvxszx19C7xATiLqHu6MPdfmRqV4TpewecOGiiq8p5aedUkUxS8uf3q2v0CXM7XAhOH4PsCBQ9vprftMp0XGEtQS7D8pN78cS9qSh3ySqSN58b0kJ93wP54Eo1GAAAA=="},{"src":"/images/spf50-sunscreen-benefits-768.webp","webpSrcSet":"/images/spf50-sunscreen-benefits-480.webp 480w, /images/spf50-sunscreen-benefits-768.webp 768w, /images/spf50-sunscreen-benefits-1200.webp 1200w","avifSrcSet":"/images/spf50-sunscreen-benefits-480.avif 480w, /images/spf50-sunscreen-benefits-768.avif 768w, /images/spf50-sunscreen-benefits-1200.avif 1200w","alt":"Dr Ria''s SPF-50 PA+++ Sunscreen key benefits infographic highlighting broad spectrum UVA UVB protection","width":768,"height":768,"blurDataURL":"data:image/webp;base64,UklGRpYAAABXRUJQVlA4IIoAAABQBACdASoUABQAPtFaqE4oJSQiKAqpABoJQBYdgkfBXg1VxbHlYUWHfWAAAP4LHstRUkPrKQ2ztElP+AcrqNbHJsuP2rnsgRHp9XQOVUEXKqCtgv0lUqVrtTXvFYKBjoT8peGBUYc76cvsQ9VPvyxjgrUodCXQGtdaae6uuXCOiVqpLT9+cU0gAAA="},{"src":"/images/spf50-sunscreen-label-768.webp","webpSrcSet":"/images/spf50-sunscreen-label-480.webp 480w, /images/spf50-sunscreen-label-768.webp 768w, /images/spf50-sunscreen-label-1200.webp 1200w","avifSrcSet":"/images/spf50-sunscreen-label-480.avif 480w, /images/spf50-sunscreen-label-768.avif 768w, /images/spf50-sunscreen-label-1200.avif 1200w","alt":"Dr Ria''s SPF-50 Sunscreen aloe skincare ingredient back label and specifications","width":768,"height":768,"blurDataURL":"data:image/webp;base64,UklGRowAAABXRUJQVlA4IIAAAADwBACdASoUABQAPslSoEunpKMht/VYAPAZCUAYZoI+pPFZ7rBH8cA+CPZpsSgKLAAA/vPI2qx9fhhXOY72iTE3n9f5fOd+7N4JPpVeOWyCYf5k1k64DQEv8RGQxhc5TssZAozQ1yrACUyxkjMB3L3LR3FAUPXT65cn8UlA7AAAAA=="}]'::jsonb,
  '["Liquorice (Glycyrrhiza Glabra)","Aloe Vera","Vitamin E (Tocopheryl Acetate)","Shea Butter","Sunflower Oil"]'::jsonb,
  '["Broad Spectrum Protection (UVA & UVB)","Deeply Hydrates","Brightens Skin","Strengthens Skin Barrier"]'::jsonb,
  'Purified water, EDTA, Carbomer, Glycerin, Stearic Acid, Paraffinum Liquidum, Cetyl Alcohol, Butyrospermum Parkii (Shea) Butter, Cetearyl Olivate & Sorbitan Olivate, Sunflower Oil (Glyceryl Stearate & PEG-100 Stearate), Tocopheryl Acetate, Dimethicone, Aqua, Ethylhexyl Methoxycinnamate, Butyl methoxydibenzoylmethane, Benzophenone-3, Butylene Glycol, Phospholipids, Hydroxyphenyl-3, Hydroxyethylurea, Xylitylglucoside, Anhydroxylitol & Xylitol, Aloe barbadensis Leaf Extract, Phenoxyethanol, Ethylhexylglycerin, Fragrance, Elastomer, Acrylates Copolymer.',
  'Apply evenly 15-20 mins before sun exposure. Reapply every 2-3 hrs if required. Use daily for best results.',
  'Store in a cool and dry place away from direct sunlight.',
  'Individual results may vary. For external use only. Do a patch test before first use. Discontinue use if irritation occurs.',
  'Vancom Solutions, Gurgaon, Haryana 122004',
  'RIAUPPAL, Jammu 180004',
  'COSBHR2025000003',
  '["Broad Spectrum UVA/UVB","PA+++ Certified","Non-Greasy Shield"]'::jsonb
)
ON CONFLICT (slug) DO NOTHING;
