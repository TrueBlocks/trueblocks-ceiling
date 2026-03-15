type AnalysisMode = 'raw' | 'relative' | 'neighbor' | 'gradient' | 'shimplane';
type ReferenceMode = 'median' | 'highest' | 'lowest' | 'bestfit';
type InterpolationMode = 'none' | 'bilinear' | 'bicubic' | 'idw';
type DirectionFilter = 'both' | 'ns' | 'ew';

interface GridPoint {
  perpIdx: number;
  paraIdx: number;
  perpInches: number;
  paraInches: number;
  value: number;
}

interface AnalysisSettings {
  analysis: AnalysisMode;
  reference: ReferenceMode;
  interpolation: InterpolationMode;
  toleranceInches: number;
  showContours: boolean;
  hideLabels: boolean;
  showWaypoints: boolean;
  directionFilter: DirectionFilter;
}

interface GridData {
  perpStations: number[];
  paraStations: number[];
  values: (number | null)[][];
}

function buildGrid(
  perpStations: number[],
  paraStations: number[],
  measurements: Record<string, string>
): GridData {
  const values: (number | null)[][] = [];
  for (let pi = 0; pi < perpStations.length; pi++) {
    const row: (number | null)[] = [];
    for (let qi = 0; qi < paraStations.length; qi++) {
      const key = `${perpStations[pi]},${paraStations[qi]}`;
      const raw = measurements[key];
      if (raw) {
        const v = parseFloat(raw);
        row.push(isNaN(v) || v <= 0 ? null : v);
      } else {
        row.push(null);
      }
    }
    values.push(row);
  }
  return { perpStations, paraStations, values };
}

function getAllValues(grid: GridData): number[] {
  const result: number[] = [];
  for (const row of grid.values) {
    for (const v of row) {
      if (v !== null) result.push(v);
    }
  }
  return result;
}

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function bestFitPlane(grid: GridData): { a: number; b: number; c: number } {
  let sumX = 0,
    sumY = 0,
    sumZ = 0,
    sumXX = 0,
    sumYY = 0,
    sumXY = 0,
    sumXZ = 0,
    sumYZ = 0,
    n = 0;

  for (let pi = 0; pi < grid.perpStations.length; pi++) {
    for (let qi = 0; qi < grid.paraStations.length; qi++) {
      const v = grid.values[pi][qi];
      if (v === null) continue;
      const x = grid.perpStations[pi];
      const y = grid.paraStations[qi];
      sumX += x;
      sumY += y;
      sumZ += v;
      sumXX += x * x;
      sumYY += y * y;
      sumXY += x * y;
      sumXZ += x * v;
      sumYZ += y * v;
      n++;
    }
  }

  if (n < 3) return { a: 0, b: 0, c: n > 0 ? sumZ / n : 0 };

  const det =
    n * (sumXX * sumYY - sumXY * sumXY) -
    sumX * (sumX * sumYY - sumXY * sumY) +
    sumY * (sumX * sumXY - sumXX * sumY);

  if (Math.abs(det) < 1e-10) return { a: 0, b: 0, c: n > 0 ? sumZ / n : 0 };

  const a =
    (sumZ * (sumXX * sumYY - sumXY * sumXY) -
      sumX * (sumXZ * sumYY - sumYZ * sumXY) +
      sumY * (sumXZ * sumXY - sumYZ * sumXX)) /
    det;

  const b =
    (n * (sumXZ * sumYY - sumYZ * sumXY) -
      sumZ * (sumX * sumYY - sumXY * sumY) +
      sumY * (sumX * sumYZ - sumXZ * sumY)) /
    det;

  const c_val =
    (n * (sumXX * sumYZ - sumXY * sumXZ) -
      sumX * (sumX * sumYZ - sumXZ * sumY) +
      sumZ * (sumX * sumXY - sumXX * sumY)) /
    det;

  return { a, b, c: c_val };
}

function computeReference(grid: GridData, mode: ReferenceMode): (x: number, y: number) => number {
  const all = getAllValues(grid);
  if (all.length === 0) return () => 0;

  switch (mode) {
    case 'median': {
      const med = median(all);
      return () => med;
    }
    case 'highest': {
      const max = Math.max(...all);
      return () => max;
    }
    case 'lowest': {
      const min = Math.min(...all);
      return () => min;
    }
    case 'bestfit': {
      const plane = bestFitPlane(grid);
      return (x: number, y: number) => plane.a + plane.b * x + plane.c * y;
    }
  }
}

function applyAnalysis(grid: GridData, settings: AnalysisSettings): GridData {
  const { analysis, reference } = settings;

  if (analysis === 'raw') return grid;

  if (analysis === 'relative') {
    const refFn = computeReference(grid, reference);
    const newValues = grid.values.map((row, pi) =>
      row.map((v, qi) => {
        if (v === null) return null;
        return v - refFn(grid.perpStations[pi], grid.paraStations[qi]);
      })
    );
    return { ...grid, values: newValues };
  }

  if (analysis === 'neighbor') {
    const dir = settings.directionFilter || 'both';
    const newValues = grid.values.map((row, pi) =>
      row.map((v, qi) => {
        if (v === null) return null;
        let maxDiff = 0;
        if (dir !== 'ew') {
          if (pi > 0 && grid.values[pi - 1][qi] !== null) {
            maxDiff = Math.max(maxDiff, Math.abs(v - grid.values[pi - 1][qi]!));
          }
          if (pi < grid.perpStations.length - 1 && grid.values[pi + 1][qi] !== null) {
            maxDiff = Math.max(maxDiff, Math.abs(v - grid.values[pi + 1][qi]!));
          }
        }
        if (dir !== 'ns') {
          if (qi > 0 && grid.values[pi][qi - 1] !== null) {
            maxDiff = Math.max(maxDiff, Math.abs(v - grid.values[pi][qi - 1]!));
          }
          if (qi < grid.paraStations.length - 1 && grid.values[pi][qi + 1] !== null) {
            maxDiff = Math.max(maxDiff, Math.abs(v - grid.values[pi][qi + 1]!));
          }
        }
        return maxDiff;
      })
    );
    return { ...grid, values: newValues };
  }

  if (analysis === 'gradient') {
    const dir = settings.directionFilter || 'both';
    const newValues = grid.values.map((row, pi) =>
      row.map((v, qi) => {
        if (v === null) return null;
        let maxRate = 0;
        if (dir !== 'ew') {
          if (pi > 0 && grid.values[pi - 1][qi] !== null) {
            const dist = Math.abs(grid.perpStations[pi] - grid.perpStations[pi - 1]);
            if (dist > 0)
              maxRate = Math.max(maxRate, Math.abs(v - grid.values[pi - 1][qi]!) / dist);
          }
          if (pi < grid.perpStations.length - 1 && grid.values[pi + 1][qi] !== null) {
            const dist = Math.abs(grid.perpStations[pi + 1] - grid.perpStations[pi]);
            if (dist > 0)
              maxRate = Math.max(maxRate, Math.abs(v - grid.values[pi + 1][qi]!) / dist);
          }
        }
        if (dir !== 'ns') {
          if (qi > 0 && grid.values[pi][qi - 1] !== null) {
            const dist = Math.abs(grid.paraStations[qi] - grid.paraStations[qi - 1]);
            if (dist > 0)
              maxRate = Math.max(maxRate, Math.abs(v - grid.values[pi][qi - 1]!) / dist);
          }
          if (qi < grid.paraStations.length - 1 && grid.values[pi][qi + 1] !== null) {
            const dist = Math.abs(grid.paraStations[qi + 1] - grid.paraStations[qi]);
            if (dist > 0)
              maxRate = Math.max(maxRate, Math.abs(v - grid.values[pi][qi + 1]!) / dist);
          }
        }
        return maxRate;
      })
    );
    return { ...grid, values: newValues };
  }

  if (analysis === 'shimplane') {
    const refFn = computeReference(grid, reference);
    const newValues = grid.values.map((row, pi) =>
      row.map((v, qi) => {
        if (v === null) return null;
        return v - refFn(grid.perpStations[pi], grid.paraStations[qi]);
      })
    );
    return { ...grid, values: newValues };
  }

  return grid;
}

function bilinearInterpolate(
  grid: GridData,
  perpInches: number,
  paraInches: number
): number | null {
  const { perpStations, paraStations, values } = grid;
  if (perpStations.length < 2 || paraStations.length < 2) return null;

  let pi0 = -1;
  for (let i = 0; i < perpStations.length - 1; i++) {
    if (perpInches >= perpStations[i] && perpInches <= perpStations[i + 1]) {
      pi0 = i;
      break;
    }
  }
  if (pi0 < 0) return null;

  let qi0 = -1;
  for (let i = 0; i < paraStations.length - 1; i++) {
    if (paraInches >= paraStations[i] && paraInches <= paraStations[i + 1]) {
      qi0 = i;
      break;
    }
  }
  if (qi0 < 0) return null;

  const v00 = values[pi0][qi0];
  const v10 = values[pi0 + 1][qi0];
  const v01 = values[pi0][qi0 + 1];
  const v11 = values[pi0 + 1][qi0 + 1];
  if (v00 === null || v10 === null || v01 === null || v11 === null) return null;

  const perpRange = perpStations[pi0 + 1] - perpStations[pi0];
  const paraRange = paraStations[qi0 + 1] - paraStations[qi0];
  if (perpRange === 0 || paraRange === 0) return null;

  const t = (perpInches - perpStations[pi0]) / perpRange;
  const u = (paraInches - paraStations[qi0]) / paraRange;

  return v00 * (1 - t) * (1 - u) + v10 * t * (1 - u) + v01 * (1 - t) * u + v11 * t * u;
}

function cubicHermite(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const a = -0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3;
  const b = p0 - 2.5 * p1 + 2.0 * p2 - 0.5 * p3;
  const c = -0.5 * p0 + 0.5 * p2;
  const d = p1;
  return a * t * t * t + b * t * t + c * t + d;
}

function getGridValue(
  values: (number | null)[][],
  pi: number,
  qi: number,
  rows: number,
  cols: number
): number | null {
  const ci = Math.max(0, Math.min(pi, rows - 1));
  const cj = Math.max(0, Math.min(qi, cols - 1));
  return values[ci][cj];
}

function bicubicInterpolate(grid: GridData, perpInches: number, paraInches: number): number | null {
  const { perpStations, paraStations, values } = grid;
  if (perpStations.length < 2 || paraStations.length < 2) return null;

  let pi0 = -1;
  for (let i = 0; i < perpStations.length - 1; i++) {
    if (perpInches >= perpStations[i] && perpInches <= perpStations[i + 1]) {
      pi0 = i;
      break;
    }
  }
  if (pi0 < 0) return null;

  let qi0 = -1;
  for (let i = 0; i < paraStations.length - 1; i++) {
    if (paraInches >= paraStations[i] && paraInches <= paraStations[i + 1]) {
      qi0 = i;
      break;
    }
  }
  if (qi0 < 0) return null;

  const perpRange = perpStations[pi0 + 1] - perpStations[pi0];
  const paraRange = paraStations[qi0 + 1] - paraStations[qi0];
  if (perpRange === 0 || paraRange === 0) return null;

  const t = (perpInches - perpStations[pi0]) / perpRange;
  const u = (paraInches - paraStations[qi0]) / paraRange;

  const rows = perpStations.length;
  const cols = paraStations.length;

  const colValues: number[] = [];
  for (let dj = -1; dj <= 2; dj++) {
    const rowVals: number[] = [];
    for (let di = -1; di <= 2; di++) {
      const v = getGridValue(values, pi0 + di, qi0 + dj, rows, cols);
      if (v === null) return bilinearInterpolate(grid, perpInches, paraInches);
      rowVals.push(v);
    }
    colValues.push(cubicHermite(rowVals[0], rowVals[1], rowVals[2], rowVals[3], t));
  }

  return cubicHermite(colValues[0], colValues[1], colValues[2], colValues[3], u);
}

function idwInterpolate(
  grid: GridData,
  perpInches: number,
  paraInches: number,
  power: number = 2
): number | null {
  const { perpStations, paraStations, values } = grid;

  let weightSum = 0;
  let valueSum = 0;
  let hasAny = false;

  for (let pi = 0; pi < perpStations.length; pi++) {
    for (let qi = 0; qi < paraStations.length; qi++) {
      const v = values[pi][qi];
      if (v === null) continue;
      const dx = perpInches - perpStations[pi];
      const dy = paraInches - paraStations[qi];
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.01) return v;
      const w = 1 / Math.pow(dist, power);
      weightSum += w;
      valueSum += w * v;
      hasAny = true;
    }
  }

  return hasAny ? valueSum / weightSum : null;
}

function interpolateAt(
  grid: GridData,
  perpInches: number,
  paraInches: number,
  mode: InterpolationMode
): number | null {
  const { perpStations, paraStations } = grid;
  const clampedPerp = Math.max(
    perpStations[0],
    Math.min(perpInches, perpStations[perpStations.length - 1])
  );
  const clampedPara = Math.max(
    paraStations[0],
    Math.min(paraInches, paraStations[paraStations.length - 1])
  );
  switch (mode) {
    case 'none':
      return null;
    case 'bilinear': {
      const val = bilinearInterpolate(grid, clampedPerp, clampedPara);
      return val ?? idwInterpolate(grid, clampedPerp, clampedPara);
    }
    case 'bicubic': {
      const val = bicubicInterpolate(grid, clampedPerp, clampedPara);
      return val ?? idwInterpolate(grid, clampedPerp, clampedPara);
    }
    case 'idw':
      return idwInterpolate(grid, clampedPerp, clampedPara);
  }
}

function valueToColor(
  value: number,
  minVal: number,
  maxVal: number,
  analysis: AnalysisMode,
  toleranceInches: number
): [number, number, number] {
  if (analysis === 'relative' || analysis === 'shimplane') {
    const absMax = Math.max(Math.abs(minVal), Math.abs(maxVal), 0.001);
    const t = value / absMax;
    if (t < 0) {
      const s = Math.min(-t, 1);
      return [
        Math.round(42 * (1 - s) + 33 * s),
        Math.round(42 * (1 - s) + 150 * s),
        Math.round(42 * (1 - s) + 243 * s),
      ];
    }
    const s = Math.min(t, 1);
    return [
      Math.round(42 * (1 - s) + 239 * s),
      Math.round(42 * (1 - s) + 68 * s),
      Math.round(42 * (1 - s) + 68 * s),
    ];
  }

  if (analysis === 'neighbor' || analysis === 'gradient') {
    const t = Math.max(0, Math.min(1, value / Math.max(toleranceInches * 2, 0.001)));
    const midpoint = 0.5;
    if (t <= midpoint) {
      const s = t / midpoint;
      return [
        Math.round(49 * (1 - s) + 34 * s),
        Math.round(54 * (1 - s) + 197 * s),
        Math.round(149 * (1 - s) + 94 * s),
      ];
    }
    const s = (t - midpoint) / (1 - midpoint);
    return [
      Math.round(34 * (1 - s) + 220 * s),
      Math.round(197 * (1 - s) + 38 * s),
      Math.round(94 * (1 - s) + 38 * s),
    ];
  }

  const range = maxVal - minVal || 1;
  const t = Math.max(0, Math.min(1, (value - minVal) / range));

  if (t < 0.25) {
    const s = t / 0.25;
    return [
      Math.round(49 * (1 - s) + 34 * s),
      Math.round(54 * (1 - s) + 139 * s),
      Math.round(149 * (1 - s) + 230 * s),
    ];
  }
  if (t < 0.5) {
    const s = (t - 0.25) / 0.25;
    return [
      Math.round(34 * (1 - s) + 34 * s),
      Math.round(139 * (1 - s) + 197 * s),
      Math.round(230 * (1 - s) + 94 * s),
    ];
  }
  if (t < 0.75) {
    const s = (t - 0.5) / 0.25;
    return [
      Math.round(34 * (1 - s) + 255 * s),
      Math.round(197 * (1 - s) + 214 * s),
      Math.round(94 * (1 - s) + 10 * s),
    ];
  }
  const s = (t - 0.75) / 0.25;
  return [
    Math.round(255 * (1 - s) + 220 * s),
    Math.round(214 * (1 - s) + 38 * s),
    Math.round(10 * (1 - s) + 38 * s),
  ];
}

function generateContourPaths(
  grid: GridData,
  settings: AnalysisSettings,
  _canvasW: number,
  _canvasH: number,
  toCanvasX: (v: number) => number,
  toCanvasY: (v: number) => number
): { paths: string[]; level: number }[] {
  const all = getAllValues(grid);
  if (all.length < 2) return [];

  const minV = Math.min(...all);
  const maxV = Math.max(...all);
  const step = settings.toleranceInches;
  if (step <= 0) return [];

  const result: { paths: string[]; level: number }[] = [];
  const resolution = 80;

  const perpMin = grid.perpStations[0];
  const perpMax = grid.perpStations[grid.perpStations.length - 1];
  const paraMin = grid.paraStations[0];
  const paraMax = grid.paraStations[grid.paraStations.length - 1];

  const interpGrid: (number | null)[][] = [];
  for (let i = 0; i <= resolution; i++) {
    const row: (number | null)[] = [];
    const perp = perpMin + (i / resolution) * (perpMax - perpMin);
    for (let j = 0; j <= resolution; j++) {
      const para = paraMin + (j / resolution) * (paraMax - paraMin);
      row.push(
        interpolateAt(
          grid,
          perp,
          para,
          settings.interpolation === 'none' ? 'bilinear' : settings.interpolation
        )
      );
    }
    interpGrid.push(row);
  }

  for (let level = Math.ceil(minV / step) * step; level <= maxV; level += step) {
    const segments: string[] = [];

    for (let i = 0; i < resolution; i++) {
      for (let j = 0; j < resolution; j++) {
        const corners = [
          interpGrid[i][j],
          interpGrid[i][j + 1],
          interpGrid[i + 1][j + 1],
          interpGrid[i + 1][j],
        ];
        if (corners.some((c) => c === null)) continue;

        const perp0 = perpMin + (i / resolution) * (perpMax - perpMin);
        const perp1 = perpMin + ((i + 1) / resolution) * (perpMax - perpMin);
        const para0 = paraMin + (j / resolution) * (paraMax - paraMin);
        const para1 = paraMin + ((j + 1) / resolution) * (paraMax - paraMin);

        const cellCase =
          ((corners[0]! >= level ? 1 : 0) << 0) |
          ((corners[1]! >= level ? 1 : 0) << 1) |
          ((corners[2]! >= level ? 1 : 0) << 2) |
          ((corners[3]! >= level ? 1 : 0) << 3);

        if (cellCase === 0 || cellCase === 15) continue;

        const edges: [number, number, number, number][] = [];

        const lerpEdge = (
          v0: number,
          v1: number,
          x0: number,
          y0: number,
          x1: number,
          y1: number
        ): [number, number] => {
          const t = (level - v0) / (v1 - v0);
          return [x0 + t * (x1 - x0), y0 + t * (y1 - y0)];
        };

        const top = () => lerpEdge(corners[0]!, corners[1]!, perp0, para0, perp0, para1);
        const right = () => lerpEdge(corners[1]!, corners[2]!, perp0, para1, perp1, para1);
        const bottom = () => lerpEdge(corners[3]!, corners[2]!, perp1, para0, perp1, para1);
        const left = () => lerpEdge(corners[0]!, corners[3]!, perp0, para0, perp1, para0);

        const addEdge = (a: [number, number], b: [number, number]) => {
          edges.push([a[0], a[1], b[0], b[1]]);
        };

        switch (cellCase) {
          case 1:
            addEdge(top(), left());
            break;
          case 2:
            addEdge(right(), top());
            break;
          case 3:
            addEdge(right(), left());
            break;
          case 4:
            addEdge(bottom(), right());
            break;
          case 5:
            addEdge(top(), right());
            addEdge(bottom(), left());
            break;
          case 6:
            addEdge(bottom(), top());
            break;
          case 7:
            addEdge(bottom(), left());
            break;
          case 8:
            addEdge(left(), bottom());
            break;
          case 9:
            addEdge(top(), bottom());
            break;
          case 10:
            addEdge(left(), top());
            addEdge(right(), bottom());
            break;
          case 11:
            addEdge(right(), bottom());
            break;
          case 12:
            addEdge(left(), right());
            break;
          case 13:
            addEdge(top(), right());
            break;
          case 14:
            addEdge(left(), top());
            break;
        }

        for (const [x0, y0, x1, y1] of edges) {
          const cx0 = toCanvasX(x0);
          const cy0 = toCanvasY(y0);
          const cx1 = toCanvasX(x1);
          const cy1 = toCanvasY(y1);
          segments.push(`M${cx0},${cy0} L${cx1},${cy1}`);
        }
      }
    }

    if (segments.length > 0) {
      result.push({ paths: segments, level });
    }
  }

  return result;
}

interface Waypoint {
  perpInches: number;
  paraInches: number;
  value: number;
  label: string;
  color: string;
  symbol: string;
}

function computeWaypoints(grid: GridData, directionFilter: DirectionFilter = 'both'): Waypoint[] {
  const waypoints: Waypoint[] = [];
  let highPi = -1,
    highQi = -1,
    highVal = -Infinity;
  let lowPi = -1,
    lowQi = -1,
    lowVal = Infinity;
  const allVals = getAllValues(grid);
  if (allVals.length === 0) return waypoints;

  const med = median(allVals);
  let medPi = -1,
    medQi = -1,
    medDist = Infinity;

  let maxNeighDiff = 0;
  let maxNeighPi = -1,
    maxNeighQi = -1;
  const dir = directionFilter || 'both';

  for (let pi = 0; pi < grid.perpStations.length; pi++) {
    for (let qi = 0; qi < grid.paraStations.length; qi++) {
      const v = grid.values[pi][qi];
      if (v === null) continue;
      if (v > highVal) {
        highVal = v;
        highPi = pi;
        highQi = qi;
      }
      if (v < lowVal) {
        lowVal = v;
        lowPi = pi;
        lowQi = qi;
      }
      const d = Math.abs(v - med);
      if (d < medDist) {
        medDist = d;
        medPi = pi;
        medQi = qi;
      }

      let neighborDiff = 0;
      if (dir !== 'ew') {
        if (pi > 0 && grid.values[pi - 1][qi] !== null) {
          neighborDiff = Math.max(neighborDiff, Math.abs(v - grid.values[pi - 1][qi]!));
        }
        if (pi < grid.perpStations.length - 1 && grid.values[pi + 1][qi] !== null) {
          neighborDiff = Math.max(neighborDiff, Math.abs(v - grid.values[pi + 1][qi]!));
        }
      }
      if (dir !== 'ns') {
        if (qi > 0 && grid.values[pi][qi - 1] !== null) {
          neighborDiff = Math.max(neighborDiff, Math.abs(v - grid.values[pi][qi - 1]!));
        }
        if (qi < grid.paraStations.length - 1 && grid.values[pi][qi + 1] !== null) {
          neighborDiff = Math.max(neighborDiff, Math.abs(v - grid.values[pi][qi + 1]!));
        }
      }
      if (neighborDiff > maxNeighDiff) {
        maxNeighDiff = neighborDiff;
        maxNeighPi = pi;
        maxNeighQi = qi;
      }
    }
  }

  if (highPi >= 0) {
    waypoints.push({
      perpInches: grid.perpStations[highPi],
      paraInches: grid.paraStations[highQi],
      value: highVal,
      label: 'HIGH',
      color: '#ef4444',
      symbol: '▲',
    });
  }
  if (lowPi >= 0) {
    waypoints.push({
      perpInches: grid.perpStations[lowPi],
      paraInches: grid.paraStations[lowQi],
      value: lowVal,
      label: 'LOW',
      color: '#3b82f6',
      symbol: '▼',
    });
  }
  if (medPi >= 0) {
    waypoints.push({
      perpInches: grid.perpStations[medPi],
      paraInches: grid.paraStations[medQi],
      value: grid.values[medPi][medQi]!,
      label: 'MED',
      color: '#22c55e',
      symbol: '●',
    });
  }
  if (maxNeighPi >= 0 && maxNeighDiff > 0) {
    waypoints.push({
      perpInches: grid.perpStations[maxNeighPi],
      paraInches: grid.paraStations[maxNeighQi],
      value: grid.values[maxNeighPi][maxNeighQi]!,
      label: 'WORST',
      color: '#f59e0b',
      symbol: '⚠',
    });
  }

  return waypoints;
}

function computeTiltArrow(grid: GridData): {
  perpFrom: number;
  paraFrom: number;
  perpTo: number;
  paraTo: number;
  slopePerInch: number;
} | null {
  const plane = bestFitPlane(grid);
  if (Math.abs(plane.b) < 1e-8 && Math.abs(plane.c) < 1e-8) return null;

  const perpMid = (grid.perpStations[0] + grid.perpStations[grid.perpStations.length - 1]) / 2;
  const paraMid = (grid.paraStations[0] + grid.paraStations[grid.paraStations.length - 1]) / 2;

  const mag = Math.sqrt(plane.b * plane.b + plane.c * plane.c);
  const perpSpan = grid.perpStations[grid.perpStations.length - 1] - grid.perpStations[0];
  const paraSpan = grid.paraStations[grid.paraStations.length - 1] - grid.paraStations[0];
  const arrowLen = Math.min(perpSpan, paraSpan) * 0.25;

  const dx = (plane.b / mag) * arrowLen;
  const dy = (plane.c / mag) * arrowLen;

  return {
    perpFrom: perpMid - dx / 2,
    paraFrom: paraMid - dy / 2,
    perpTo: perpMid + dx / 2,
    paraTo: paraMid + dy / 2,
    slopePerInch: mag,
  };
}

export {
  buildGrid,
  getAllValues,
  applyAnalysis,
  interpolateAt,
  valueToColor,
  generateContourPaths,
  median,
  computeWaypoints,
  computeTiltArrow,
};

export type {
  AnalysisMode,
  ReferenceMode,
  InterpolationMode,
  DirectionFilter,
  AnalysisSettings,
  GridData,
  GridPoint,
  Waypoint,
};
