import React from 'react';

/**
 * Pure GPU-composited atmospheric emerald aurora & subtle dot-grid backdrop.
 * Zero JS animation loop overhead, print:hidden, and respects prefers-reduced-motion.
 */
export const CosmicAuroraCanvas: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#03070A] print:hidden"
    >
      {/* Primary top-center emerald aurora */}
      <div
        className="absolute -top-[28%] left-1/2 -translate-x-1/2 w-[1200px] h-[680px] rounded-full opacity-80 aurora-drift-1"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0, 245, 184, 0.16) 0%, rgba(0, 180, 145, 0.07) 42%, rgba(3, 7, 10, 0) 72%)',
        }}
      />

      {/* Secondary lower-left deep teal nebula */}
      <div
        className="absolute -bottom-[25%] -left-[12%] w-[900px] h-[620px] rounded-full opacity-75 aurora-drift-2"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(14, 116, 144, 0.16) 0%, rgba(0, 245, 184, 0.05) 45%, rgba(3, 7, 10, 0) 72%)',
        }}
      />

      {/* Tertiary right-side subtle emerald accent */}
      <div
        className="absolute top-[28%] -right-[14%] w-[760px] h-[560px] rounded-full opacity-70 aurora-drift-1"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0, 196, 159, 0.12) 0%, rgba(3, 7, 10, 0) 70%)',
        }}
      />

      {/* Subtle architectural dot-grid */}
      <div
        className="absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage: 'radial-gradient(rgba(148, 172, 181, 0.35) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          maskImage: 'radial-gradient(ellipse at 50% 35%, black 30%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 35%, black 30%, transparent 80%)',
        }}
      />
    </div>
  );
};
