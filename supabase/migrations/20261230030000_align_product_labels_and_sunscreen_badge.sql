-- Migration: 20261230030000_align_product_labels_and_sunscreen_badge.sql
-- Updates ONLY text credential fields (manufacturer_details, marketed_by, mfg_lic_no)
-- for the 5 real products to match the printed label images, plus sets the sunscreen
-- badge to "SPF 50 PA+++" (and replaces "PA+++ Certified" inside badges jsonb).
--
-- IMPORTANT:
-- - Does NOT touch price, mrp, stock_quantity, hsn_code, tax_rate, or is_active.
-- - Does NOT touch draft gel-moisturizer.
-- - Review before running manually in Supabase SQL Editor or via supabase db push.
-- - Verify the Ambient Bio Care khasra number printed on physical bottles before running:
--     hair-growth-oil-label-768.webp reads:    C-53/3, kh. No. 6.1/12(4/10)
--     vita-c-face-wash-label-768.webp reads:   C-53/3, kh. No. 61/12(4/16)

BEGIN;

-- 1. Anti Pigmentation Lip Balm
UPDATE public.products
SET manufacturer_details = 'Trassally International Pvt. Ltd., B 35, Sector 57, Noida, G.B. Nagar, U.P 201301',
    marketed_by          = '93-c Shastri nagar, jammu, 180004',
    mfg_lic_no           = 'COS8UP2025000021',
    updated_at           = now()
WHERE slug = 'anti-pigmentation-lip-balm';

-- 2. Vita C Daily Glow Face Wash (no Mfg. Lic. No. printed on label)
UPDATE public.products
SET manufacturer_details = 'Ambient Bio Care, C-53/3, kh. No. 61/12(4/16), Naresh Park Industrial Area, Nangloi, Delhi - 110041',
    marketed_by          = 'DR RIA''S, 93-c Shastri nagar, jammu, 180004',
    mfg_lic_no           = NULL,
    updated_at           = now()
WHERE slug = 'vita-c-daily-glow-face-wash';

-- 3. Hair Growth Oil
UPDATE public.products
SET manufacturer_details = 'Ambient Bio Care, C-53/3, kh. No. 6.1/12(4/10), Naresh Park Industrial Area, Nangloi, Delhi - 110041',
    marketed_by          = 'DR RIA''S, 93-c Shastri nagar, jammu, 180004',
    mfg_lic_no           = 'SW(0660)/23/CM/590',
    updated_at           = now()
WHERE slug = 'hair-growth-oil';

-- 4. Hydroboost Face Moisturizer
UPDATE public.products
SET manufacturer_details = 'Vancom Solutions, 543-B, FF, Pace City-II, Sector 37, Gurgaon, Haryana-122004',
    marketed_by          = 'RIAUPPAL, 93-C Uppal Niwas, Shastri Nagar, Jammu-180004',
    mfg_lic_no           = 'COSBHR2025000003',
    updated_at           = now()
WHERE slug = 'hydroboost-face-moisturizer';

-- 5. SPF-50 PA+++ Sunscreen (credentials + badge -> "SPF 50 PA+++")
UPDATE public.products
SET manufacturer_details = 'Vancom Solutions, 543-B, FF, Pace City-II, Sector 37, Gurgaon, Haryana-122004',
    marketed_by          = 'RIAUPPAL, 93-C Uppal Niwas, Shastri Nagar, Jammu-180004',
    mfg_lic_no           = 'COSBHR2025000003',
    badge                = 'SPF 50 PA+++',
    badges               = '["Broad Spectrum UVA/UVB","SPF 50 PA+++","Non-Greasy Shield"]'::jsonb,
    updated_at           = now()
WHERE slug = 'spf50-sunscreen';

COMMIT;
