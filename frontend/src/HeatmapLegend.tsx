import { useEffect, useRef } from 'react';
import { valueToColor } from './flatnessUtils';
import type { AnalysisSettings } from './flatnessUtils';

interface HeatmapLegendProps {
  minVal: number;
  maxVal: number;
  settings: AnalysisSettings;
}

function formatValue(val: number, analysis: string): string {
  if (analysis === 'relative' || analysis === 'neighbor' || analysis === 'gradient') {
    const abs = Math.abs(val);
    const whole = Math.floor(abs);
    const frac = abs - whole;
    const sixteenths = Math.round(frac * 16);
    const sign = val < 0 ? '-' : val > 0 ? '+' : '';
    if (sixteenths === 0) return `${sign}${whole}"`;
    if (sixteenths === 16) return `${sign}${whole + 1}"`;
    const g = gcd(sixteenths, 16);
    return `${sign}${whole > 0 ? whole + ' ' : ''}${sixteenths / g}/${16 / g}"`;
  }
  const wholeIn = Math.floor(val);
  const frac = val - wholeIn;
  const sixteenths = Math.round(frac * 16);
  if (sixteenths === 0) return `${wholeIn}"`;
  if (sixteenths === 16) return `${wholeIn + 1}"`;
  const g = gcd(sixteenths, 16);
  if (wholeIn === 0) return `${sixteenths / g}/${16 / g}"`;
  return `${wholeIn} ${sixteenths / g}/${16 / g}"`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function actionLabel(analysis: string, end: 'low' | 'high'): { text: string; color: string } {
  if (analysis === 'raw') {
    return end === 'low'
      ? { text: '▼ Plane (remove wood)', color: '#5ba3e6' }
      : { text: '▲ Shim (add wood)', color: '#e05555' };
  }
  if (analysis === 'relative') {
    return end === 'low'
      ? { text: '▼ Below ref — Shim', color: '#2196f3' }
      : { text: '▲ Above ref — Plane', color: '#ef4444' };
  }
  if (analysis === 'shimplane') {
    return end === 'low'
      ? { text: '▼ Below ref — Shim', color: '#2196f3' }
      : { text: '▲ Above ref — Plane', color: '#ef4444' };
  }
  if (analysis === 'neighbor') {
    return end === 'low'
      ? { text: '● Flat (uniform)', color: '#5ba3e6' }
      : { text: '● Uneven (variable)', color: '#e05555' };
  }
  return end === 'low'
    ? { text: '● Gentle slope', color: '#5ba3e6' }
    : { text: '● Steep slope', color: '#e05555' };
}

function HeatmapLegend({ minVal, maxVal, settings }: HeatmapLegendProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const steps = 200;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const val = minVal + t * (maxVal - minVal);
      const [r, g, b] = valueToColor(
        val,
        minVal,
        maxVal,
        settings.analysis,
        settings.toleranceInches
      );
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      const x = (i / steps) * w;
      const barW = w / steps + 1;
      ctx.fillRect(x, 0, barW, h);
    }
  }, [minVal, maxVal, settings.analysis, settings.toleranceInches]);

  const low = actionLabel(settings.analysis, 'low');
  const high = actionLabel(settings.analysis, 'high');

  return (
    <div style={{ marginTop: 12, padding: '8px 4px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: '0.7rem', color: low.color, fontWeight: 600 }}>{low.text}</span>
        <span style={{ fontSize: '0.7rem', color: high.color, fontWeight: 600 }}>{high.text}</span>
      </div>
      <canvas
        ref={canvasRef}
        width={300}
        height={16}
        style={{ width: '100%', height: 16, borderRadius: 3, display: 'block' }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
        <span style={{ fontSize: '0.65rem', color: '#aaa' }}>
          {formatValue(minVal, settings.analysis)}
        </span>
        <span style={{ fontSize: '0.65rem', color: '#aaa' }}>
          {formatValue(maxVal, settings.analysis)}
        </span>
      </div>
    </div>
  );
}

export default HeatmapLegend;
