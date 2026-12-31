'use client';

import { useEffect, useRef } from 'react';
import { useCartStore } from '@/lib/cart';
import Link from 'next/link';
import Image from 'next/image';

export default function CartDrawer() {
  const {
    isOpen,
    closeCart,
    items,
    updateQuantity,
    removeItem,
    total,
    restoreMessage,
    setRestoreMessage,
    droppedNotice,
    setDroppedNotice,
    lastAddedSlug,
    lastAddedToken,
  } = useCartStore();

  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const lastAnimatedTokenRef = useRef<number>(0);

  // Close drawer with Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeCart();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeCart]);

  // Subtle arrival confirmation on the newly added item row (GPU-only WAAPI)
  useEffect(() => {
    if (!isOpen || !lastAddedSlug || lastAddedToken === 0) return;
    if (lastAddedToken === lastAnimatedTokenRef.current) return;
    lastAnimatedTokenRef.current = lastAddedToken;

    const el = itemRefs.current.get(lastAddedSlug);
    if (!el) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) return;

    el.animate(
      [
        { opacity: 0.72, transform: 'translateY(8px) scale(0.98)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ],
      {
        duration: 280,
        delay: 90,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
        fill: 'backwards',
      }
    );
  }, [isOpen, lastAddedSlug, lastAddedToken, items.length]);

  const cartTotal = total();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-hidden={!isOpen}
      aria-label="Shopping Cart"
      data-open={isOpen ? 'true' : 'false'}
      inert={!isOpen}
      className="cart-drawer-shell fixed inset-0 z-50 overflow-hidden"
    >
      {/* Backdrop */}
      <div
        className="cart-drawer-backdrop absolute inset-0 bg-black/40 backdrop-blur-xs"
        onClick={closeCart}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="cart-drawer-panel w-screen max-w-md bg-[#FBF6EE] shadow-2xl flex flex-col border-l border-[#E8E0D5]">
          {/* Header */}
          <div className="p-5 border-b border-[#E8E0D5] flex items-center justify-between bg-[#FDFBF7]">
            <h2 className="font-serif text-xl font-bold text-[#5C3D1E]">
              Your Cart ({items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
            <button
              type="button"
              onClick={closeCart}
              aria-label="Close cart drawer"
              className="btn-press p-2 rounded-lg text-[#5C3D1E] hover:bg-[#F3EBDD] focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Cart Restored Banner */}
          {restoreMessage && (
            <div
              role="status"
              className="px-5 py-2.5 bg-[#EDF6EE] border-b border-[#C5E5C9] text-xs font-semibold text-[#3A7D44] flex items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <span>&#10003;</span>
                <span>{restoreMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setRestoreMessage(null)}
                aria-label="Dismiss message"
                className="text-[#3A7D44] hover:text-[#2D6A4F] ml-2 text-sm font-bold"
              >
                &times;
              </button>
            </div>
          )}

          {/* Dropped Obsolete Item Notice */}
          {droppedNotice && (
            <div
              role="alert"
              className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center justify-between"
            >
              <span>{droppedNotice}</span>
              <button
                type="button"
                onClick={() => setDroppedNotice(null)}
                aria-label="Dismiss notice"
                className="text-amber-800 hover:text-amber-900 ml-2 text-sm font-bold"
              >
                &times;
              </button>
            </div>
          )}

          {/* Items List */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {items.length === 0 ? (
              <div className="text-center py-16 space-y-4">
                <p className="text-[#6B6B6B]">Your cart is currently empty.</p>
                <button
                  type="button"
                  onClick={closeCart}
                  className="btn-press px-6 py-2.5 rounded-lg bg-[#5C3D1E] text-white text-sm font-medium hover:bg-[#7A532B]"
                >
                  Start Shopping
                </button>
              </div>
            ) : (
              items.map(({ product, quantity }) => (
                <div
                  key={product.slug}
                  ref={(node) => {
                    if (node) {
                      itemRefs.current.set(product.slug, node);
                    } else {
                      itemRefs.current.delete(product.slug);
                    }
                  }}
                  className={`flex gap-4 p-3 bg-white rounded-xl border shadow-xs transition-[border-color] duration-200 ${
                    lastAddedSlug === product.slug ? 'border-[#C9952A]' : 'border-[#E8E0D5]'
                  }`}
                >
                  <div className="relative w-20 h-20 shrink-0 bg-[#FDFBF7] rounded-lg overflow-hidden border border-[#E8E0D5]">
                    <Image
                      src={product.images[0]?.src || '/images/lip-balm-jar-480.webp'}
                      alt={product.images[0]?.alt || product.name}
                      fill
                      sizes="80px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-medium text-[#1A1A1A] truncate">{product.name}</h3>
                      {product.size && <p className="text-xs text-[#6B6B6B]">{product.size}</p>}
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <div className="flex items-center border border-[#E8E0D5] rounded-lg bg-[#FDFBF7]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(product.slug, quantity - 1)}
                          aria-label={`Decrease quantity of ${product.name}`}
                          className="px-2 py-0.5 text-xs font-bold text-[#5C3D1E] hover:bg-[#F3EBDD]"
                        >
                          -
                        </button>
                        <span className="px-2 text-xs font-semibold tabular-nums">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(product.slug, quantity + 1)}
                          aria-label={`Increase quantity of ${product.name}`}
                          className="px-2 py-0.5 text-xs font-bold text-[#5C3D1E] hover:bg-[#F3EBDD]"
                        >
                          +
                        </button>
                      </div>
                      <span className="text-sm font-semibold text-[#5C3D1E] tabular-nums">
                        ₹{(product.price * quantity).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(product.slug)}
                    aria-label={`Remove ${product.name} from cart`}
                    className="text-[#6B6B6B] hover:text-red-600 p-1 self-start"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          {items.length > 0 && (
            <div className="p-5 border-t border-[#E8E0D5] bg-[#FDFBF7] space-y-3 pb-safe">
              <div className="flex justify-between text-base font-semibold text-[#1A1A1A]">
                <span>Subtotal</span>
                <span className="text-[#5C3D1E] tabular-nums">₹{cartTotal.toLocaleString('en-IN')}</span>
              </div>
              <p className="text-xs text-[#6B6B6B]">Taxes &amp; shipping calculated at checkout.</p>
              <div className="flex flex-col gap-2">
                <Link
                  href="/checkout"
                  onClick={closeCart}
                  className="btn-press w-full py-3 rounded-xl bg-[#C9952A] text-white text-sm font-semibold text-center hover:bg-[#B28221] shadow-md"
                >
                  Proceed to Checkout
                </Link>
                <a
                  href={`https://wa.me/919469088317?text=${encodeURIComponent(
                    `Hello Dr Ria's! I'd like to place an order for:\n` +
                      items.map((i) => `• ${i.product.name}${i.product.size ? ` (${i.product.size})` : ''} x${i.quantity} = ₹${i.product.price * i.quantity}`).join('\n') +
                      `\nTotal: ₹${cartTotal}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-press w-full py-2.5 rounded-xl border border-[#3A7D44] bg-[#EDF6EE] text-[#3A7D44] text-xs font-semibold text-center hover:bg-[#DDF0DF]"
                >
                  Order via WhatsApp
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
