import Link from 'next/link';

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-[#F3EBDD]/60 py-16 sm:py-24 lg:py-28 border-b border-[#E8E0D5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Text Content */}
          <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EBF3F8] text-[#244E6E] text-xs font-semibold tracking-wide border border-[#C5DCEB]">
              <span className="w-2 h-2 rounded-full bg-[#244E6E] animate-pulse" />
              <span>Made in India</span>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#3E2914] leading-[1.15]">
              Skincare &amp; haircare, made with care in India
            </h1>

            <p className="max-w-2xl mx-auto lg:mx-0 text-base sm:text-lg text-[#5C3D1E]/90 leading-relaxed font-normal">
              Thoughtfully formulated with natural actives and verified ingredients for daily care.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
              <Link
                href="/shop"
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-[#5C3D1E] text-white text-sm font-semibold hover:bg-[#C9952A] shadow-md hover:shadow-lg transition-all text-center focus:outline-none focus:ring-2 focus:ring-[#5C3D1E]"
              >
                Shop All Formulations
              </Link>
              <Link
                href="/about"
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl border border-[#5C3D1E] text-[#5C3D1E] text-sm font-semibold hover:bg-[#F3EBDD] transition-colors text-center"
              >
                Our Philosophy
              </Link>
            </div>

            {/* Quick credentials */}
            <div className="pt-6 border-t border-[#E8E0D5]/80 flex flex-wrap items-center justify-center lg:justify-start gap-6 text-xs text-[#7A532B] font-medium">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#3A7D44]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>Made in India</span>
              </div>
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#3A7D44]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>Ingredient lists on every product</span>
              </div>
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-[#3A7D44]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>Patch-test guidance</span>
              </div>
            </div>
          </div>

          {/* Hero Image — Sole priority loaded image per performance targets */}
          <div className="lg:col-span-5 relative">
            <div className="relative mx-auto max-w-sm sm:max-w-md lg:max-w-[460px] aspect-[1290/1602] rounded-3xl overflow-hidden shadow-2xl border-4 border-white/80 bg-[#FBF6EE]">
              <picture className="block w-full h-full">
                <source
                  type="image/avif"
                  srcSet="/images/dr-rias-collection-hero-480.avif 480w, /images/dr-rias-collection-hero-768.avif 768w, /images/dr-rias-collection-hero-1200.avif 1200w"
                  sizes="(max-width: 640px) 92vw, (max-width: 1024px) 448px, 460px"
                />
                <source
                  type="image/webp"
                  srcSet="/images/dr-rias-collection-hero-480.webp 480w, /images/dr-rias-collection-hero-768.webp 768w, /images/dr-rias-collection-hero-1200.webp 1200w"
                  sizes="(max-width: 640px) 92vw, (max-width: 1024px) 448px, 460px"
                />
                <img
                  src="/images/dr-rias-collection-hero-768.webp"
                  alt="Dr Ria's Honest Luxury Skincare Collection displayed on marble pedestals beside a brass vase"
                  width={768}
                  height={954}
                  fetchPriority="high"
                  loading="eager"
                  decoding="async"
                  style={{
                    backgroundImage:
                      'url("data:image/webp;base64,UklGRuAAAABXRUJQVlA4INQAAAAwBQCdASoUABkAPtFWpE2oJCMiMBgIAQAaCWIAuwGMElWQqgSbchyhlYT4dYCLlVkgAAD+1Q9/pWvLeqN4P+b89SzNFf74v6rxP4sOTxFnZVPbpix3lAZuyMMm+cj/IAx/VCGb6LAUKx6EqPXe6krGRTY3Z32rcUdlOfkSp1vLQhInukXGCjEsuU2u/CD6Gbbcbd2I9Y7qSunC8P6zug67Z47PlqJncwKph46+0BLDgRYX9xE41O+nMY8sY21dOw2t1Dw4VlrmN8Ne4RopNylMUiAAAA==")',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                  className="w-full h-full object-cover object-center"
                />
              </picture>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
