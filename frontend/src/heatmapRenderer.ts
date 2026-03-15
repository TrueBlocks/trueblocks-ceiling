import {
  buildGrid,
  getAllValues,
  applyAnalysis,
  interpolateAt,
  valueToColor,
} from './flatnessUtils';
import type { AnalysisSettings } from './flatnessUtils';

const HEATMAP_RESOLUTION = 200;

interface RenderBounds {
  perpMin: number;
  perpMax: number;
  paraMin: number;
  paraMax: number;
}

function renderHeatmapToDataUrl(
  perpStations: number[],
  paraStations: number[],
  measurements: Record<string, string>,
  settings: AnalysisSettings,
  bounds?: RenderBounds
): string | null {
  if (perpStations.length < 2 || paraStations.length < 2) return null;

  const rawGrid = buildGrid(perpStations, paraStations, measurements);
  const grid = applyAnalysis(rawGrid, settings);
  const allVals = getAllValues(grid);
  if (allVals.length === 0) return null;

  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);

  const perpMin = bounds?.perpMin ?? perpStations[0];
  const perpMax = bounds?.perpMax ?? perpStations[perpStations.length - 1];
  const paraMin = bounds?.paraMin ?? paraStations[0];
  const paraMax = bounds?.paraMax ?? paraStations[paraStations.length - 1];

  const dataW = perpMax - perpMin || 1;
  const dataH = paraMax - paraMin || 1;

  const aspect = dataW / dataH;
  const canvasW = aspect >= 1 ? HEATMAP_RESOLUTION : Math.round(HEATMAP_RESOLUTION * aspect);
  const canvasH = aspect >= 1 ? Math.round(HEATMAP_RESOLUTION / aspect) : HEATMAP_RESOLUTION;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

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

        const cx0 = ((x0 - perpMin) / dataW) * canvasW;
        const cx1 = ((x1 - perpMin) / dataW) * canvasW;
        const cy0 = (1 - (y1 - paraMin) / dataH) * canvasH;
        const cy1 = (1 - (y0 - paraMin) / dataH) * canvasH;

        const [r, g, b] = valueToColor(
          v,
          minVal,
          maxVal,
          settings.analysis,
          settings.toleranceInches
        );
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.8)`;
        ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
      }
    }
  } else {
    for (let px = 0; px < canvasW; px++) {
      for (let py = 0; py < canvasH; py++) {
        const perpInches = perpMin + (px / canvasW) * dataW;
        const paraInches = paraMax - (py / canvasH) * dataH;

        const val = interpolateAt(grid, perpInches, paraInches, settings.interpolation);
        if (val === null) continue;

        const [r, g, b] = valueToColor(
          val,
          minVal,
          maxVal,
          settings.analysis,
          settings.toleranceInches
        );
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.8)`;
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }

  return canvas.toDataURL();
}

interface HeatmapInfo {
  dataUrl: string;
  minVal: number;
  maxVal: number;
  bounds: RenderBounds;
}

function getHeatmapInfo(
  perpStations: number[],
  paraStations: number[],
  measurements: Record<string, string>,
  settings: AnalysisSettings,
  bounds?: RenderBounds
): HeatmapInfo | null {
  if (perpStations.length < 2 || paraStations.length < 2) return null;

  const rawGrid = buildGrid(perpStations, paraStations, measurements);
  const grid = applyAnalysis(rawGrid, settings);
  const allVals = getAllValues(grid);
  if (allVals.length === 0) return null;

  const dataUrl = renderHeatmapToDataUrl(
    perpStations,
    paraStations,
    measurements,
    settings,
    bounds
  );
  if (!dataUrl) return null;

  const usedBounds: RenderBounds = bounds ?? {
    perpMin: perpStations[0],
    perpMax: perpStations[perpStations.length - 1],
    paraMin: paraStations[0],
    paraMax: paraStations[paraStations.length - 1],
  };

  return {
    dataUrl,
    minVal: Math.min(...allVals),
    maxVal: Math.max(...allVals),
    bounds: usedBounds,
  };
}

export { renderHeatmapToDataUrl, getHeatmapInfo };
export type { HeatmapInfo };
