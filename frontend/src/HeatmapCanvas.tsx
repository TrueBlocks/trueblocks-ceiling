import { useRef, useEffect, useCallback } from 'react';
import {
  buildGrid,
  getAllValues,
  applyAnalysis,
  interpolateAt,
  valueToColor,
  generateContourPaths,
  computeWaypoints,
  computeTiltArrow,
} from './flatnessUtils';
import type { AnalysisSettings } from './flatnessUtils';

interface HeatmapCanvasProps {
  perpStations: number[];
  paraStations: number[];
  measurements: Record<string, string>;
  settings: AnalysisSettings;
  width: number;
  height: number;
}

const PADDING = 40;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function formatFraction(val: number): string {
  const wholeIn = Math.floor(val);
  const frac = val - wholeIn;
  const sixteenths = Math.round(frac * 16);
  if (sixteenths === 0) return `${wholeIn}"`;
  if (sixteenths === 16) return `${wholeIn + 1}"`;
  const g = gcd(sixteenths, 16);
  if (wholeIn === 0) return `${sixteenths / g}/${16 / g}"`;
  return `${wholeIn} ${sixteenths / g}/${16 / g}"`;
}

function formatSignedFraction(val: number): string {
  const sign = val < 0 ? '-' : val > 0 ? '+' : '';
  const abs = Math.abs(val);
  const wholeIn = Math.floor(abs);
  const frac = abs - wholeIn;
  const sixteenths = Math.round(frac * 16);
  if (sixteenths === 0) return `${sign}${wholeIn}"`;
  if (sixteenths === 16) return `${sign}${wholeIn + 1}"`;
  const g = gcd(sixteenths, 16);
  if (wholeIn === 0) return `${sign}${sixteenths / g}/${16 / g}"`;
  return `${sign}${wholeIn} ${sixteenths / g}/${16 / g}"`;
}

function HeatmapCanvas({
  perpStations,
  paraStations,
  measurements,
  settings,
  width,
  height,
}: HeatmapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!canvas || !overlay) return;
    if (perpStations.length < 2 || paraStations.length < 2) return;

    const ctx = canvas.getContext('2d');
    const octx = overlay.getContext('2d');
    if (!ctx || !octx) return;

    const rawGrid = buildGrid(perpStations, paraStations, measurements);
    const grid = applyAnalysis(rawGrid, settings);
    const allVals = getAllValues(grid);
    if (allVals.length === 0) {
      ctx.clearRect(0, 0, width, height);
      octx.clearRect(0, 0, width, height);
      return;
    }

    const minVal = Math.min(...allVals);
    const maxVal = Math.max(...allVals);

    const perpMin = perpStations[0];
    const perpMax = perpStations[perpStations.length - 1];
    const paraMin = paraStations[0];
    const paraMax = paraStations[paraStations.length - 1];

    const dataW = perpMax - perpMin || 1;
    const dataH = paraMax - paraMin || 1;

    const drawW = width - PADDING * 2;
    const drawH = height - PADDING * 2;

    const scaleX = drawW / dataW;
    const scaleY = drawH / dataH;
    const scale = Math.min(scaleX, scaleY);

    const actualW = dataW * scale;
    const actualH = dataH * scale;
    const offsetX = (width - actualW) / 2;
    const offsetY = (height - actualH) / 2;

    const toCanvasX = (perpInches: number) => offsetX + (perpInches - perpMin) * scale;
    const toCanvasY = (paraInches: number) => offsetY + actualH - (paraInches - paraMin) * scale;

    ctx.clearRect(0, 0, width, height);

    if (settings.interpolation === 'none') {
      for (let pi = 0; pi < perpStations.length; pi++) {
        for (let qi = 0; qi < paraStations.length; qi++) {
          const v = grid.values[pi][qi];
          if (v === null) continue;

          const x0 = pi === 0 ? perpStations[0] : (perpStations[pi - 1] + perpStations[pi]) / 2;
          const x1 =
            pi === perpStations.length - 1
              ? perpStations[pi]
              : (perpStations[pi] + perpStations[pi + 1]) / 2;
          const y0 = qi === 0 ? paraStations[0] : (paraStations[qi - 1] + paraStations[qi]) / 2;
          const y1 =
            qi === paraStations.length - 1
              ? paraStations[qi]
              : (paraStations[qi] + paraStations[qi + 1]) / 2;

          const cx0 = toCanvasX(x0);
          const cy0 = toCanvasY(y1);
          const cx1 = toCanvasX(x1);
          const cy1 = toCanvasY(y0);

          const [r, g, b] = valueToColor(
            v,
            minVal,
            maxVal,
            settings.analysis,
            settings.toleranceInches
          );
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.85)`;
          ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
        }
      }
    } else {
      const pixelStep = 3;
      for (let px = 0; px < Math.ceil(actualW); px += pixelStep) {
        for (let py = 0; py < Math.ceil(actualH); py += pixelStep) {
          const perpInches = perpMin + px / scale;
          const paraInches = paraMax - py / scale;

          const val = interpolateAt(grid, perpInches, paraInches, settings.interpolation);
          if (val === null) continue;

          const [r, g, b] = valueToColor(
            val,
            minVal,
            maxVal,
            settings.analysis,
            settings.toleranceInches
          );
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.85)`;
          ctx.fillRect(offsetX + px, offsetY + py, pixelStep, pixelStep);
        }
      }
    }

    octx.clearRect(0, 0, width, height);

    if (settings.showContours) {
      const contours = generateContourPaths(grid, settings, width, height, toCanvasX, toCanvasY);
      octx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      octx.lineWidth = 1;
      for (const { paths } of contours) {
        for (const pathStr of paths) {
          const path = new Path2D(pathStr);
          octx.stroke(path);
        }
      }
    }

    for (let pi = 0; pi < perpStations.length; pi++) {
      for (let qi = 0; qi < paraStations.length; qi++) {
        const v = grid.values[pi][qi];
        const cx = toCanvasX(perpStations[pi]);
        const cy = toCanvasY(paraStations[qi]);

        octx.beginPath();
        octx.arc(cx, cy, 4, 0, Math.PI * 2);
        octx.fillStyle = v !== null ? '#fff' : 'rgba(255,255,255,0.3)';
        octx.fill();
        octx.strokeStyle = '#000';
        octx.lineWidth = 1;
        octx.stroke();

        if (v !== null) {
          const label = settings.analysis === 'raw' ? formatFraction(v) : formatSignedFraction(v);
          octx.font = '10px monospace';
          octx.textAlign = 'center';
          octx.textBaseline = 'bottom';

          const textW = octx.measureText(label).width;
          octx.fillStyle = 'rgba(0, 0, 0, 0.7)';
          octx.fillRect(cx - textW / 2 - 2, cy - 18, textW + 4, 14);

          octx.fillStyle = '#fff';
          octx.fillText(label, cx, cy - 6);
        }
      }
    }

    const barX = width - 30;
    const barY = offsetY;
    const barH = actualH;
    const barW = 14;

    for (let i = 0; i < barH; i++) {
      const t = i / barH;
      const val = maxVal - t * (maxVal - minVal);
      const [r, g, b] = valueToColor(
        val,
        minVal,
        maxVal,
        settings.analysis,
        settings.toleranceInches
      );
      octx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      octx.fillRect(barX, barY + i, barW, 1);
    }

    octx.strokeStyle = 'rgba(255,255,255,0.3)';
    octx.lineWidth = 1;
    octx.strokeRect(barX, barY, barW, barH);

    octx.font = '9px monospace';
    octx.fillStyle = '#ccc';
    octx.textAlign = 'left';

    const formatVal = (v: number) => {
      if (settings.analysis === 'raw') return formatFraction(v);
      return formatSignedFraction(v);
    };

    octx.textBaseline = 'top';
    octx.fillText(formatVal(maxVal), barX + barW + 3, barY);
    octx.textBaseline = 'bottom';
    octx.fillText(formatVal(minVal), barX + barW + 3, barY + barH);

    if (settings.analysis === 'neighbor' || settings.analysis === 'gradient') {
      const tolY = barY + barH * (1 - settings.toleranceInches / (maxVal - minVal + 0.001));
      if (tolY > barY && tolY < barY + barH) {
        octx.beginPath();
        octx.moveTo(barX - 3, tolY);
        octx.lineTo(barX + barW + 3, tolY);
        octx.strokeStyle = '#fff';
        octx.lineWidth = 1.5;
        octx.setLineDash([3, 2]);
        octx.stroke();
        octx.setLineDash([]);
        octx.textBaseline = 'middle';
        octx.fillText('tol', barX + barW + 3, tolY);
      }
    }

    if (settings.showWaypoints) {
      const waypoints = computeWaypoints(rawGrid);
      for (const wp of waypoints) {
        const wx = toCanvasX(wp.perpInches);
        const wy = toCanvasY(wp.paraInches);

        octx.beginPath();
        octx.arc(wx, wy, 10, 0, Math.PI * 2);
        octx.fillStyle = wp.color;
        octx.globalAlpha = 0.85;
        octx.fill();
        octx.globalAlpha = 1;
        octx.strokeStyle = '#fff';
        octx.lineWidth = 2;
        octx.stroke();

        octx.font = 'bold 9px sans-serif';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillStyle = '#fff';
        octx.fillText(wp.symbol, wx, wy);

        octx.font = 'bold 9px sans-serif';
        octx.textAlign = 'center';
        octx.textBaseline = 'top';
        const tagW = octx.measureText(wp.label).width + 6;
        octx.fillStyle = wp.color;
        octx.globalAlpha = 0.9;
        octx.beginPath();
        octx.roundRect(wx - tagW / 2, wy + 12, tagW, 14, 3);
        octx.fill();
        octx.globalAlpha = 1;
        octx.fillStyle = '#fff';
        octx.fillText(wp.label, wx, wy + 13);
      }

      const tilt = computeTiltArrow(rawGrid);
      if (tilt) {
        const ax1 = toCanvasX(tilt.perpFrom);
        const ay1 = toCanvasY(tilt.paraFrom);
        const ax2 = toCanvasX(tilt.perpTo);
        const ay2 = toCanvasY(tilt.paraTo);

        octx.beginPath();
        octx.moveTo(ax1, ay1);
        octx.lineTo(ax2, ay2);
        octx.strokeStyle = '#fbbf24';
        octx.lineWidth = 3;
        octx.stroke();

        const angle = Math.atan2(ay2 - ay1, ax2 - ax1);
        const headLen = 10;
        octx.beginPath();
        octx.moveTo(ax2, ay2);
        octx.lineTo(
          ax2 - headLen * Math.cos(angle - Math.PI / 6),
          ay2 - headLen * Math.sin(angle - Math.PI / 6)
        );
        octx.moveTo(ax2, ay2);
        octx.lineTo(
          ax2 - headLen * Math.cos(angle + Math.PI / 6),
          ay2 - headLen * Math.sin(angle + Math.PI / 6)
        );
        octx.strokeStyle = '#fbbf24';
        octx.lineWidth = 3;
        octx.stroke();

        octx.font = 'bold 9px sans-serif';
        octx.textAlign = 'center';
        octx.textBaseline = 'bottom';
        octx.fillStyle = '#fbbf24';
        octx.fillText('TILT', (ax1 + ax2) / 2, Math.min(ay1, ay2) - 4);
      }
    }
  }, [perpStations, paraStations, measurements, settings, width, height]);

  useEffect(() => {
    render();
  }, [render]);

  if (perpStations.length < 2 || paraStations.length < 2) {
    return (
      <div style={{ color: '#666', textAlign: 'center', padding: 40 }}>
        Need at least 2 perpendicular and 2 parallel stations for visualization
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width, height }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ position: 'absolute', top: 0, left: 0 }}
      />
      <canvas
        ref={overlayRef}
        width={width}
        height={height}
        style={{ position: 'absolute', top: 0, left: 0 }}
      />
    </div>
  );
}

export default HeatmapCanvas;
