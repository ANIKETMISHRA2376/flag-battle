import { useRef, useEffect } from 'react';
import { getFlagImageUrl } from '../flags';

export default function WinnersBoard({ winners }) {
  // Sort by wins descending — show ALL winners
  const sorted = Object.entries(winners)
    .sort((a, b) => b[1] - a[1]);

  const containerRef = useRef(null);
  const contentRef = useRef(null);
  const rafRef = useRef(null);
  const offsetRef = useRef(0);
  const dirRef = useRef(1); // 1 = down, -1 = up
  const pauseUntilRef = useRef(0);

  useEffect(() => {
    if (sorted.length <= 4) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      offsetRef.current = 0;
      if (contentRef.current) contentRef.current.style.transform = 'translateY(0px)';
      return;
    }

    const SCROLL_SPEED = 0.5; // px per frame
    const PAUSE_MS = 1500;
    dirRef.current = 1;
    pauseUntilRef.current = 0;
    offsetRef.current = 0;

    function tick() {
      const container = containerRef.current;
      const content = contentRef.current;
      if (!container || !content) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const now = performance.now();
      if (now < pauseUntilRef.current) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const maxOffset = content.offsetHeight - container.clientHeight;
      if (maxOffset <= 0) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      offsetRef.current += SCROLL_SPEED * dirRef.current;

      if (offsetRef.current >= maxOffset) {
        offsetRef.current = maxOffset;
        dirRef.current = -1;
        pauseUntilRef.current = now + PAUSE_MS;
      } else if (offsetRef.current <= 0) {
        offsetRef.current = 0;
        dirRef.current = 1;
        pauseUntilRef.current = now + PAUSE_MS;
      }

      content.style.transform = `translateY(${-offsetRef.current}px)`;
      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [sorted.length]);

  return (
    <div
      className="relative overflow-hidden bg-gradient-to-b from-white/70 to-white/30 backdrop-blur-md border border-white/60 rounded-2xl"
      style={{
        boxShadow:
          'inset 0px 2px 3px rgba(255,255,255,1), inset 0px -2px 4px rgba(0,0,0,0.2), 0 10px 15px rgba(0,0,0,0.1)',
        minWidth: '38%',
        maxWidth: '55%',
      }}
    >
      {/* Header */}
      <div
        className="text-center py-1 text-sm font-bold tracking-wide text-slate-800"
        style={{
          borderBottom: '1px solid rgba(255,255,255,0.5)',
          fontFamily: 'Inter, sans-serif',
          letterSpacing: '0.12em',
          fontSize: '10px',
        }}
      >
        TOP WINNERS
      </div>

      {/* Rows */}
      <div ref={containerRef} className="px-2 py-1" style={{ minHeight: '80px', maxHeight: '110px', overflow: 'hidden' }}>
        <div ref={contentRef}>
        {sorted.length === 0 && (
          <div
            className="text-center text-xs py-3"
            style={{ color: '#8a9aaa', fontFamily: 'Inter, sans-serif' }}
          >
            No winners yet
          </div>
        )}
        {sorted.map(([code, count]) => (
          <div
            key={code}
            className="flex items-center justify-between py-0.5"
            style={{ gap: '6px' }}
          >
            <div className="flex items-center" style={{ gap: '6px' }}>
              <img
                src={getFlagImageUrl(code)}
                alt={code}
                className="rounded-sm"
                style={{
                  width: '22px',
                  height: '15px',
                  objectFit: 'cover',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
                }}
              />
              <span
                style={{
                  fontFamily: 'Inter, sans-serif',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#2a3a4a',
                }}
              >
                {code}
              </span>
            </div>
            <span
              style={{
                fontFamily: 'Inter, sans-serif',
                fontSize: '12px',
                fontWeight: 500,
                color: '#7a8a9a',
              }}
            >
              {count}x
            </span>
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}
