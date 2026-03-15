import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Tabs, Select, Modal, Button, Group, TextInput, Checkbox } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import type { AnalysisSettings } from './flatnessUtils';
import { buildGrid, computeWaypoints, computeTiltArrow } from './flatnessUtils';
import { getHeatmapInfo } from './heatmapRenderer';
import type { HeatmapInfo } from './heatmapRenderer';
import { computeLayout } from './layoutUtils';
import type { MaterialType, CenteringMode, BoardPiece, LayoutResult } from './layoutUtils';
import VisualizationControls from './VisualizationControls';
import HeatmapLegend from './HeatmapLegend';
import ShoppingTab from './ShoppingTab';
import LightingTab, { DEFAULT_LIGHTS } from './LightingTab';
import type { LightFixture } from './LightingTab';
import {
  CalculatePerimeter,
  SaveSegments,
  LoadSegments,
  SaveJoists,
  LoadJoists,
  SaveWindowGeometry,
  GetProject,
  ListProjects,
  CreateProject,
  SavePrefs,
  LoadPrefs,
  BackupDatabase,
  SaveFlatness,
  LoadFlatness,
  SaveVizSettings,
  LoadVizSettings,
  SaveLighting,
  LoadLighting,
  UpdateProjectName,
} from '../wailsjs/go/main/App';
import { main } from '../wailsjs/go/models';
import { WindowGetPosition, WindowGetSize } from '../wailsjs/runtime/runtime';
import './App.css';

function formatImperial(totalInches: number): string {
  const feet = Math.floor(totalInches / 12);
  const remInches = totalInches - feet * 12;
  const wholeInches = Math.floor(remInches);
  const frac = remInches - wholeInches;

  const sixteenths = Math.round(frac * 16);
  let fracStr = '';
  if (sixteenths > 0 && sixteenths < 16) {
    const n = sixteenths;
    const d = 16;
    const g = gcd(n, d);
    fracStr = `${n / g}/${d / g}`;
  }
  const addedInch = sixteenths === 16 ? 1 : 0;
  const finalInches = wholeInches + addedInch;
  const finalFrac = sixteenths === 16 ? '' : fracStr;

  if (feet === 0) {
    if (finalFrac) return `${finalInches > 0 ? finalInches + '-' : ''}${finalFrac}"`;
    return `${finalInches}"`;
  }
  if (finalInches === 0 && !finalFrac) return `${feet}'`;
  if (finalFrac) return `${feet}' ${finalInches > 0 ? finalInches + '-' : ''}${finalFrac}"`;
  return `${feet}' ${finalInches}"`;
}

function formatInches(totalInches: number): string {
  const wholeInches = Math.floor(totalInches);
  const frac = totalInches - wholeInches;
  const sixteenths = Math.round(frac * 16);
  let fracStr = '';
  if (sixteenths > 0 && sixteenths < 16) {
    const n = sixteenths;
    const d = 16;
    const g = gcd(n, d);
    fracStr = `${n / g}/${d / g}`;
  }
  const addedInch = sixteenths === 16 ? 1 : 0;
  const finalInches = wholeInches + addedInch;
  const finalFrac = sixteenths === 16 ? '' : fracStr;
  if (finalFrac) return `${finalInches > 0 ? finalInches + '-' : ''}${finalFrac}"`;
  return `${finalInches}"`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function parseImperialToInches(s: string): number {
  s = s.trim();
  if (!s) return 0;
  let sign = 1;
  if (s.startsWith('-')) {
    sign = -1;
    s = s.substring(1).trim();
  }
  const feetMatch = s.match(/^(\d+(?:\.\d+)?)\s*'\s*(.*)$/);
  if (feetMatch) {
    const feet = parseFloat(feetMatch[1]);
    const rest = feetMatch[2].replace(/"\s*$/, '').trim();
    if (!rest) return sign * feet * 12;
    const inches = parseFloat(rest);
    return isNaN(inches) ? sign * feet * 12 : sign * (feet * 12 + inches);
  }
  const cleaned = s.replace(/["'\s]/g, '');
  const val = parseFloat(cleaned);
  return isNaN(val) ? 0 : sign * val;
}

const _VALID_DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
type Direction = (typeof _VALID_DIRECTIONS)[number];

function parseSegmentInput(raw: string): { direction: Direction | null; length: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { direction: null, length: '' };
  const upper = trimmed.toUpperCase();
  for (const dir of ['NE', 'NW', 'SE', 'SW', 'N', 'E', 'S', 'W'] as const) {
    if (upper.startsWith(dir) && (upper.length === dir.length || /\s/.test(upper[dir.length]))) {
      const rest = trimmed.substring(dir.length).trim();
      return { direction: dir, length: rest };
    }
  }
  return { direction: null, length: '' };
}

function formatSegmentRaw(direction: string, length: string): string {
  if (!length) return direction;
  return `${direction} ${length}`;
}

interface Point {
  x: number;
  y: number;
}

interface PerimeterResult {
  points: Point[];
  closed: boolean;
  error: string;
}

function PolygonView({
  points,
  closed,
  selectedIndex,
  joistGroups,
  activeTab,
  focusedJoistGroup,
  flatnessStations,
  flatnessMeasurements,
  heatmapDataUrl,
  hideLabels,
  showJoists,
  showWaypoints,
  directionFilter,
  focusedStation,
  layoutPieces,
  lights,
  onStationClick,
  onSegmentClick,
}: {
  points: Point[];
  closed: boolean;
  selectedIndex: number | null;
  joistGroups: JoistGroup[];
  activeTab: string | null;
  focusedJoistGroup: number | null;
  flatnessStations: { perpStations: number[]; paraStations: number[] };
  flatnessMeasurements: Record<string, string>;
  heatmapDataUrl: HeatmapInfo | null;
  hideLabels: boolean;
  showJoists: boolean;
  showWaypoints: boolean;
  directionFilter: string;
  focusedStation: { type: 'parallel' | 'perpendicular'; index: number } | null;
  layoutPieces: BoardPiece[];
  lights: LightFixture[];
  onStationClick: (key: string, svgX: number, svgY: number) => void;
  onSegmentClick: (index: number, x: number, y: number) => void;
}) {
  if (points.length < 2) return null;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  const pad = Math.max(w, h) * 0.1;
  const scale = Math.max(w, h);

  const vbX = minX - pad;
  const vbY = -(maxY + pad);
  const vbW = w + pad * 2;
  const vbH = h + pad * 2;

  const polyPoints = points.map((p) => `${p.x},${-p.y}`).join(' ');

  const segmentCount = points.length - 1;

  const fontSize = scale * 0.022;
  const charWidth = fontSize * 0.6;

  function textBBox(cx: number, cy: number, text: string) {
    const tw = text.length * charWidth;
    const th = fontSize;
    return { x1: cx - tw / 2, y1: cy - th / 2, x2: cx + tw / 2, y2: cy + th / 2 };
  }

  function segIntersectsBox(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    box: { x1: number; y1: number; x2: number; y2: number }
  ) {
    const m = scale * 0.01;
    const bx1 = box.x1 - m;
    const by1 = box.y1 - m;
    const bx2 = box.x2 + m;
    const by2 = box.y2 + m;

    if (Math.max(ax, bx) < bx1 || Math.min(ax, bx) > bx2) return false;
    if (Math.max(ay, by) < by1 || Math.min(ay, by) > by2) return false;

    const dx = bx - ax;
    const dy = by - ay;
    const corners = [
      [bx1, by1],
      [bx2, by1],
      [bx2, by2],
      [bx1, by2],
    ];
    let pos = 0;
    let neg = 0;
    for (const [cx, cy] of corners) {
      const cross = dx * (cy - ay) - dy * (cx - ax);
      if (cross > 0) pos++;
      else if (cross < 0) neg++;
    }
    if (pos > 0 && neg > 0) return true;

    const inside = ax >= bx1 && ax <= bx2 && ay >= by1 && ay <= by2;
    const insideB = bx >= bx1 && bx <= bx2 && by >= by1 && by <= by2;
    return inside || insideB;
  }

  function hasCollision(cx: number, cy: number, label: string, segIdx: number) {
    const box = textBBox(cx, cy, label);
    for (let j = 0; j < segmentCount; j++) {
      if (j === segIdx) continue;
      const p1x = points[j].x;
      const p1y = -points[j].y;
      const p2x = points[j + 1].x;
      const p2y = -points[j + 1].y;
      if (segIntersectsBox(p1x, p1y, p2x, p2y, box)) return true;
    }
    return false;
  }

  function isInsidePolygon(px: number, py: number) {
    let inside = false;
    const n = points.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = points[i].x;
      const yi = -points[i].y;
      const xj = points[j].x;
      const yj = -points[j].y;
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function segmentsIntersect(
    p0x: number,
    p0y: number,
    p1x: number,
    p1y: number,
    p2x: number,
    p2y: number,
    p3x: number,
    p3y: number
  ) {
    const s1x = p1x - p0x;
    const s1y = p1y - p0y;
    const s2x = p3x - p2x;
    const s2y = p3y - p2y;
    const denom = -s2x * s1y + s1x * s2y;
    if (Math.abs(denom) < 1e-10) return false;
    const s = (-s1y * (p0x - p2x) + s1x * (p0y - p2y)) / denom;
    const t = (s2x * (p0y - p2y) - s2y * (p0x - p2x)) / denom;
    return s > 0.001 && s < 0.999 && t > 0.001 && t < 0.999;
  }

  function rayCrossesPolygon(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    segIdx: number
  ) {
    for (let j = 0; j < segmentCount; j++) {
      if (j === segIdx || j === segIdx - 1 || j === segIdx + 1) continue;
      if (j === 0 && segIdx === segmentCount - 1) continue;
      if (segIdx === 0 && j === segmentCount - 1) continue;
      const ex = points[j].x;
      const ey = -points[j].y;
      const fx = points[j + 1].x;
      const fy = -points[j + 1].y;
      if (segmentsIntersect(fromX, fromY, toX, toY, ex, ey, fx, fy)) {
        return true;
      }
    }
    return false;
  }

  function labelPosition(a: Point, b: Point, segIdx: number, label: string) {
    const mx = (a.x + b.x) / 2;
    const my = (-a.y + -b.y) / 2;

    const dx = b.x - a.x;
    const dy = -b.y - -a.y;
    const segLen = Math.sqrt(dx * dx + dy * dy) || 1;
    let outNx = -dy / segLen;
    let outNy = dx / segLen;

    const probe = scale * 0.01;
    if (isInsidePolygon(mx + outNx * probe, my + outNy * probe)) {
      outNx = -outNx;
      outNy = -outNy;
    }
    const inNx = -outNx;
    const inNy = -outNy;

    const isHorizEdge = Math.abs(outNy) > Math.abs(outNx);
    const minOff = isHorizEdge ? scale * 0.04 : scale * 0.065;
    const step = scale * 0.015;

    for (let mult = 0; mult <= 20; mult++) {
      const off = minOff + step * mult;
      const cx = mx + outNx * off;
      const cy = my + outNy * off;
      if (!hasCollision(cx, cy, label, segIdx) && !rayCrossesPolygon(mx, my, cx, cy, segIdx)) {
        return { x: cx, y: cy };
      }
    }

    for (let mult = 0; mult <= 20; mult++) {
      const off = minOff + step * mult;
      const cx = mx + inNx * off;
      const cy = my + inNy * off;
      if (!hasCollision(cx, cy, label, segIdx) && !rayCrossesPolygon(mx, my, cx, cy, segIdx)) {
        return { x: cx, y: cy };
      }
    }

    let ax = dx / segLen;
    let ay = dy / segLen;
    if (isInsidePolygon(mx + ax * probe, my + ay * probe)) {
      ax = -ax;
      ay = -ay;
    }
    for (let mult = 0; mult <= 20; mult++) {
      const off = minOff + step * mult;
      const cx = mx + ax * off;
      const cy = my + ay * off;
      if (!hasCollision(cx, cy, label, segIdx) && !rayCrossesPolygon(mx, my, cx, cy, segIdx)) {
        return { x: cx, y: cy };
      }
    }

    const off = minOff;
    return { x: mx + outNx * off, y: my + outNy * off };
  }

  const sectionHeight = focusedStation ? vbH * 0.25 : 0;
  const totalVbH = vbH + sectionHeight;
  const sectionTop = vbY + vbH;
  const sectionGap = vbH * 0.02;

  return (
    <svg
      className="polygon-svg"
      viewBox={`${vbX} ${vbY} ${vbW} ${totalVbH}`}
      preserveAspectRatio={focusedStation ? 'xMidYMin meet' : 'xMidYMid meet'}
    >
      <polygon
        points={polyPoints}
        fill={closed ? 'rgba(100, 149, 237, 0.15)' : 'none'}
        stroke="white"
        strokeWidth={scale * 0.002}
        strokeLinejoin="round"
      />
      {!closed && points.length >= 3 && (
        <line
          x1={points[points.length - 1].x}
          y1={-points[points.length - 1].y}
          x2={points[0].x}
          y2={-points[0].y}
          stroke="#E14141"
          strokeWidth={scale * 0.002}
          strokeDasharray={`${scale * 0.015} ${scale * 0.01}`}
        />
      )}
      {Array.from({ length: segmentCount }).map((_, i) => {
        const a = points[i];
        const b = points[i + 1];
        const segLen = Math.sqrt(Math.pow(b.x - a.x, 2) + Math.pow(b.y - a.y, 2));
        const label = formatInches(segLen);
        const pos = labelPosition(a, b, i, label);
        if (
          activeTab !== 'perimeter' &&
          activeTab !== 'flatness' &&
          activeTab !== 'visual' &&
          closed &&
          isInsidePolygon(pos.x, pos.y)
        )
          return null;
        return (
          <text
            key={`lbl-${i}`}
            data-segment-index={i}
            x={pos.x}
            y={pos.y}
            fontSize={fontSize}
            fill={selectedIndex === i ? '#FFD700' : 'white'}
            textAnchor="middle"
            dominantBaseline="middle"
            style={{ cursor: activeTab === 'perimeter' ? 'pointer' : undefined }}
            onClick={
              activeTab === 'perimeter'
                ? (e) => {
                    e.stopPropagation();
                    const svg = (e.target as SVGElement).closest('svg');
                    if (!svg) return;
                    const rect = svg.getBoundingClientRect();
                    const pixelX = e.clientX - rect.left;
                    const pixelY = e.clientY - rect.top;
                    onSegmentClick(i, pixelX, pixelY);
                  }
                : undefined
            }
          >
            {label}
          </text>
        );
      })}
      {selectedIndex !== null && selectedIndex >= 0 && selectedIndex < segmentCount && (
        <line
          x1={points[selectedIndex].x}
          y1={-points[selectedIndex].y}
          x2={points[selectedIndex + 1].x}
          y2={-points[selectedIndex + 1].y}
          stroke="#FFD700"
          strokeWidth={scale * 0.005}
          strokeLinecap="round"
        />
      )}
      <circle
        cx={points[0].x}
        cy={-points[0].y}
        r={scale * 0.008}
        fill="#22c55e"
        stroke="#fff"
        strokeWidth={scale * 0.002}
      />
      {activeTab !== 'shopping' &&
        !focusedStation &&
        (activeTab === 'joists' ||
          activeTab === 'perimeter' ||
          activeTab === 'lighting' ||
          showJoists) &&
        joistGroups.map((group, gi) => {
          const spacingInches = parseImperialToInches(group.spacing || '');
          const perpOffsetInches = parseImperialToInches(group.perpOffset || '');
          const paraOffsetInches = parseImperialToInches(group.paraOffset || '');
          const thicknessInches = parseImperialToInches(group.thickness || '');
          const lengthInches = parseImperialToInches(group.length || '');
          const count = parseInt(group.count, 10) || 0;
          if (spacingInches <= 0 || count <= 0) return null;

          const isEW = group.direction === 'E-W';
          const origin = points[0];

          const joistLines: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
          for (let j = 0; j < count; j++) {
            const perpDist = perpOffsetInches + j * spacingInches;
            if (isEW) {
              const y = origin.y + perpDist;
              const x1 = origin.x + paraOffsetInches;
              const x2 = lengthInches > 0 ? x1 + lengthInches : origin.x + 10000;
              joistLines.push({ x1, y1: y, x2, y2: y, key: `joist-${gi}-${j}` });
            } else {
              const x = origin.x + perpDist;
              const y1 = origin.y + paraOffsetInches;
              const y2 = lengthInches > 0 ? y1 + lengthInches : origin.y + 10000;
              joistLines.push({ x1: x, y1, x2: x, y2, key: `joist-${gi}-${j}` });
            }
          }

          const sw = thicknessInches > 0 ? thicknessInches : scale * 0.003;

          const color = focusedJoistGroup === gi ? '#22c55e' : '#E14141';

          return joistLines.map((jl) => (
            <line
              key={jl.key}
              x1={jl.x1}
              y1={-jl.y1}
              x2={jl.x2}
              y2={-jl.y2}
              stroke={color}
              strokeWidth={sw}
              strokeDasharray={`${scale * 0.01} ${scale * 0.006}`}
              strokeLinecap="butt"
            />
          ));
        })}
      {(activeTab === 'flatness' || activeTab === 'visual') &&
        (() => {
          const origin = points[0];
          const { perpStations, paraStations } = flatnessStations;
          if (perpStations.length === 0 || paraStations.length === 0) return null;

          const heatmapImage =
            activeTab === 'visual' && heatmapDataUrl && !focusedStation ? (
              <>
                <defs>
                  <clipPath id="room-clip">
                    <polygon points={polyPoints} />
                  </clipPath>
                </defs>
                <image
                  href={heatmapDataUrl.dataUrl}
                  x={origin.x + heatmapDataUrl.bounds.perpMin}
                  y={-(origin.y + heatmapDataUrl.bounds.paraMax)}
                  width={heatmapDataUrl.bounds.perpMax - heatmapDataUrl.bounds.perpMin}
                  height={heatmapDataUrl.bounds.paraMax - heatmapDataUrl.bounds.paraMin}
                  preserveAspectRatio="none"
                  clipPath="url(#room-clip)"
                  style={{ pointerEvents: 'none' }}
                />
              </>
            ) : null;

          let allVals: number[] = [];
          let globalMin = Infinity;
          const colMins: Record<number, number> = {};
          const rowMins: Record<number, number> = {};
          for (const perp of perpStations) {
            for (const para of paraStations) {
              const key = `${perp},${para}`;
              const v = parseFloat(flatnessMeasurements[key]);
              if (!isNaN(v) && v > 0) {
                allVals.push(v);
                if (v < globalMin) globalMin = v;
                if (colMins[para] === undefined || v < colMins[para]) colMins[para] = v;
                if (rowMins[perp] === undefined || v < rowMins[perp]) rowMins[perp] = v;
              }
            }
          }
          const hasData = allVals.length > 0;

          function shimRef(perp: number, para: number): number {
            if (focusedStation) {
              let focusMin = Infinity;
              if (focusedStation.type === 'parallel') {
                const fixedPara = paraStations[focusedStation.index];
                for (const p of perpStations) {
                  const v = parseFloat(flatnessMeasurements[`${p},${fixedPara}`]);
                  if (!isNaN(v) && v > 0 && v < focusMin) focusMin = v;
                }
              } else {
                const fixedPerp = perpStations[focusedStation.index];
                for (const p of paraStations) {
                  const v = parseFloat(flatnessMeasurements[`${fixedPerp},${p}`]);
                  if (!isNaN(v) && v > 0 && v < focusMin) focusMin = v;
                }
              }
              return focusMin === Infinity ? globalMin : focusMin;
            }
            if (directionFilter === 'ns') return colMins[para] ?? globalMin;
            if (directionFilter === 'ew') return rowMins[perp] ?? globalMin;
            return globalMin;
          }

          function shimBadgeColor(shimLabel: string): string {
            if (shimLabel.includes('1/8')) return '#1565c0';
            if (shimLabel.includes('1/4')) return '#00695c';
            if (shimLabel.includes('3/8')) return '#e65100';
            if (shimLabel.includes('1/2')) return '#b71c1c';
            if (shimLabel.includes('5/8')) return '#4a148c';
            if (shimLabel.includes('3/4')) return '#880e4f';
            if (shimLabel.includes('7/8')) return '#1a237e';
            return '#37474f';
          }

          function roundToEighth(val: number): string {
            const eighths = Math.ceil(val * 8);
            if (eighths === 0) return '0';
            const whole = Math.floor(eighths / 8);
            const rem = eighths % 8;
            const fracs: Record<number, string> = {
              1: '1/8',
              2: '1/4',
              3: '3/8',
              4: '1/2',
              5: '5/8',
              6: '3/4',
              7: '7/8',
            };
            if (rem === 0) return `${whole}"`;
            if (whole === 0) return `${fracs[rem]}"`;
            return `${whole} ${fracs[rem]}"`;
          }

          const dotR = scale * 0.006;
          const labelFs = scale * 0.022;
          const rawLabelFs = scale * 0.018;

          return (
            <>
              {heatmapImage}
              {perpStations.map((perp, perpIdx) =>
                paraStations.map((para, paraIdx) => {
                  if (focusedStation) {
                    if (focusedStation.type === 'parallel' && paraIdx !== focusedStation.index)
                      return null;
                    if (focusedStation.type === 'perpendicular' && perpIdx !== focusedStation.index)
                      return null;
                  }
                  const sx = origin.x + perp;
                  const sy = origin.y + para;
                  if (!isInsidePolygon(sx, -sy)) return null;
                  const key = `${perp},${para}`;
                  const raw = flatnessMeasurements[key] || '';

                  let shimLabel = '';
                  if (hasData && raw) {
                    const v = parseFloat(raw);
                    if (!isNaN(v) && v > 0) {
                      const shimVal = roundToEighth(v - shimRef(perp, para));
                      if (shimVal !== '0') {
                        shimLabel = shimVal;
                      } else if (focusedStation) {
                        shimLabel = '0';
                      }
                    }
                  }

                  const showRawLabel = !focusedStation;
                  const showShimLabel = true;

                  return (
                    <g key={`station-${key}`}>
                      <circle
                        data-station-key={key}
                        cx={sx}
                        cy={-sy}
                        r={dotR}
                        fill="#a855f7"
                        stroke="#fff"
                        strokeWidth={scale * 0.001}
                        style={{ cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const svg = (e.target as SVGElement).closest('svg');
                          if (!svg) return;
                          const rect = svg.getBoundingClientRect();
                          const svgPt = svg.createSVGPoint();
                          svgPt.x = e.clientX;
                          svgPt.y = e.clientY;
                          const screenCTM = svg.getScreenCTM();
                          if (!screenCTM) return;
                          const pixelX = e.clientX - rect.left;
                          const pixelY = e.clientY - rect.top;
                          onStationClick(key, pixelX, pixelY);
                        }}
                      />
                      {showRawLabel &&
                        raw &&
                        !(activeTab === 'visual' && hideLabels) &&
                        (() => {
                          const txt = formatInches(parseFloat(raw));
                          const pad = scale * 0.003;
                          const rw = txt.length * rawLabelFs * 0.6 + pad * 2;
                          const rh = rawLabelFs * 1.5;
                          const tx = sx + dotR + scale * 0.003;
                          const ty = -sy;
                          return (
                            <>
                              <rect
                                x={tx - pad}
                                y={ty - rh / 2}
                                width={rw}
                                height={rh}
                                fill="#283593"
                                rx={scale * 0.002}
                                style={{ pointerEvents: 'none' }}
                              />
                              <text
                                x={tx}
                                y={ty}
                                fontSize={rawLabelFs}
                                fill="white"
                                textAnchor="start"
                                dominantBaseline="middle"
                                style={{ pointerEvents: 'none' }}
                              >
                                {txt}
                              </text>
                            </>
                          );
                        })()}
                      {showShimLabel &&
                        shimLabel &&
                        !(activeTab === 'visual' && hideLabels) &&
                        (() => {
                          const pad = scale * 0.004;
                          const rw = shimLabel.length * labelFs * 0.65 + pad * 2;
                          const rh = labelFs * 1.5;
                          const tx = sx;
                          const ty = -sy - dotR - scale * 0.005;
                          return (
                            <>
                              <rect
                                x={tx - rw / 2}
                                y={ty - rh}
                                width={rw}
                                height={rh}
                                fill={
                                  focusedStation
                                    ? shimLabel === '0'
                                      ? '#dc2626'
                                      : '#16a34a'
                                    : shimBadgeColor(shimLabel)
                                }
                                rx={scale * 0.002}
                                style={{ pointerEvents: 'none' }}
                              />
                              <text
                                x={tx}
                                y={ty - rh * 0.2}
                                fontSize={labelFs}
                                fill="white"
                                fontWeight="bold"
                                textAnchor="middle"
                                dominantBaseline="auto"
                              >
                                {shimLabel}
                              </text>
                            </>
                          );
                        })()}
                    </g>
                  );
                })
              )}
              {activeTab === 'visual' &&
                showWaypoints &&
                (() => {
                  const rawGrid = buildGrid(perpStations, paraStations, flatnessMeasurements);
                  const waypoints = computeWaypoints(
                    rawGrid,
                    directionFilter as 'both' | 'ns' | 'ew'
                  );
                  const tilt = computeTiltArrow(rawGrid);
                  const wpR = scale * 0.012;
                  const wpFs = scale * 0.016;
                  const tagFs = scale * 0.014;

                  return (
                    <>
                      {waypoints.map((wp) => {
                        const wx = origin.x + wp.perpInches;
                        const wy = -(origin.y + wp.paraInches);
                        const tagW = wp.label.length * tagFs * 0.7 + scale * 0.008;
                        const tagH = tagFs * 1.6;
                        return (
                          <g key={wp.label} style={{ pointerEvents: 'none' }}>
                            <circle
                              cx={wx}
                              cy={wy}
                              r={wpR}
                              fill={wp.color}
                              fillOpacity={0.85}
                              stroke="#fff"
                              strokeWidth={scale * 0.003}
                            />
                            <text
                              x={wx}
                              y={wy + wpFs * 0.1}
                              fontSize={wpFs}
                              fill="#fff"
                              textAnchor="middle"
                              dominantBaseline="central"
                            >
                              {wp.symbol}
                            </text>
                            <rect
                              x={wx - tagW / 2}
                              y={wy + wpR + scale * 0.003}
                              width={tagW}
                              height={tagH}
                              rx={scale * 0.003}
                              fill={wp.color}
                              fillOpacity={0.9}
                            />
                            <text
                              x={wx}
                              y={wy + wpR + scale * 0.003 + tagH * 0.55}
                              fontSize={tagFs}
                              fill="#fff"
                              fontWeight="bold"
                              textAnchor="middle"
                              dominantBaseline="central"
                            >
                              {wp.label}
                            </text>
                          </g>
                        );
                      })}
                      {tilt &&
                        !focusedStation &&
                        (() => {
                          const x1 = origin.x + tilt.perpFrom;
                          const y1 = -(origin.y + tilt.paraFrom);
                          const x2 = origin.x + tilt.perpTo;
                          const y2 = -(origin.y + tilt.paraTo);
                          const mx = (x1 + x2) / 2;
                          const my = Math.min(y1, y2) - scale * 0.01;
                          return (
                            <g style={{ pointerEvents: 'none' }}>
                              <defs>
                                <marker
                                  id="tilt-arrow"
                                  markerWidth="8"
                                  markerHeight="6"
                                  refX="8"
                                  refY="3"
                                  orient="auto"
                                >
                                  <path d="M0,0 L8,3 L0,6 Z" fill="#fbbf24" />
                                </marker>
                              </defs>
                              <line
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke="#fbbf24"
                                strokeWidth={scale * 0.005}
                                markerEnd="url(#tilt-arrow)"
                              />
                              <text
                                x={mx}
                                y={my}
                                fontSize={tagFs}
                                fill="#fbbf24"
                                fontWeight="bold"
                                textAnchor="middle"
                                dominantBaseline="auto"
                              >
                                TILT
                              </text>
                            </g>
                          );
                        })()}
                    </>
                  );
                })()}
            </>
          );
        })()}
      {activeTab === 'shopping' &&
        layoutPieces.length > 0 &&
        (() => {
          return (
            <>
              <defs>
                <clipPath id="layout-clip">
                  <polygon points={polyPoints} />
                </clipPath>
              </defs>
              <g clipPath="url(#layout-clip)">
                {layoutPieces.map((piece, idx) => (
                  <rect
                    key={`layout-${idx}`}
                    x={piece.x}
                    y={-(piece.y + piece.height)}
                    width={piece.width}
                    height={piece.height}
                    fill="rgba(255,255,255,0.12)"
                    stroke="rgba(255,255,255,0.6)"
                    strokeWidth={scale * 0.002}
                    style={{ pointerEvents: 'none' }}
                  />
                ))}
              </g>
            </>
          );
        })()}
      {activeTab === 'lighting' &&
        lights.length > 0 &&
        (() => {
          const lightR = scale * 0.012;
          const labelFs = scale * 0.018;
          const statusColors: Record<string, string> = {
            'not-started': '#888',
            wired: '#eab308',
            installed: '#3b82f6',
            tested: '#22c55e',
          };
          return lights.map((light) => {
            const cx = light.x;
            const cy = -light.y;
            const color = statusColors[light.status] || '#888';
            return (
              <g key={`light-${light.id}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={lightR}
                  fill={color}
                  fillOpacity={0.3}
                  stroke={color}
                  strokeWidth={scale * 0.003}
                />
                <circle cx={cx} cy={cy} r={scale * 0.004} fill={color} />
                <text
                  x={cx}
                  y={cy - lightR - scale * 0.005}
                  textAnchor="middle"
                  fill="white"
                  fontSize={labelFs}
                  dominantBaseline="auto"
                >
                  {light.position}
                </text>
              </g>
            );
          });
        })()}
      {focusedStation &&
        (activeTab === 'flatness' || activeTab === 'visual') &&
        (() => {
          const { perpStations, paraStations } = flatnessStations;
          if (perpStations.length === 0 || paraStations.length === 0) return null;

          const isParallel = focusedStation.type === 'parallel';
          const stationValues: { pos: number; raw: number }[] = [];

          if (isParallel) {
            const fixedPara = paraStations[focusedStation.index];
            for (const perp of perpStations) {
              const v = parseFloat(flatnessMeasurements[`${perp},${fixedPara}`]);
              if (!isNaN(v) && v > 0) stationValues.push({ pos: perp, raw: v });
            }
          } else {
            const fixedPerp = perpStations[focusedStation.index];
            for (const para of paraStations) {
              const v = parseFloat(flatnessMeasurements[`${fixedPerp},${para}`]);
              if (!isNaN(v) && v > 0) stationValues.push({ pos: para, raw: v });
            }
          }

          if (stationValues.length === 0) return null;

          const maxRaw = Math.max(...stationValues.map((sv) => sv.raw));

          const secLeft = vbX + vbW * 0.08;
          const secRight = vbX + vbW * 0.92;
          const secW = secRight - secLeft;
          const secLabelFs = scale * 0.016;

          const secAreaTop = sectionTop + sectionGap + secLabelFs * 3;
          const secAreaBottom = sectionTop + sectionGap + sectionHeight * 0.72;
          const secUsableH = secAreaBottom - secAreaTop;
          const labelAreaTop = secAreaBottom + scale * 0.005;

          const minPos = Math.min(...stationValues.map((sv) => sv.pos));
          const maxPos = Math.max(...stationValues.map((sv) => sv.pos));
          const posRange = maxPos - minPos || 1;

          const toSecX = (pos: number) => secLeft + ((pos - minPos) / posRange) * secW;

          function roundToEighth(val: number): string {
            const eighths = Math.ceil(val * 8);
            if (eighths === 0) return '0';
            const whole = Math.floor(eighths / 8);
            const rem = eighths % 8;
            const fracs: Record<number, string> = {
              1: '1/8',
              2: '1/4',
              3: '3/8',
              4: '1/2',
              5: '5/8',
              6: '3/4',
              7: '7/8',
            };
            if (rem === 0) return `${whole}"`;
            if (whole === 0) return `${fracs[rem]}"`;
            return `${whole} ${fracs[rem]}"`;
          }

          if (!isParallel) {
            const joistWidth = scale * 0.012;
            const minRaw = Math.min(...stationValues.map((sv) => sv.raw));
            const maxOverhang = maxRaw - minRaw;
            const nominalDepth = 12;
            const visibleInches = 4;
            const cropTopInch = nominalDepth - visibleInches;
            const visibleSpan = visibleInches + maxOverhang;
            const inchToSvg = secUsableH / visibleSpan;
            const joistTopY = secAreaTop - cropTopInch * inchToSvg;

            return (
              <g>
                <defs>
                  <clipPath id="cs-clip-ns">
                    <rect x={vbX} y={secAreaTop} width={vbW} height={vbH} />
                  </clipPath>
                </defs>
                <line
                  x1={secLeft - vbW * 0.02}
                  y1={sectionTop + sectionGap}
                  x2={secRight + vbW * 0.02}
                  y2={sectionTop + sectionGap}
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth={scale * 0.001}
                />
                <text
                  x={vbX + vbW * 0.5}
                  y={sectionTop + sectionGap + secLabelFs * 1.2}
                  fontSize={secLabelFs}
                  fill="#aaa"
                  textAnchor="middle"
                  dominantBaseline="hanging"
                >
                  N-S Section (looking across joists)
                </text>
                <line
                  x1={secLeft - vbW * 0.02}
                  y1={secAreaTop}
                  x2={secRight + vbW * 0.02}
                  y2={secAreaTop}
                  stroke="#888"
                  strokeWidth={scale * 0.002}
                  strokeDasharray={`${scale * 0.004} ${scale * 0.003}`}
                />
                <g clipPath="url(#cs-clip-ns)">
                  {stationValues.map((sv, si) => {
                    const cx = toSecX(sv.pos);
                    const overhang = maxRaw - sv.raw;
                    const rectTop = joistTopY + overhang * inchToSvg;
                    const rectH = nominalDepth * inchToSvg;
                    const diff = sv.raw - minRaw;
                    const label = roundToEighth(diff);
                    const bgColor = diff === 0 ? '#dc2626' : '#16a34a';
                    const labelW = label.length * secLabelFs * 0.6 + scale * 0.006;
                    const labelH = secLabelFs * 1.4;

                    const jagH = scale * 0.004;
                    const left = cx - joistWidth / 2;
                    const right = cx + joistWidth / 2;
                    const mid = cx;
                    const bot = rectTop + rectH;
                    const jagPts = `${left},${rectTop} ${mid},${rectTop + jagH} ${right},${rectTop} ${right},${bot} ${left},${bot}`;

                    return (
                      <g key={`sec-joist-${si}`}>
                        <polygon
                          points={jagPts}
                          fill="rgba(139, 92, 46, 0.6)"
                          stroke="#d4a06a"
                          strokeWidth={scale * 0.001}
                          strokeLinejoin="round"
                        />
                        <rect
                          x={cx - labelW / 2}
                          y={labelAreaTop}
                          width={labelW}
                          height={labelH}
                          fill={bgColor}
                          rx={scale * 0.002}
                        />
                        <text
                          x={cx}
                          y={labelAreaTop + labelH * 0.7}
                          fontSize={secLabelFs}
                          fill="white"
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="auto"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}
                  {(() => {
                    const refBottomY = joistTopY + (nominalDepth + maxOverhang) * inchToSvg;
                    return (
                      <line
                        x1={secLeft - vbW * 0.02}
                        y1={refBottomY}
                        x2={secRight + vbW * 0.02}
                        y2={refBottomY}
                        stroke="#fbbf24"
                        strokeWidth={scale * 0.002}
                        strokeDasharray={`${scale * 0.008} ${scale * 0.005}`}
                      />
                    );
                  })()}
                </g>
              </g>
            );
          } else {
            const minRaw = Math.min(...stationValues.map((sv) => sv.raw));
            const maxOverhang = maxRaw - minRaw;
            const nominalDepth = 12;
            const visibleInches = 4;
            const cropTopInch = nominalDepth - visibleInches;
            const visibleSpan = visibleInches + maxOverhang;
            const inchToSvg = secUsableH / visibleSpan;
            const joistTopY = secAreaTop - cropTopInch * inchToSvg;

            return (
              <g>
                <defs>
                  <clipPath id="cs-clip-ew">
                    <rect x={vbX} y={secAreaTop} width={vbW} height={vbH} />
                  </clipPath>
                </defs>
                <line
                  x1={secLeft - vbW * 0.02}
                  y1={sectionTop + sectionGap}
                  x2={secRight + vbW * 0.02}
                  y2={sectionTop + sectionGap}
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth={scale * 0.001}
                />
                <text
                  x={vbX + vbW * 0.5}
                  y={sectionTop + sectionGap + secLabelFs * 1.2}
                  fontSize={secLabelFs}
                  fill="#aaa"
                  textAnchor="middle"
                  dominantBaseline="hanging"
                >
                  E-W Section (along one joist)
                </text>
                <line
                  x1={secLeft - vbW * 0.02}
                  y1={secAreaTop}
                  x2={secRight + vbW * 0.02}
                  y2={secAreaTop}
                  stroke="#888"
                  strokeWidth={scale * 0.002}
                  strokeDasharray={`${scale * 0.004} ${scale * 0.003}`}
                />
                <g clipPath="url(#cs-clip-ew)">
                  {stationValues.length > 1 &&
                    stationValues.map((sv, si) => {
                      if (si === stationValues.length - 1) return null;
                      const next = stationValues[si + 1];
                      const x1 = toSecX(sv.pos);
                      const x2 = toSecX(next.pos);
                      const overhang1 = maxRaw - sv.raw;
                      const overhang2 = maxRaw - next.raw;
                      const bottomY1 = joistTopY + (nominalDepth + overhang1) * inchToSvg;
                      const bottomY2 = joistTopY + (nominalDepth + overhang2) * inchToSvg;

                      const jagH = scale * 0.004;
                      const segW = x2 - x1;
                      const nJags = Math.max(2, Math.round(segW / (scale * 0.012)));
                      let jagTopPts = '';
                      for (let j = 0; j <= nJags; j++) {
                        const px = x1 + (j / nJags) * segW;
                        const py = joistTopY + (j % 2 === 0 ? 0 : jagH);
                        jagTopPts += `${px},${py} `;
                      }
                      const pts = `${jagTopPts}${x2},${bottomY2} ${x1},${bottomY1}`;

                      return (
                        <polygon
                          key={`sec-joist-seg-${si}`}
                          points={pts}
                          fill="rgba(139, 92, 46, 0.6)"
                          stroke="#d4a06a"
                          strokeWidth={scale * 0.001}
                          strokeLinejoin="round"
                        />
                      );
                    })}
                  {stationValues.map((sv, si) => {
                    const cx = toSecX(sv.pos);
                    const overhang = maxRaw - sv.raw;
                    const bottomY = joistTopY + (nominalDepth + overhang) * inchToSvg;
                    const diff = sv.raw - minRaw;
                    const label = roundToEighth(diff);
                    const bgColor = diff === 0 ? '#dc2626' : '#16a34a';
                    const labelW = label.length * secLabelFs * 0.6 + scale * 0.006;
                    const labelH = secLabelFs * 1.4;

                    return (
                      <g key={`sec-pt-${si}`}>
                        <circle
                          cx={cx}
                          cy={bottomY}
                          r={scale * 0.004}
                          fill="#fff"
                          stroke="#000"
                          strokeWidth={scale * 0.001}
                        />
                        <rect
                          x={cx - labelW / 2}
                          y={labelAreaTop}
                          width={labelW}
                          height={labelH}
                          fill={bgColor}
                          rx={scale * 0.002}
                        />
                        <text
                          x={cx}
                          y={labelAreaTop + labelH * 0.7}
                          fontSize={secLabelFs}
                          fill="white"
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="auto"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}
                  {(() => {
                    const refBottomY = joistTopY + (nominalDepth + maxOverhang) * inchToSvg;
                    return (
                      <line
                        x1={secLeft - vbW * 0.02}
                        y1={refBottomY}
                        x2={secRight + vbW * 0.02}
                        y2={refBottomY}
                        stroke="#fbbf24"
                        strokeWidth={scale * 0.002}
                        strokeDasharray={`${scale * 0.008} ${scale * 0.005}`}
                      />
                    );
                  })()}
                </g>
              </g>
            );
          }
        })()}
    </svg>
  );
}

interface JoistGroup {
  direction: string;
  count: string;
  spacing: string;
  perpOffset: string;
  paraOffset: string;
  length: string;
  thickness: string;
}

function App() {
  const [inputs, setInputs] = useState<string[]>([]);
  const [points, setPoints] = useState<Point[]>([]);
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState('');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projects, setProjects] = useState<main.Project[]>([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [renamingProject, setRenamingProject] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [joistGroups, setJoistGroups] = useState<JoistGroup[]>([]);
  const [focusedJoistGroup, setFocusedJoistGroup] = useState<number | null>(null);
  const [originModalIndex, setOriginModalIndex] = useState<number | null>(null);
  const [parallelStations, setParallelStations] = useState<string[]>([]);
  const [perpendicularStations, setPerpendicularStations] = useState<string[]>([]);
  const [flatnessMeasurements, setFlatnessMeasurements] = useState<Record<string, string>>({});
  const [showJoists, setShowJoists] = useState(true);
  const [focusedStation, setFocusedStation] = useState<{
    type: 'parallel' | 'perpendicular';
    index: number;
  } | null>(null);

  const [vizSettings, setVizSettings] = useState<AnalysisSettings>({
    analysis: 'raw',
    reference: 'median',
    interpolation: 'bilinear',
    toleranceInches: 0.125,
    showContours: false,
    hideLabels: false,
    showWaypoints: false,
    directionFilter: 'both',
  });

  const [shoppingMaterial, setShoppingMaterial] = useState<MaterialType>('beadboard');
  const [shoppingCentering, setShoppingCentering] = useState<CenteringMode>('center-piece');
  const [lights, setLights] = useState<LightFixture[]>(DEFAULT_LIGHTS);

  const layoutResult: LayoutResult | null = useMemo(() => {
    if (activeTab !== 'shopping' || !closed || points.length < 3) return null;
    const xs = points.map((p) => p.x);
    const refWallWidth = Math.max(...xs) - Math.min(...xs);
    return computeLayout(points, shoppingMaterial, shoppingCentering, refWallWidth);
  }, [activeTab, closed, points, shoppingMaterial, shoppingCentering]);

  const heatmapResult = useMemo(() => {
    if (activeTab !== 'visual') return null;
    const perpS = perpendicularStations
      .filter((s) => s.trim() !== '')
      .map((s) => parseImperialToInches(s));
    const paraS = parallelStations
      .filter((s) => s.trim() !== '')
      .map((s) => parseImperialToInches(s));
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const origin = points.length > 0 ? points[0] : { x: 0, y: 0 };
    const polyBounds =
      points.length >= 3
        ? {
            perpMin: Math.min(...xs) - origin.x,
            perpMax: Math.max(...xs) - origin.x,
            paraMin: Math.min(...ys) - origin.y,
            paraMax: Math.max(...ys) - origin.y,
          }
        : undefined;
    return getHeatmapInfo(perpS, paraS, flatnessMeasurements, vizSettings, polyBounds);
  }, [
    activeTab,
    perpendicularStations,
    parallelStations,
    flatnessMeasurements,
    vizSettings,
    points,
  ]);

  const [editingStation, setEditingStation] = useState<{
    key: string;
    x: number;
    y: number;
  } | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [editingSegment, setEditingSegment] = useState<{
    index: number;
    x: number;
    y: number;
  } | null>(null);
  const [editingSegmentValue, setEditingSegmentValue] = useState('');
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joistSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flatnessSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vizSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lightingSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedProjectRef = useRef<number | null>(null);

  const loadProjects = useCallback(() => {
    ListProjects().then((list) => {
      if (list) setProjects(list);
    });
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    LoadPrefs().then((prefs) => {
      setProjectId(prefs?.projectId || 1);
      setActiveTab(prefs?.activeTab || 'perimeter');
    });
  }, []);

  useEffect(() => {
    if (projectId === null || activeTab === null) return;
    SavePrefs({ projectId, activeTab });
  }, [projectId, activeTab]);

  useEffect(() => {
    if (projectId === null) return;
    GetProject(projectId).then((p) => {
      if (p) {
        setProjectName(p.name);
      }
    });
  }, [projectId]);

  useEffect(() => {
    if (projectId === null) return;
    const loadData = () => {
      setLoaded(false);
      loadedProjectRef.current = null;
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      if (joistSaveTimer.current) {
        clearTimeout(joistSaveTimer.current);
        joistSaveTimer.current = null;
      }
      if (flatnessSaveTimer.current) {
        clearTimeout(flatnessSaveTimer.current);
        flatnessSaveTimer.current = null;
      }
      if (vizSaveTimer.current) {
        clearTimeout(vizSaveTimer.current);
        vizSaveTimer.current = null;
      }
      if (lightingSaveTimer.current) {
        clearTimeout(lightingSaveTimer.current);
        lightingSaveTimer.current = null;
      }
      const loadingProjectId = projectId;
      LoadSegments(projectId).then((saved) => {
        if (loadingProjectId !== projectId) return;
        if (saved && saved.length > 0) {
          setInputs(saved.map((s) => formatSegmentRaw(s.direction, s.length)));
        } else {
          setInputs(["E 20'", "N 15'", "W 20'", "S 15'"]);
        }
        loadedProjectRef.current = loadingProjectId;
        setLoaded(true);
      });
      LoadJoists(projectId).then((saved) => {
        if (loadingProjectId !== projectId) return;
        if (saved && saved.length > 0) {
          setJoistGroups(
            saved.map((g) => ({
              direction: g.direction || 'E-W',
              count: String(g.count),
              spacing: g.spacing,
              perpOffset: g.perpOffset || (g as unknown as Record<string, string>).offset || '',
              paraOffset: g.paraOffset || '',
              length: g.length || '',
              thickness: g.thickness || '',
            }))
          );
        } else {
          setJoistGroups([
            {
              direction: 'E-W',
              count: '',
              spacing: '16"',
              perpOffset: '',
              paraOffset: '',
              length: '',
              thickness: '1.5"',
            },
          ]);
        }
      });
      LoadFlatness(projectId).then((saved) => {
        if (loadingProjectId !== projectId) return;
        if (saved) {
          setParallelStations(saved.parallelStations || []);
          setPerpendicularStations(saved.perpendicularStations || []);
          setFlatnessMeasurements(saved.measurements || {});
        } else {
          setParallelStations(["1'", "5'", "9'", "12'"]);
          setPerpendicularStations([]);
          setFlatnessMeasurements({});
        }
      });
      LoadVizSettings(projectId).then((saved) => {
        if (loadingProjectId !== projectId) return;
        if (saved) {
          setVizSettings({
            analysis: (saved.analysis as AnalysisSettings['analysis']) || 'raw',
            reference: (saved.reference as AnalysisSettings['reference']) || 'median',
            interpolation: (saved.interpolation as AnalysisSettings['interpolation']) || 'bilinear',
            toleranceInches: saved.toleranceInches || 0.125,
            showContours: saved.showContours ?? false,
            hideLabels: saved.hideLabels ?? false,
            showWaypoints: saved.showWaypoints ?? false,
            directionFilter:
              (saved.directionFilter as AnalysisSettings['directionFilter']) || 'both',
          });
        } else {
          setVizSettings({
            analysis: 'raw',
            reference: 'median',
            interpolation: 'bilinear',
            toleranceInches: 0.125,
            showContours: false,
            hideLabels: false,
            showWaypoints: false,
            directionFilter: 'both',
          });
        }
      });
      LoadLighting(projectId).then((saved) => {
        if (loadingProjectId !== projectId) return;
        if (saved && saved.length > 0) {
          const merged = saved.map((s) => {
            const def = DEFAULT_LIGHTS.find((d) => d.id === s.id);
            return {
              ...s,
              x: def?.x ?? s.x ?? 0,
              y: def?.y ?? s.y ?? 0,
            };
          });
          setLights(merged);
        } else {
          setLights(DEFAULT_LIGHTS);
        }
      });
    };
    loadData();
  }, [projectId]);

  useEffect(() => {
    const lastGeo = { x: 0, y: 0, w: 0, h: 0 };
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const checkGeometry = async () => {
      try {
        const { x, y } = await WindowGetPosition();
        const { w, h } = await WindowGetSize();
        if (x !== lastGeo.x || y !== lastGeo.y || w !== lastGeo.w || h !== lastGeo.h) {
          lastGeo.x = x;
          lastGeo.y = y;
          lastGeo.w = w;
          lastGeo.h = h;
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            SaveWindowGeometry(x, y, w, h);
          }, 500);
        }
      } catch {
        // ignore errors during shutdown
      }
    };

    const interval = setInterval(checkGeometry, 2000);
    return () => {
      clearInterval(interval);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, []);

  const debouncedSave = useCallback(
    (rawInputs: string[]) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (projectId === null || loadedProjectRef.current !== projectId) return;
      const saveProjectId = projectId;
      saveTimer.current = setTimeout(() => {
        if (loadedProjectRef.current !== saveProjectId) return;
        const segs = rawInputs.map((raw) => {
          const parsed = parseSegmentInput(raw);
          return { direction: parsed.direction || '', length: parsed.length };
        });
        SaveSegments(saveProjectId, segs);
      }, 1000);
    },
    [projectId]
  );

  useEffect(() => {
    if (!loaded || loadedProjectRef.current !== projectId) return;
    debouncedSave(inputs);
  }, [inputs, loaded, debouncedSave, projectId]);

  const debouncedJoistSave = useCallback(
    (groups: JoistGroup[]) => {
      if (joistSaveTimer.current) clearTimeout(joistSaveTimer.current);
      if (projectId === null || loadedProjectRef.current !== projectId) return;
      const saveProjectId = projectId;
      joistSaveTimer.current = setTimeout(() => {
        if (loadedProjectRef.current !== saveProjectId) return;
        const mapped = groups.map((g) => ({
          direction: g.direction,
          count: parseInt(g.count, 10) || 0,
          spacing: g.spacing,
          perpOffset: g.perpOffset,
          paraOffset: g.paraOffset,
          length: g.length,
          thickness: g.thickness,
        }));
        SaveJoists(saveProjectId, mapped);
      }, 1000);
    },
    [projectId]
  );

  useEffect(() => {
    if (!loaded || loadedProjectRef.current !== projectId) return;
    debouncedJoistSave(joistGroups);
  }, [joistGroups, loaded, debouncedJoistSave, projectId]);

  const debouncedFlatnessSave = useCallback(
    (paraStations: string[], perpStations: string[], measurements: Record<string, string>) => {
      if (flatnessSaveTimer.current) clearTimeout(flatnessSaveTimer.current);
      if (projectId === null || loadedProjectRef.current !== projectId) return;
      const saveProjectId = projectId;
      flatnessSaveTimer.current = setTimeout(() => {
        if (loadedProjectRef.current !== saveProjectId) return;
        SaveFlatness(saveProjectId, {
          parallelStations: paraStations,
          perpendicularStations: perpStations,
          measurements,
        });
      }, 1000);
    },
    [projectId]
  );

  useEffect(() => {
    if (!loaded || loadedProjectRef.current !== projectId) return;
    debouncedFlatnessSave(parallelStations, perpendicularStations, flatnessMeasurements);
  }, [
    parallelStations,
    perpendicularStations,
    flatnessMeasurements,
    loaded,
    debouncedFlatnessSave,
    projectId,
  ]);

  const debouncedVizSave = useCallback(
    (settings: AnalysisSettings) => {
      if (vizSaveTimer.current) clearTimeout(vizSaveTimer.current);
      if (projectId === null || loadedProjectRef.current !== projectId) return;
      const saveProjectId = projectId;
      vizSaveTimer.current = setTimeout(() => {
        if (loadedProjectRef.current !== saveProjectId) return;
        SaveVizSettings(saveProjectId, settings);
      }, 1000);
    },
    [projectId]
  );

  useEffect(() => {
    if (!loaded || loadedProjectRef.current !== projectId) return;
    debouncedVizSave(vizSettings);
  }, [vizSettings, loaded, debouncedVizSave, projectId]);

  const debouncedLightingSave = useCallback(
    (data: LightFixture[]) => {
      if (lightingSaveTimer.current) clearTimeout(lightingSaveTimer.current);
      if (projectId === null || loadedProjectRef.current !== projectId) return;
      const saveProjectId = projectId;
      lightingSaveTimer.current = setTimeout(() => {
        if (loadedProjectRef.current !== saveProjectId) return;
        SaveLighting(saveProjectId, data);
      }, 1000);
    },
    [projectId]
  );

  useEffect(() => {
    if (!loaded || loadedProjectRef.current !== projectId) return;
    debouncedLightingSave(lights);
  }, [lights, loaded, debouncedLightingSave, projectId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey && event.key === '1') {
        event.preventDefault();
        const tabs = ['perimeter', 'joists', 'flatness', 'visual', 'shopping', 'lighting'];
        const currentIndex = tabs.indexOf(activeTab || 'perimeter');
        const nextIndex = (currentIndex + 1) % tabs.length;
        setActiveTab(tabs[nextIndex]);
      }
      if (event.metaKey && event.key === 'b') {
        event.preventDefault();
        BackupDatabase().then((result) => {
          if (result.startsWith('Error:')) {
            notifications.show({ title: 'Backup failed', message: result, color: 'red' });
          } else {
            notifications.show({ title: 'Backup complete', message: result, color: 'green' });
          }
        });
      }
      if (
        event.metaKey &&
        event.key === 'Backspace' &&
        (activeTab === 'flatness' || activeTab === 'visual')
      ) {
        event.preventDefault();
        setFlatnessMeasurements({});
        notifications.show({
          title: 'Measurements cleared',
          message: 'All station measurements have been removed',
          color: 'orange',
        });
      }
      if (
        event.metaKey &&
        event.key === 'e' &&
        (activeTab === 'flatness' || activeTab === 'visual')
      ) {
        event.preventDefault();
        const first = document.querySelector('circle[data-station-key]');
        if (first) {
          const key = first.getAttribute('data-station-key') || '';
          const svg = first.closest('svg');
          if (svg) {
            const svgRect = svg.getBoundingClientRect();
            const cRect = first.getBoundingClientRect();
            const px = cRect.left + cRect.width / 2 - svgRect.left;
            const py = cRect.top + cRect.height / 2 - svgRect.top;
            setEditingStation({ key, x: px, y: py });
            setEditingValue(flatnessMeasurements[key] || '');
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab, flatnessMeasurements]);

  useEffect(() => {
    if (activeTab === 'perimeter' && selectedIndex === null && inputs.length > 0) {
      Promise.resolve().then(() => setSelectedIndex(0));
    }
    if (activeTab === 'joists' && focusedJoistGroup === null && joistGroups.length > 0) {
      Promise.resolve().then(() => setFocusedJoistGroup(0));
    }
  }, [activeTab, selectedIndex, inputs.length, focusedJoistGroup, joistGroups.length]);

  const insertInput = (index: number) => {
    const updated = [...inputs];
    updated.splice(index + 1, 0, '');
    setInputs(updated);
  };

  const removeInput = (index: number) => {
    setInputs(inputs.filter((_, i) => i !== index));
  };

  const updateInput = (index: number, value: string) => {
    const updated = [...inputs];
    updated[index] = value;
    setInputs(updated);
  };

  const rotateToOrigin = (index: number) => {
    if (index <= 0 || index >= inputs.length) return;
    const rotated = [...inputs.slice(index), ...inputs.slice(0, index)];
    setInputs(rotated);
    setSelectedIndex(0);
    setOriginModalIndex(null);
  };

  const closePerimeter = () => {
    if (points.length < 3 || closed) return;
    const last = points[points.length - 1];
    const first = points[0];
    const dx = first.x - last.x;
    const dy = first.y - last.y;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;

    const dirMap: { dir: string; ax: number; ay: number }[] = [
      { dir: 'E', ax: 1, ay: 0 },
      { dir: 'NE', ax: Math.SQRT1_2, ay: Math.SQRT1_2 },
      { dir: 'N', ax: 0, ay: 1 },
      { dir: 'NW', ax: -Math.SQRT1_2, ay: Math.SQRT1_2 },
      { dir: 'W', ax: -1, ay: 0 },
      { dir: 'SW', ax: -Math.SQRT1_2, ay: -Math.SQRT1_2 },
      { dir: 'S', ax: 0, ay: -1 },
      { dir: 'SE', ax: Math.SQRT1_2, ay: -Math.SQRT1_2 },
    ];

    const dist = Math.sqrt(dx * dx + dy * dy);
    const nx = dx / dist;
    const ny = dy / dist;

    let bestDir = 'E';
    let bestDot = -Infinity;
    for (const { dir, ax, ay } of dirMap) {
      const dot = nx * ax + ny * ay;
      if (dot > bestDot) {
        bestDot = dot;
        bestDir = dir;
      }
    }

    const entry = dirMap.find((d) => d.dir === bestDir);
    const closingLen = entry ? dx * entry.ax + dy * entry.ay : dist;
    const closingImperial = formatImperial(Math.abs(closingLen));

    const lastInput = inputs[inputs.length - 1];
    const lastParsed = parseSegmentInput(lastInput);

    if (lastParsed.direction && lastParsed.direction === bestDir) {
      const existingLen = parseImperialToInches(lastParsed.length);
      const newLen = existingLen + closingLen;
      const updated = [...inputs];
      updated[updated.length - 1] = `${bestDir} ${formatImperial(Math.abs(newLen))}`;
      setInputs(updated);
    } else {
      setInputs([...inputs, `${bestDir} ${closingImperial}`]);
    }
  };

  const updateJoistGroup = (index: number, field: keyof JoistGroup, value: string) => {
    const updated = [...joistGroups];
    updated[index] = { ...updated[index], [field]: value };
    setJoistGroups(updated);
  };

  const addJoistGroup = () => {
    setJoistGroups([
      ...joistGroups,
      {
        direction: 'E-W',
        count: '',
        spacing: '16"',
        perpOffset: '',
        paraOffset: '',
        length: '',
        thickness: '1.5"',
      },
    ]);
  };

  const removeJoistGroup = (index: number) => {
    setJoistGroups(joistGroups.filter((_, i) => i !== index));
  };

  useEffect(() => {
    let cancelled = false;
    const segs = inputs
      .map((raw) => {
        const parsed = parseSegmentInput(raw);
        return { direction: parsed.direction || '', length: parsed.length };
      })
      .filter((s) => s.direction && s.length.trim());

    if (segs.length < 2) {
      CalculatePerimeter([{ direction: 'N', length: '0' }]).then(() => {
        if (!cancelled) {
          setError('');
          setPoints([]);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    CalculatePerimeter(segs).then((result: PerimeterResult) => {
      if (cancelled) return;
      if (result.error) {
        setError(result.error);
        setPoints([]);
      } else {
        setError('');
        setPoints(result.points);
        setClosed(result.closed);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [inputs]);

  const filteredIndexMap = inputs.reduce<number[]>((acc, raw, i) => {
    const parsed = parseSegmentInput(raw);
    if (parsed.direction && parsed.length.trim()) acc.push(i);
    return acc;
  }, []);
  const mappedSelectedIndex =
    selectedIndex !== null ? filteredIndexMap.indexOf(selectedIndex) : null;

  const projectSwitcher = (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
      <Select
        size="xs"
        searchable
        style={{ flex: 1 }}
        data={projects.map((p) => ({ value: String(p.id), label: p.name }))}
        value={projectId !== null ? String(projectId) : ''}
        onChange={(val) => {
          if (val) {
            const id = Number(val);
            setProjectId(id);
            setLoaded(false);
          }
        }}
        nothingFoundMessage="No matching projects"
      />
      <Button
        size="sm"
        variant="light"
        px={10}
        onClick={() => {
          setNewProjectName('');
          setCreateModalOpen(true);
        }}
        title="New Project"
      >
        +
      </Button>
    </div>
  );

  return (
    <div className="app">
      <div className="sidebar">
        <Tabs
          value={activeTab || 'perimeter'}
          onChange={(value) => {
            if (value) {
              setActiveTab(value);
              setEditingStation(null);
              setEditingSegment(null);
              if (value === 'perimeter' && selectedIndex === null && inputs.length > 0) {
                setSelectedIndex(0);
              }
              if (value === 'joists' && focusedJoistGroup === null && joistGroups.length > 0) {
                setFocusedJoistGroup(0);
              }
            }
          }}
        >
          <Tabs.List>
            <Tabs.Tab value="perimeter">Perimeter</Tabs.Tab>
            <Tabs.Tab value="joists">Joists</Tabs.Tab>
            <Tabs.Tab value="flatness">Flatness</Tabs.Tab>
            <Tabs.Tab value="visual">Visual</Tabs.Tab>
            <Tabs.Tab value="shopping">Shopping</Tabs.Tab>
            <Tabs.Tab value="lighting">Lighting</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="perimeter" pt="xs">
            {projectSwitcher}
            <p className="subtitle">Define the room outline as a series of wall segments</p>
            <div className="segments-list">
              {inputs.map((raw, i) => {
                const parsed = parseSegmentInput(raw);
                const hasText = raw.trim().length > 0;
                const isInvalid = hasText && !parsed.direction;
                return (
                  <div
                    key={i}
                    className={`segment-row${selectedIndex === i ? ' selected' : ''}`}
                    onClick={() => setSelectedIndex(selectedIndex === i ? null : i)}
                  >
                    <span
                      className={`seg-num${closed && i > 0 ? ' seg-num-clickable' : ''}${i === 0 ? ' seg-num-origin' : ''}`}
                      onClick={(e) => {
                        if (closed && i > 0) {
                          e.stopPropagation();
                          setOriginModalIndex(i);
                        }
                      }}
                      title={
                        i === 0 ? 'Origin segment' : closed ? 'Click to make this the origin' : ''
                      }
                    >
                      {i + 1}
                    </span>
                    <input
                      type="text"
                      placeholder="e.g. E 20' or NW 10'2&quot;"
                      value={raw}
                      className={isInvalid ? 'invalid' : ''}
                      onChange={(e) => updateInput(i, e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onFocus={() => setSelectedIndex(i)}
                    />
                    <button
                      className="btn-insert"
                      onClick={(e) => {
                        e.stopPropagation();
                        insertInput(i);
                      }}
                      title="Insert segment after"
                    >
                      +
                    </button>
                    <button
                      className="btn-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeInput(i);
                      }}
                      title="Remove segment"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>

            {error && <div className="error">{error}</div>}
            {points.length > 0 && !closed && (
              <div className="warning">
                Perimeter does not close.
                <Button size="xs" variant="light" color="yellow" mt="xs" onClick={closePerimeter}>
                  Close Perimeter
                </Button>
              </div>
            )}
            {closed && points.length > 0 && (
              <div className="success">Perimeter closed successfully!</div>
            )}
            <Modal
              opened={originModalIndex !== null}
              onClose={() => setOriginModalIndex(null)}
              title="Set Joist Origin"
              size="sm"
              centered
            >
              <p style={{ margin: '0 0 16px' }}>
                Make segment {originModalIndex !== null ? originModalIndex + 1 : ''} the new origin?
                Joist groups will start from this corner.
              </p>
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setOriginModalIndex(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => originModalIndex !== null && rotateToOrigin(originModalIndex)}
                >
                  Set Origin
                </Button>
              </Group>
            </Modal>
          </Tabs.Panel>

          <Tabs.Panel value="joists" pt="xs">
            {projectSwitcher}
            <p className="subtitle">Configure joist direction, spacing, and layout</p>
            <div className="joist-groups">
              {joistGroups.map((group, i) => (
                <div
                  key={i}
                  className={`joist-group${focusedJoistGroup === i ? ' joist-group-selected' : ''}`}
                  onClick={() => setFocusedJoistGroup(i)}
                  onFocus={() => setFocusedJoistGroup(i)}
                >
                  <div className="joist-group-sidebar">
                    <span className="joist-group-label">Group {i + 1}</span>
                    {joistGroups.length > 1 && (
                      <button
                        className="btn-remove btn-remove-joist"
                        onClick={() => removeJoistGroup(i)}
                        title="Remove group"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="joist-fields">
                    <div className="joist-field">
                      <span className="joist-label">Direction</span>
                      <select
                        value={group.direction}
                        onChange={(e) => updateJoistGroup(i, 'direction', e.target.value)}
                      >
                        <option value="E-W">E-W</option>
                        <option value="N-S">N-S</option>
                      </select>
                    </div>
                    <div className="joist-field">
                      <span className="joist-label">Count</span>
                      <input
                        type="text"
                        placeholder="e.g. 12"
                        value={group.count}
                        onChange={(e) => updateJoistGroup(i, 'count', e.target.value)}
                      />
                    </div>
                    <div className="joist-field">
                      <span className="joist-label">Spacing</span>
                      <input
                        type="text"
                        placeholder='e.g. 16"'
                        value={group.spacing}
                        onChange={(e) => updateJoistGroup(i, 'spacing', e.target.value)}
                      />
                    </div>
                    <div className="joist-field">
                      <span className="joist-label">
                        {group.direction === 'E-W' ? 'N-S Offset' : 'E-W Offset'}
                      </span>
                      <input
                        type="text"
                        placeholder='e.g. 1"'
                        value={group.perpOffset}
                        onChange={(e) => updateJoistGroup(i, 'perpOffset', e.target.value)}
                      />
                    </div>
                    <div className="joist-field">
                      <span className="joist-label">
                        {group.direction === 'E-W' ? 'E-W Start' : 'N-S Start'}
                      </span>
                      <input
                        type="text"
                        placeholder='e.g. 0"'
                        value={group.paraOffset}
                        onChange={(e) => updateJoistGroup(i, 'paraOffset', e.target.value)}
                      />
                    </div>
                    <div className="joist-field">
                      <span className="joist-label">Length</span>
                      <input
                        type="text"
                        placeholder="full"
                        value={group.length}
                        onChange={(e) => updateJoistGroup(i, 'length', e.target.value)}
                      />
                    </div>
                    <div className="joist-field">
                      <span className="joist-label">Thickness</span>
                      <input
                        type="text"
                        placeholder='e.g. 1.5"'
                        value={group.thickness}
                        onChange={(e) => updateJoistGroup(i, 'thickness', e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <button className="btn btn-add" onClick={addJoistGroup}>
              + Add Joist Group
            </button>
          </Tabs.Panel>

          <Tabs.Panel value="flatness" pt="xs">
            {projectSwitcher}
            <p className="subtitle">Measure joist heights and compute shim values</p>

            <div className="flatness-section">
              <label className="flatness-section-label">
                Perpendicular Stations (across joists)
              </label>
              <div className="flatness-station-list">
                {perpendicularStations.map((s, i) => (
                  <div key={i} className="flatness-station-row">
                    <input
                      type="text"
                      value={s}
                      placeholder='e.g. 16"'
                      onChange={(e) => {
                        const updated = [...perpendicularStations];
                        updated[i] = e.target.value;
                        setPerpendicularStations(updated);
                      }}
                      onFocus={() => setFocusedStation({ type: 'perpendicular', index: i })}
                      onBlur={() => setFocusedStation(null)}
                    />
                    <button
                      className="btn-remove"
                      onClick={() =>
                        setPerpendicularStations(perpendicularStations.filter((_, j) => j !== i))
                      }
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <button
                className="btn btn-add flatness-add-btn"
                onClick={() => setPerpendicularStations([...perpendicularStations, ''])}
              >
                + Add Station
              </button>
            </div>

            <div className="flatness-section">
              <label className="flatness-section-label">Parallel Stations (along joists)</label>
              <div className="flatness-station-list">
                {parallelStations.map((s, i) => (
                  <div key={i} className="flatness-station-row">
                    <input
                      type="text"
                      value={s}
                      placeholder={"e.g. 1'"}
                      onChange={(e) => {
                        const updated = [...parallelStations];
                        updated[i] = e.target.value;
                        setParallelStations(updated);
                      }}
                      onFocus={() => setFocusedStation({ type: 'parallel', index: i })}
                      onBlur={() => setFocusedStation(null)}
                    />
                    <button
                      className="btn-remove"
                      onClick={() =>
                        setParallelStations(parallelStations.filter((_, j) => j !== i))
                      }
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <button
                className="btn btn-add flatness-add-btn"
                onClick={() => setParallelStations([...parallelStations, ''])}
              >
                + Add Station
              </button>
            </div>

            <div className="flatness-stats">
              <span className="flatness-stat">
                {perpendicularStations.length * parallelStations.length} stations
              </span>
              <span className="flatness-stat">
                {Object.values(flatnessMeasurements).filter((v) => v && parseFloat(v) > 0).length}{' '}
                measured
              </span>
              <Checkbox
                size="xs"
                label="Show joists"
                checked={showJoists}
                onChange={(e) => setShowJoists(e.currentTarget.checked)}
                styles={{
                  root: { marginLeft: 'auto' },
                  label: { color: '#aaa', fontSize: '0.75rem' },
                }}
              />
            </div>
          </Tabs.Panel>

          <Tabs.Panel value="visual" pt="xs">
            {projectSwitcher}
            <p className="subtitle">Visualize ceiling flatness data</p>
            <VisualizationControls settings={vizSettings} onChange={setVizSettings} />
            {heatmapResult && (
              <HeatmapLegend
                minVal={heatmapResult.minVal}
                maxVal={heatmapResult.maxVal}
                settings={vizSettings}
              />
            )}
          </Tabs.Panel>

          <Tabs.Panel value="shopping" pt="xs">
            {projectSwitcher}
            <p className="subtitle">Material layout and shopping list</p>
            <ShoppingTab
              material={shoppingMaterial}
              centering={shoppingCentering}
              layout={layoutResult}
              onMaterialChange={setShoppingMaterial}
              onCenteringChange={setShoppingCentering}
            />
          </Tabs.Panel>

          <Tabs.Panel value="lighting" pt="xs">
            {projectSwitcher}
            <p className="subtitle">Recessed lighting layout and installation tracker</p>
            <LightingTab lights={lights} onLightChange={setLights} />
          </Tabs.Panel>
        </Tabs>

        <Modal
          opened={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          title="Create New Project"
          centered
        >
          <TextInput
            label="Project Name"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newProjectName.trim()) {
                CreateProject(newProjectName.trim()).then((newProj) => {
                  loadProjects();
                  setProjectId(newProj.id);
                  setLoaded(false);
                  setCreateModalOpen(false);
                });
              }
            }}
            data-autofocus
          />
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={() => setCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!newProjectName.trim()}
              onClick={() => {
                CreateProject(newProjectName.trim()).then((newProj) => {
                  loadProjects();
                  setProjectId(newProj.id);
                  setLoaded(false);
                  setCreateModalOpen(false);
                });
              }}
            >
              Create
            </Button>
          </Group>
        </Modal>
      </div>

      <div className="canvas-area">
        {projectName && (
          <div className="project-title">
            {renamingProject ? (
              <input
                type="text"
                autoFocus
                className="project-title-rename"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && renameValue.trim() && projectId !== null) {
                    UpdateProjectName(projectId, renameValue.trim()).then(() => {
                      setProjectName(renameValue.trim());
                      loadProjects();
                    });
                    setRenamingProject(false);
                  } else if (e.key === 'Escape') {
                    setRenamingProject(false);
                  }
                }}
                onBlur={() => {
                  if (renameValue.trim() && projectId !== null) {
                    UpdateProjectName(projectId, renameValue.trim()).then(() => {
                      setProjectName(renameValue.trim());
                      loadProjects();
                    });
                  }
                  setRenamingProject(false);
                }}
              />
            ) : (
              <h2
                className="project-title-name"
                onDoubleClick={() => {
                  setRenameValue(projectName);
                  setRenamingProject(true);
                }}
                style={{ cursor: 'pointer' }}
                title="Double-click to rename"
              >
                {projectName}
              </h2>
            )}
            {activeTab && (
              <div className="project-title-tab">
                {activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
              </div>
            )}
          </div>
        )}

        {points.length > 0 ? (
          <PolygonView
            points={points}
            closed={closed}
            selectedIndex={mappedSelectedIndex}
            joistGroups={joistGroups}
            activeTab={activeTab}
            focusedJoistGroup={focusedJoistGroup}
            flatnessStations={{
              perpStations: perpendicularStations
                .filter((s) => s.trim() !== '')
                .map((s) => parseImperialToInches(s)),
              paraStations: parallelStations
                .filter((s) => s.trim() !== '')
                .map((s) => parseImperialToInches(s)),
            }}
            flatnessMeasurements={flatnessMeasurements}
            heatmapDataUrl={heatmapResult}
            hideLabels={vizSettings.hideLabels}
            showJoists={showJoists}
            showWaypoints={vizSettings.showWaypoints}
            directionFilter={vizSettings.directionFilter}
            focusedStation={focusedStation}
            layoutPieces={layoutResult?.pieces ?? []}
            lights={lights}
            onStationClick={(key, x, y) => {
              setEditingStation({ key, x, y });
              setEditingValue(flatnessMeasurements[key] || '');
            }}
            onSegmentClick={(index, x, y) => {
              setEditingSegment({ index, x, y });
              setEditingSegmentValue(inputs[index] || '');
              setSelectedIndex(index);
            }}
          />
        ) : (
          <div className="placeholder">Enter segments to see your ceiling</div>
        )}
        {editingStation && (
          <div
            className="station-popover"
            style={{ left: editingStation.x + 10, top: editingStation.y - 10 }}
          >
            <input
              type="text"
              autoFocus
              className="station-popover-input"
              value={editingValue}
              placeholder='e.g. 92.5"'
              onChange={(e) => setEditingValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' || e.key === 'Enter') {
                  e.preventDefault();
                  const updated = { ...flatnessMeasurements };
                  if (editingValue.trim()) {
                    updated[editingStation.key] = String(parseImperialToInches(editingValue));
                  } else {
                    delete updated[editingStation.key];
                  }
                  setFlatnessMeasurements(updated);

                  if (e.key === 'Tab') {
                    const perpS = perpendicularStations
                      .filter((s) => s.trim() !== '')
                      .map((s) => parseImperialToInches(s));
                    const paraS = parallelStations
                      .filter((s) => s.trim() !== '')
                      .map((s) => parseImperialToInches(s));
                    const keys: string[] = [];
                    for (const perp of perpS) {
                      for (const para of paraS) {
                        const k = `${perp},${para}`;
                        if (document.querySelector(`circle[data-station-key="${k}"]`)) {
                          keys.push(k);
                        }
                      }
                    }
                    if (keys.length > 0) {
                      const idx = keys.indexOf(editingStation.key);
                      const next = e.shiftKey
                        ? (idx - 1 + keys.length) % keys.length
                        : (idx + 1) % keys.length;
                      const nextKey = keys[next];
                      const circle = document.querySelector(
                        `circle[data-station-key="${nextKey}"]`
                      );
                      if (circle) {
                        const svg = circle.closest('svg');
                        if (svg) {
                          const svgRect = svg.getBoundingClientRect();
                          const cRect = circle.getBoundingClientRect();
                          const px = cRect.left + cRect.width / 2 - svgRect.left;
                          const py = cRect.top + cRect.height / 2 - svgRect.top;
                          setEditingStation({ key: nextKey, x: px, y: py });
                          setEditingValue(updated[nextKey] || '');
                          return;
                        }
                      }
                    }
                  }
                  setEditingStation(null);
                } else if (e.key === 'Escape') {
                  setEditingStation(null);
                }
              }}
              onBlur={() => {
                const updated = { ...flatnessMeasurements };
                if (editingValue.trim()) {
                  updated[editingStation.key] = String(parseImperialToInches(editingValue));
                } else {
                  delete updated[editingStation.key];
                }
                setFlatnessMeasurements(updated);
                setEditingStation(null);
              }}
            />
          </div>
        )}
        {editingSegment && (
          <div
            className="station-popover"
            style={{ left: editingSegment.x + 10, top: editingSegment.y - 10 }}
          >
            <input
              type="text"
              autoFocus
              className="station-popover-input"
              style={{ width: 160 }}
              value={editingSegmentValue}
              placeholder="e.g. E 20' or NW 10'2&quot;"
              onChange={(e) => setEditingSegmentValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' || e.key === 'Enter') {
                  e.preventDefault();
                  if (editingSegmentValue.trim()) {
                    updateInput(editingSegment.index, editingSegmentValue);
                  }
                  if (e.key === 'Tab') {
                    const segCount = points.length > 0 ? points.length - 1 : inputs.length;
                    const maxIdx = Math.max(segCount, inputs.length);
                    if (maxIdx > 0) {
                      const next = e.shiftKey
                        ? (editingSegment.index - 1 + maxIdx) % maxIdx
                        : (editingSegment.index + 1) % maxIdx;
                      const label = document.querySelector(`text[data-segment-index="${next}"]`);
                      if (label) {
                        const svg = label.closest('svg');
                        if (svg) {
                          const svgRect = svg.getBoundingClientRect();
                          const lRect = label.getBoundingClientRect();
                          const px = lRect.left + lRect.width / 2 - svgRect.left;
                          const py = lRect.top + lRect.height / 2 - svgRect.top;
                          setEditingSegment({ index: next, x: px, y: py });
                          setEditingSegmentValue(inputs[next] || '');
                          setSelectedIndex(next);
                          return;
                        }
                      }
                    }
                  }
                  setEditingSegment(null);
                } else if (e.key === 'Escape') {
                  setEditingSegment(null);
                }
              }}
              onBlur={() => {
                if (editingSegmentValue.trim()) {
                  updateInput(editingSegment.index, editingSegmentValue);
                }
                setEditingSegment(null);
              }}
            />
          </div>
        )}
        <button
          className="backup-btn"
          onClick={() => {
            BackupDatabase().then((result) => {
              if (result.startsWith('Error:')) {
                notifications.show({ title: 'Backup failed', message: result, color: 'red' });
              } else {
                notifications.show({ title: 'Backup complete', message: result, color: 'green' });
              }
            });
          }}
          title="Cmd+B"
        >
          Backup
        </button>
        {(activeTab === 'flatness' || activeTab === 'visual') && (
          <button
            className="backup-btn"
            style={{ left: 80 }}
            onClick={() => {
              setFlatnessMeasurements({});
              notifications.show({
                title: 'Measurements cleared',
                message: 'All station measurements have been removed',
                color: 'orange',
              });
            }}
            title="Cmd+Delete"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

export default App;
