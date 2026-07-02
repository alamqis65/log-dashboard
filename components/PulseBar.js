'use client';

import { useEffect, useRef, useState } from 'react';

const BUCKET_MS = 2000; // one bar per 2s
const BUCKET_COUNT = 40;

/**
 * PulseBar keeps a rolling histogram of how many logs arrived per bucket and
 * renders it as a thin amber waveform - a heartbeat-monitor read on the
 * firehose rather than a decorative flourish.
 */
export default function PulseBar({ tick }) {
  const [buckets, setBuckets] = useState(() => new Array(BUCKET_COUNT).fill(0));
  const bucketsRef = useRef(buckets);
  bucketsRef.current = buckets;

  // Roll the window forward every BUCKET_MS regardless of traffic, so the
  // waveform keeps moving even during quiet periods.
  useEffect(() => {
    const id = setInterval(() => {
      setBuckets((prev) => [...prev.slice(1), 0]);
    }, BUCKET_MS);
    return () => clearInterval(id);
  }, []);

  // Bump the current (rightmost) bucket whenever a new log arrives.
  useEffect(() => {
    if (tick == null) return;
    setBuckets((prev) => {
      const next = [...prev];
      next[next.length - 1] += 1;
      return next;
    });
  }, [tick]);

  const max = Math.max(1, ...buckets);
  const w = 320;
  const h = 28;
  const barW = w / BUCKET_COUNT;

  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {buckets.map((v, i) => {
        const barH = Math.max(1.5, (v / max) * (h - 4));
        return (
          <rect
            key={i}
            x={i * barW + 1}
            y={h - barH}
            width={Math.max(1, barW - 1.5)}
            height={barH}
            rx={1}
            fill="var(--accent)"
            opacity={0.25 + 0.75 * (i / BUCKET_COUNT)}
          />
        );
      })}
    </svg>
  );
}
