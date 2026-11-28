import React, { useRef, useState } from 'react';

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * Signature Architectural Card:
 * - Deep obsidian-teal surface with crisp 1px emerald hairline
 * - Luminous top specular highlight
 * - GPU-composited pointer-tracking radial spotlight (zero layout thrash)
 */
export const TiltCard: React.FC<TiltCardProps> = ({
  children,
  className = '',
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 0, active: false });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setSpotlight({ x, y, active: true });
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setSpotlight((prev) => ({ ...prev, active: false }))}
      className={`rounded-2xl bg-[#071117]/88 backdrop-blur-xl border border-[#00F5B8]/18 shadow-[0_16px_48px_rgba(0,0,0,0.65)] relative overflow-hidden transition-colors duration-300 hover:border-[#00F5B8]/35 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-[#00F5B8]/50 before:to-transparent ${className}`}
    >
      {/* Signature Pointer Spotlight Layer (GPU opacity only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500 hidden md:block"
        style={{
          opacity: spotlight.active ? 1 : 0,
          background: `radial-gradient(520px circle at ${spotlight.x}% ${spotlight.y}%, rgba(0, 245, 184, 0.075), transparent 65%)`,
        }}
      />
      {children}
    </div>
  );
};
