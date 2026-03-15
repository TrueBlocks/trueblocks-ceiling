interface Point {
  x: number;
  y: number;
}

type MaterialType = 'beadboard' | 'drywall';
type CenteringMode = 'center-piece' | 'center-joint';

interface BoardPiece {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  lengthNeeded: number;
  stockLength: number;
  isWaste: boolean;
  courseIndex: number;
  pieceIndex: number;
}

interface ShoppingItem {
  label: string;
  count: number;
  unitLength: number;
}

interface LayoutResult {
  pieces: BoardPiece[];
  shoppingList: ShoppingItem[];
  material: MaterialType;
  totalCourses: number;
  wastePercent: number;
}

const BEADBOARD_FACE_WIDTH = 5.25;
const BEADBOARD_STOCK_LENGTH = 192;
const DRYWALL_WIDTH = 48;
const DRYWALL_LENGTH = 96;

function isInsidePolygon(px: number, py: number, points: Point[]): boolean {
  let inside = false;
  const n = points.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function getRoomSpanAtX(x: number, points: Point[]): { minY: number; maxY: number } | null {
  const intersections: number[] = [];
  const n = points.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    if ((xi <= x && xj > x) || (xj <= x && xi > x)) {
      const t = (x - xi) / (xj - xi);
      intersections.push(yi + t * (yj - yi));
    }
  }
  if (intersections.length < 2) return null;
  intersections.sort((a, b) => a - b);
  return { minY: intersections[0], maxY: intersections[intersections.length - 1] };
}

function formatLength(inches: number): string {
  const feet = Math.floor(inches / 12);
  const rem = Math.round(inches - feet * 12);
  if (rem === 0) return `${feet}'`;
  return `${feet}'${rem}"`;
}

function computeBeadboardLayout(
  points: Point[],
  centering: CenteringMode,
  refWallWidth: number
): LayoutResult {
  const xs = points.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const roomWidth = maxX - minX;
  const centerX = minX + roomWidth / 2;

  const boardWidth = BEADBOARD_FACE_WIDTH;
  const totalBoardsNeeded = Math.ceil(refWallWidth / boardWidth);

  let startX: number;
  if (centering === 'center-piece') {
    startX = centerX - boardWidth / 2 - Math.floor((totalBoardsNeeded - 1) / 2) * boardWidth;
  } else {
    startX = centerX - Math.floor(totalBoardsNeeded / 2) * boardWidth;
  }

  const stock = BEADBOARD_STOCK_LENGTH;
  const pieces: BoardPiece[] = [];
  let boardsBought = 0;
  let totalNeeded = 0;
  let nextNorthPiece = 0;
  let longCourseCount = 0;
  const JOIST_OC = 16;
  const MIN_SEED = 3;
  const MAX_SEED = 9;

  for (let i = 0; i < totalBoardsNeeded; i++) {
    const boardLeft = startX + i * boardWidth;
    const boardCenterX = boardLeft + boardWidth / 2;

    if (boardCenterX < minX || boardCenterX > maxX) continue;

    const span = getRoomSpanAtX(boardCenterX, points);
    if (!span) continue;

    const spanLength = span.maxY - span.minY;
    totalNeeded += spanLength;

    if (spanLength <= stock) {
      boardsBought++;
      pieces.push({
        x: boardLeft,
        y: span.minY,
        width: boardWidth,
        height: spanLength,
        label: formatLength(stock),
        lengthNeeded: spanLength,
        stockLength: stock,
        isWaste: false,
        courseIndex: i,
        pieceIndex: 0,
      });
    } else {
      let northLen: number;
      let northLabel: string;
      const needReseed = longCourseCount === 0 || Math.random() < 0.25;
      longCourseCount++;

      if (needReseed) {
        const joistMultiple = MIN_SEED + Math.floor(Math.random() * (MAX_SEED - MIN_SEED + 1));
        northLen = joistMultiple * JOIST_OC;
        boardsBought++;
        northLabel = formatLength(northLen);
        nextNorthPiece = stock - northLen;
      } else {
        northLen = nextNorthPiece;
        northLabel = `offfall`;
        nextNorthPiece = 0;
      }

      const southLen = spanLength - northLen;
      boardsBought++;
      const southOfffall = stock - southLen;
      if (southOfffall > 1) nextNorthPiece = southOfffall;

      pieces.push({
        x: boardLeft,
        y: span.maxY - northLen,
        width: boardWidth,
        height: northLen,
        label: northLabel,
        lengthNeeded: northLen,
        stockLength: northLen,
        isWaste: false,
        courseIndex: i,
        pieceIndex: 0,
      });
      pieces.push({
        x: boardLeft,
        y: span.minY,
        width: boardWidth,
        height: southLen,
        label: `16'`,
        lengthNeeded: southLen,
        stockLength: stock,
        isWaste: false,
        courseIndex: i,
        pieceIndex: 1,
      });
    }
  }

  const shoppingList: ShoppingItem[] = [
    {
      label: `1×6 T&G Beadboard 16'`,
      count: boardsBought,
      unitLength: stock,
    },
  ];

  const totalStock = boardsBought * stock;
  const wastePercent = totalStock > 0 ? ((totalStock - totalNeeded) / totalStock) * 100 : 0;

  return {
    pieces,
    shoppingList,
    material: 'beadboard',
    totalCourses: totalBoardsNeeded,
    wastePercent,
  };
}

function computeDrywallLayout(
  points: Point[],
  centering: CenteringMode,
  refWallWidth: number
): LayoutResult {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const roomWidth = maxX - minX;
  const centerX = minX + roomWidth / 2;

  const sheetW = DRYWALL_WIDTH;
  const sheetH = DRYWALL_LENGTH;

  const totalSheetsAcross = Math.ceil(refWallWidth / sheetW);
  let startX: number;
  if (centering === 'center-piece') {
    startX = centerX - sheetW / 2 - Math.floor((totalSheetsAcross - 1) / 2) * sheetW;
  } else {
    startX = centerX - Math.floor(totalSheetsAcross / 2) * sheetW;
  }

  const pieces: BoardPiece[] = [];
  let sheetCount = 0;

  const totalRowsUp = Math.ceil((maxY - minY) / sheetH);
  const startY = minY;

  for (let col = 0; col < totalSheetsAcross; col++) {
    const sheetLeft = startX + col * sheetW;
    for (let row = 0; row < totalRowsUp; row++) {
      const sheetBottom = startY + row * sheetH;

      let hasOverlap = false;
      const checkPoints = 5;
      for (let cx = 0; cx <= checkPoints; cx++) {
        for (let cy = 0; cy <= checkPoints; cy++) {
          const px = sheetLeft + (cx / checkPoints) * sheetW;
          const py = sheetBottom + (cy / checkPoints) * sheetH;
          if (isInsidePolygon(px, py, points)) {
            hasOverlap = true;
            break;
          }
        }
        if (hasOverlap) break;
      }

      if (!hasOverlap) continue;

      sheetCount++;
      pieces.push({
        x: sheetLeft,
        y: sheetBottom,
        width: sheetW,
        height: Math.min(sheetH, maxY - sheetBottom),
        label: "4'×8'",
        lengthNeeded: sheetH,
        stockLength: sheetH,
        isWaste: false,
        courseIndex: col,
        pieceIndex: row,
      });
    }
  }

  const shoppingList: ShoppingItem[] = [
    {
      label: "4'×8' Drywall Sheet",
      count: sheetCount,
      unitLength: sheetH,
    },
  ];

  const totalArea = pieces.reduce((sum, p) => sum + p.width * p.height, 0);
  let roomArea = 0;
  for (let x = minX; x < maxX; x += 1) {
    const span = getRoomSpanAtX(x + 0.5, points);
    if (span) roomArea += span.maxY - span.minY;
  }
  const wastePercent = totalArea > 0 ? ((totalArea - roomArea) / totalArea) * 100 : 0;

  return {
    pieces,
    shoppingList,
    material: 'drywall',
    totalCourses: totalSheetsAcross,
    wastePercent,
  };
}

function computeLayout(
  points: Point[],
  material: MaterialType,
  centering: CenteringMode,
  refWallWidth: number
): LayoutResult {
  if (material === 'beadboard') {
    return computeBeadboardLayout(points, centering, refWallWidth);
  }
  return computeDrywallLayout(points, centering, refWallWidth);
}

export { computeLayout, formatLength, BEADBOARD_FACE_WIDTH, BEADBOARD_STOCK_LENGTH, DRYWALL_WIDTH };
export type {
  MaterialType,
  CenteringMode,
  BoardPiece,
  ShoppingItem,
  LayoutResult,
  Point as LayoutPoint,
};
