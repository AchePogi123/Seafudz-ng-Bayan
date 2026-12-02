import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ProductImage } from './ProductImage';

/** A dish on the hero platter, with the standing that earned it its place there. */
export interface HeroDish {
  id: string;
  name: string;
  image: string;
  bundledImage?: string;
  price: number;
  category: string;
  /** Standing across the whole food menu — 1 is the bestseller. */
  rank: number;
  /** Separate orders this dish has appeared in. Zero means it has not sold yet. */
  orderCount: number;
}

interface Platter3DCardProps {
  /** Ranked best-selling dishes, most-ordered first. The platter cycles through them. */
  dishes: HeroDish[];
  /** How long each dish holds the platter. */
  intervalMs?: number;
}

/**
 * The hero plate: the dishes guests order most often, one at a time.
 *
 * Which dish is on it is not a choice made here — it is whatever the order history put at the top
 * (see `useBestsellers`). The platter simply turns, pausing while somebody is looking at it, so the
 * badge on a dish is always one the dish earned.
 */
export const Platter3DCard: React.FC<Platter3DCardProps> = ({ dishes, intervalMs = 5000 }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0, rotateZ: 0 });
  const [isHovered, setIsHovered] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const total = dishes.length;
  // Clamped on read: the ranking is replaced once the order history lands, and a shorter list
  // would otherwise leave the index pointing past the end of it.
  const currentIndex = total === 0 ? 0 : Math.min(activeIndex, total - 1);
  const dish = dishes[currentIndex];

  // Mouse move 3D tilt calculations
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    // Smooth tilt angles (-14deg to +14deg)
    const rotateX = ((y - centerY) / centerY) * -14;
    const rotateY = ((x - centerX) / centerX) * 14;

    setTilt({ rotateX, rotateY, rotateZ: (x - centerX) * 0.02 });
  }, []);

  const handleMouseEnter = useCallback(() => {
    setIsHovered(true);
  }, []);

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false);
    setTilt({ rotateX: 0, rotateY: 0, rotateZ: 0 });
  }, []);

  // Turn the platter, and hold still while somebody is reading it.
  useEffect(() => {
    if (total <= 1 || isHovered) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [total, isHovered, intervalMs]);

  if (!dish) return null;

  // A dish only gets called a bestseller once the orders say so.
  const hasStanding = dish.orderCount > 0;
  const standingLabel = !hasStanding ? 'Our Pick' : dish.rank === 1 ? 'Bestseller' : 'Most Ordered';

  return (
    <div className="relative mx-auto max-w-lg select-none">
      {/* 3D Perspective Stage */}
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{ perspective: 1200 }}
        className="relative flex flex-col items-center justify-center pt-6 pb-16"
      >
        {/* The plate, square so a party tray and a solo portion are framed the same way */}
        <div
          style={{
            transform: `perspective(1200px) rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) rotateZ(${tilt.rotateZ}deg) scale3d(${isHovered ? 1.04 : 1}, ${isHovered ? 1.04 : 1}, 1)`,
            transformStyle: 'preserve-3d',
            transition: isHovered
              ? 'transform 0.08s ease-out'
              : 'transform 0.6s cubic-bezier(0.23, 1, 0.32, 1)'
          }}
          className="relative w-72 h-72 sm:w-96 sm:h-96"
        >
          <div
            style={{ transform: 'translateZ(10px)' }}
            className="absolute inset-0 overflow-hidden rounded-[28px] bg-slate-200 ring-1 ring-slate-900/10 shadow-[0_30px_64px_-26px_rgba(15,23,42,0.45)]"
          >
            {/* The photograph fills the frame, edge to edge. */}
            <ProductImage
              key={dish.id}
              src={dish.image}
              fallbackSrc={dish.bundledImage}
              alt={dish.name}
              className="sfz-platter-photo absolute inset-0 h-full w-full object-cover"
            />

            {/* How long this dish holds the plate before the next one takes it */}
            {total > 1 && (
              <div className="absolute inset-x-0 top-0 z-30 h-[3px] bg-slate-900/15">
                <div
                  key={dish.id}
                  data-paused={isHovered}
                  style={{ animationDuration: `${intervalMs}ms` }}
                  className="sfz-platter-timer h-full w-full bg-orange-500"
                />
              </div>
            )}
          </div>

          {/* The plate: what this dish is, and what it costs. */}
          <div
            style={{ transform: 'translateZ(60px)' }}
            className="absolute -bottom-9 left-1/2 w-[88%] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-[0_20px_38px_-18px_rgba(15,23,42,0.5)] pointer-events-none"
          >
            <div key={dish.id} className="sfz-platter-caption text-left">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-700">
                {standingLabel}
              </p>
              <div className="mt-1.5 flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-black tracking-[-0.01em] text-slate-900">
                  {dish.name}
                </p>
                <p className="shrink-0 text-base font-black text-slate-900 tabular-nums">
                  ₱{dish.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Platter3DCard;
