'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Product } from '@/data/products';
import { useCartStore } from '@/lib/cart';
import StarRatingDisplay from '@/components/product/StarRatingDisplay';

interface ProductCardProps {
  product: Product;
  priority?: boolean;
  eager?: boolean;
}

export default function ProductCard({
  product,
  priority = false,
  eager = false,
}: ProductCardProps) {
  const addItem = useCartStore((state) => state.addItem);
  const [justAdded, setJustAdded] = useState(false);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    };
  }, []);
  // Always use the clean lifestyle/packshot image (images[0]) for cards
  const cardImg = product.images[0];
  const isEager = priority || eager;
  const reviewsCount = product.reviewsCount ?? 0;
  const hasReviews =
    reviewsCount > 0 &&
    typeof product.rating === 'number' &&
    Number.isFinite(product.rating) &&
    product.rating > 0;
  const formattedRating = hasReviews ? product.rating!.toFixed(1) : null;

  return (
    <article className="group relative flex flex-col bg-white rounded-xl border border-[#E8E0D5] hover:border-[#C9B9A3] transition-colors duration-200">
      {/* Image Container with explicit aspect ratio */}
      <Link
        href={`/products/${product.slug}`}
        className="relative block w-full aspect-square bg-[#FDFBF7] overflow-hidden rounded-t-xl"
        aria-label={`View details for ${product.name}`}
      >
        <picture className="block w-full h-full">
          {cardImg.avifSrcSet && (
            <source
              type="image/avif"
              srcSet={cardImg.avifSrcSet}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          )}
          {cardImg.webpSrcSet && (
            <source
              type="image/webp"
              srcSet={cardImg.webpSrcSet}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          )}
          <img
            src={cardImg.src}
            alt={cardImg.alt}
            width={cardImg.width || 768}
            height={cardImg.height || 768}
            loading={isEager ? 'eager' : 'lazy'}
            decoding="async"
            style={
              cardImg.blurDataURL
                ? {
                  backgroundImage: `url("${cardImg.blurDataURL}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
                : undefined
            }
            className="w-full h-full object-cover object-center transition-transform duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.03]"
          />
        </picture>
      </Link>

      {/* Product Content */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-[#6B6B6B]">
            <span>{product.categoryLabel}</span>
            {product.size && <span className="tabular-nums">{product.size}</span>}
          </div>
          <h3 className="mt-1 font-serif text-lg font-bold text-[#1A1A1A] group-hover:text-[#5C3D1E] transition-colors leading-snug">
            <Link href={`/products/${product.slug}`}>
              <span aria-hidden="true" className="absolute inset-x-0 top-0 bottom-16" />
              {product.name}
            </Link>
          </h3>
          <p className="mt-1 text-xs text-[#6B6B6B] line-clamp-1">{product.tagline}</p>
          <div className="mt-2 min-h-[20px] flex items-center">
            {hasReviews ? (
              <Link
                href={`/products/${product.slug}#reviews`}
                className="relative z-10 inline-flex items-center gap-1.5 py-0.5 rounded text-xs text-[#5C3D1E] hover:underline focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                aria-label={`Rated ${formattedRating} out of 5 stars from ${reviewsCount} ${reviewsCount === 1 ? 'review' : 'reviews'} for ${product.name}. View reviews.`}
              >
                <span aria-hidden="true" className="inline-flex items-center">
                  <StarRatingDisplay rating={product.rating!} size="sm" />
                </span>
                <span className="font-semibold text-[#1A1A1A] tabular-nums">{formattedRating}</span>
                <span className="text-[#6B6B6B] tabular-nums">
                  ({reviewsCount.toLocaleString('en-IN')} {reviewsCount === 1 ? 'review' : 'reviews'})
                </span>
              </Link>
            ) : (
              <Link
                href={`/products/${product.slug}#reviews`}
                className="relative z-10 inline-flex items-center py-0.5 rounded text-xs text-[#6B6B6B] hover:text-[#5C3D1E] hover:underline focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
                aria-label={`No reviews yet for ${product.name}. View or write a review.`}
              >
                No reviews yet
              </Link>
            )}
          </div>
        </div>

        <div className="pt-3 flex items-center justify-between border-t border-[#F3EBDD]">
          <div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="font-semibold text-base sm:text-lg text-[#3E2914]">
                ₹{product.price.toLocaleString('en-IN')}
              </span>
              {product.mrp && product.mrp > product.price && (
                <>
                  <span className="text-xs line-through text-[#6B6B6B]/80">
                    ₹{product.mrp.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] font-semibold text-[#7A532B]">
                    {product.discountPercentage || Math.round(((product.mrp - product.price) / product.mrp) * 100)}% off
                  </span>
                </>
              )}
            </div>
          </div>

          {product.inStock && (product.stockQuantity === undefined || product.stockQuantity > 0) && product.isActive !== false ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                addItem(product, 1);
                setJustAdded(true);
                if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
                addedTimerRef.current = setTimeout(() => setJustAdded(false), 1100);
              }}
              className={`btn-press relative z-10 inline-flex items-center justify-center gap-1 px-4 py-2 rounded-lg text-xs font-semibold text-[#FBF6EE] focus:outline-none focus:ring-2 focus:ring-[#5C3D1E] cursor-pointer min-w-[96px] ${
                justAdded ? 'bg-[#3A7D44] hover:bg-[#3A7D44]' : 'bg-[#5C3D1E] hover:bg-[#3E2914]'
              }`}
              aria-label={justAdded ? `${product.name} added to cart` : `Add ${product.name} to cart`}
            >
              {justAdded ? (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Added</span>
                </>
              ) : (
                'Add to Cart'
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="relative z-10 inline-flex items-center justify-center px-3 py-2 rounded-xl text-xs font-semibold bg-[#E8E0D5] text-[#6B6B6B] cursor-not-allowed shadow-none"
              aria-label={`${product.name} is sold out`}
            >
              Sold Out
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
