import { SVGPathData } from 'svg-pathdata';
import type { SVGCommand } from 'svg-pathdata';
import type { VectorObject } from './model.ts';
import {
  finishVectorImport, makePath, displayNameFromFile, type VectorImportResult, MAX_VECTOR_FILE_BYTES,
  MAX_IMPORTED_PATHS, MAX_IMPORTED_NODES,
} from './vector-import-shared.ts';

type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };
export type SVGXMLFactory = () => { parseFromString(source: string, mimeType: string): Document };
const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const CSS_PX_TO_MM = 25.4 / 96;
const MATRIX_NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

const multiply = (left: Matrix, right: Matrix): Matrix => ({
  a: left.a * right.a + left.c * right.b,
  b: left.b * right.a + left.d * right.b,
  c: left.a * right.c + left.c * right.d,
  d: left.b * right.c + left.d * right.d,
  e: left.a * right.e + left.c * right.f + left.e,
  f: left.b * right.e + left.d * right.f + left.f,
});

const applyPoint = (m: Matrix, x: number, y: number) => ({
  x: m.a * x + m.c * y + m.e,
  y: m.b * x + m.d * y + m.f,
});

function parseNumberList(value: string, label: string): number[] {
  const numbers = value.match(MATRIX_NUMBER)?.map(Number) ?? [];
  const rest = value.replace(MATRIX_NUMBER, '').replace(/[\s,]+/g, '');
  if (rest || numbers.some((n) => !Number.isFinite(n))) throw new Error(`The SVG contains an invalid ${label}.`);
  return numbers;
}

function unitLengthToMillimetres(value: string, label: string): number {
  const match = value.trim().match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(mm|cm|in|pt|pc|px|q)?$/i);
  if (!match) throw new Error(`SVG ${label} must use a fixed length such as mm, in, pt, or px; percentages and font-relative units are not supported.`);
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) throw new Error(`SVG ${label} is not a finite number.`);
  const factor = ({ mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: CSS_PX_TO_MM, q: 0.25 } as Record<string, number>)[(match[2] ?? 'px').toLowerCase()];
  return amount * factor;
}

function unitLengthToUserUnits(value: string, label: string): number {
  const match = value.trim().match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(mm|cm|in|pt|pc|px|q)?$/i);
  if (!match) throw new Error(`SVG ${label} must use a fixed length; percentages and font-relative units are not supported.`);
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) throw new Error(`SVG ${label} is not a finite number.`);
  const pxFactor = ({ mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72, pc: 16, px: 1, q: 96 / 101.6 } as Record<string, number>)[(match[2] ?? '').toLowerCase()];
  return amount * (match[2] ? pxFactor : 1);
}

function parseCoordinate(element: Element, name: string, fallback = 0): number {
  const value = element.getAttribute(name);
  return value === null ? fallback : unitLengthToUserUnits(value, name);
}

function parseTransform(value: string | null): Matrix {
  if (!value?.trim()) return IDENTITY;
  let result = IDENTITY;
  const transforms = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  for (const match of value.matchAll(transforms)) {
    const name = match[1]!.toLowerCase();
    const args = parseNumberList(match[2]!, 'transform');
    let next: Matrix;
    if (name === 'matrix' && args.length === 6) {
      next = { a: args[0]!, b: args[1]!, c: args[2]!, d: args[3]!, e: args[4]!, f: args[5]! };
    } else if (name === 'translate' && (args.length === 1 || args.length === 2)) {
      next = { ...IDENTITY, e: args[0]!, f: args[1] ?? 0 };
    } else if (name === 'scale' && (args.length === 1 || args.length === 2)) {
      next = { a: args[0]!, b: 0, c: 0, d: args[1] ?? args[0]!, e: 0, f: 0 };
    } else if (name === 'rotate' && (args.length === 1 || args.length === 3)) {
      const angle = args[0]! * Math.PI / 180;
      const rotation: Matrix = { a: Math.cos(angle), b: Math.sin(angle), c: -Math.sin(angle), d: Math.cos(angle), e: 0, f: 0 };
      next = args.length === 3
        ? multiply(multiply({ ...IDENTITY, e: args[1]!, f: args[2]! }, rotation), { ...IDENTITY, e: -args[1]!, f: -args[2]! })
        : rotation;
    } else if (name === 'skewx' && args.length === 1) {
      next = { ...IDENTITY, c: Math.tan(args[0]! * Math.PI / 180) };
    } else if (name === 'skewy' && args.length === 1) {
      next = { ...IDENTITY, b: Math.tan(args[0]! * Math.PI / 180) };
    } else {
      throw new Error(`The SVG uses an unsupported or malformed transform: ${match[1]}.`);
    }
    result = multiply(result, next);
  }
  if (value.replace(transforms, '').replace(/[\s,]+/g, '')) throw new Error('The SVG contains an invalid transform list.');
  return result;
}

function pathString(element: Element): string | null {
  const tag = element.localName.toLowerCase();
  const n = (key: string, fallback = 0) => parseCoordinate(element, key, fallback);
  if (tag === 'path') return element.getAttribute('d') ?? '';
  if (tag === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
  if (tag === 'polyline' || tag === 'polygon') {
    const values = parseNumberList(element.getAttribute('points') ?? '', 'point list');
    if (values.length % 2 || values.length < (tag === 'polygon' ? 6 : 4)) throw new Error(`The SVG ${tag} has an invalid point list.`);
    let d = `M${values[0]} ${values[1]}`;
    for (let i = 2; i < values.length; i += 2) d += `L${values[i]} ${values[i + 1]}`;
    return tag === 'polygon' ? `${d}Z` : d;
  }
  if (tag === 'rect') {
    const x = n('x'), y = n('y'), width = n('width'), height = n('height');
    if (width <= 0 || height <= 0) return '';
    const maxR = Math.min(width, height) / 2;
    const rxValue = element.getAttribute('rx'), ryValue = element.getAttribute('ry');
    let rx = rxValue === null ? (ryValue === null ? 0 : n('ry')) : n('rx');
    let ry = ryValue === null ? rx : n('ry');
    rx = Math.max(0, Math.min(rx, maxR)); ry = Math.max(0, Math.min(ry, maxR));
    if (!rx || !ry) return `M${x} ${y}H${x + width}V${y + height}H${x}Z`;
    return `M${x + rx} ${y}H${x + width - rx}A${rx} ${ry} 0 0 1 ${x + width} ${y + ry}` +
      `V${y + height - ry}A${rx} ${ry} 0 0 1 ${x + width - rx} ${y + height}` +
      `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + height - ry}` +
      `V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const cx = n('cx'), cy = n('cy');
    const rx = tag === 'circle' ? n('r') : n('rx');
    const ry = tag === 'circle' ? rx : n('ry');
    if (rx <= 0 || ry <= 0) return '';
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
  }
  return null;
}

function parsePathData(d: string, matrix: Matrix, baseName: string, budget: { paths: number; nodes: number }): VectorObject[] {
  if (!d.trim()) return [];
  let commands: SVGCommand[];
  try {
    commands = new SVGPathData(d).toAbs().normalizeHVZ(false, true, true).normalizeST().qtToC().aToC().commands;
  } catch {
    throw new Error('The SVG contains malformed path data.');
  }
  const objects: VectorObject[] = [];
  let nodes: VectorObject['nodes'] = [];
  let closed = false;
  let subpath = 0;
  let continueFrom: VectorObject['nodes'][number]['point'] | null = null;
  const flush = () => {
    if (nodes.length >= (closed ? 3 : 2)) {
      objects.push(makePath(nodes, closed, `${baseName}${subpath > 1 ? ` ${subpath}` : ''}`));
      budget.paths++;
      if (budget.paths > MAX_IMPORTED_PATHS) throw new Error(`This SVG contains too many separate paths. The limit is ${MAX_IMPORTED_PATHS}.`);
    }
    nodes = [];
    closed = false;
  };
  for (const command of commands) {
    if (command.type === SVGPathData.MOVE_TO) {
      if (nodes.length) flush();
      subpath++;
      continueFrom = null;
      const point = applyPoint(matrix, command.x, command.y);
      nodes.push({ point, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
      budget.nodes++;
    } else if (command.type === SVGPathData.LINE_TO) {
      if (!nodes.length) {
        if (!continueFrom) throw new Error('The SVG contains path data that does not begin with a move command.');
        subpath++;
        nodes.push({ point: continueFrom, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
        continueFrom = null;
        budget.nodes++;
      }
      const point = applyPoint(matrix, command.x, command.y);
      nodes.push({ point, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
      budget.nodes++;
    } else if (command.type === SVGPathData.CURVE_TO) {
      if (!nodes.length) {
        if (!continueFrom) throw new Error('The SVG contains path data that does not begin with a move command.');
        subpath++;
        nodes.push({ point: continueFrom, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
        continueFrom = null;
        budget.nodes++;
      }
      const start = nodes[nodes.length - 1]!;
      const control1 = applyPoint(matrix, command.x1, command.y1);
      const control2 = applyPoint(matrix, command.x2, command.y2);
      const point = applyPoint(matrix, command.x, command.y);
      start.handleOut = { x: control1.x - start.point.x, y: control1.y - start.point.y };
      nodes.push({ point, handleIn: { x: control2.x - point.x, y: control2.y - point.y }, handleOut: { x: 0, y: 0 } });
      budget.nodes++;
    } else if (command.type === SVGPathData.CLOSE_PATH) {
      continueFrom = nodes[0]?.point ?? continueFrom;
      closed = nodes.length >= 3;
      flush();
    } else {
      throw new Error('The SVG contains a path command that could not be converted safely.');
    }
    if (budget.nodes > MAX_IMPORTED_NODES) throw new Error(`This SVG is too complex to import safely. The limit is ${MAX_IMPORTED_NODES} editable nodes.`);
  }
  if (nodes.length) flush();
  return objects;
}

function styleValue(element: Element, property: string): string | null {
  const direct = element.getAttribute(property);
  if (direct !== null) return direct.trim().toLowerCase();
  const style = element.getAttribute('style') ?? '';
  const entry = style.split(';').map((s) => s.trim()).find((s) => s.toLowerCase().startsWith(`${property.toLowerCase()}:`));
  return entry?.slice(entry.indexOf(':') + 1).trim().toLowerCase() ?? null;
}

function hasUnsupportedEffect(element: Element): string | null {
  for (const attribute of ['clip-path', 'mask', 'filter']) {
    const value = styleValue(element, attribute);
    if (value && value !== 'none') return attribute;
  }
  return null;
}

function parseViewBox(root: Element): { matrix: Matrix; widthMm: number; heightMm: number } {
  const viewBoxText = root.getAttribute('viewBox');
  const widthText = root.getAttribute('width');
  const heightText = root.getAttribute('height');
  const widthMm = widthText === null ? undefined : unitLengthToMillimetres(widthText, 'width');
  const heightMm = heightText === null ? undefined : unitLengthToMillimetres(heightText, 'height');
  if (widthMm !== undefined && widthMm <= 0 || heightMm !== undefined && heightMm <= 0) throw new Error('SVG width and height must be greater than zero.');
  if (viewBoxText) {
    const values = parseNumberList(viewBoxText, 'viewBox');
    if (values.length !== 4 || values[2]! <= 0 || values[3]! <= 0) throw new Error('The SVG viewBox must contain four values with positive width and height.');
    const [minX, minY, vbWidth, vbHeight] = values as [number, number, number, number];
    const physicalWidth = widthMm ?? vbWidth * CSS_PX_TO_MM;
    const physicalHeight = heightMm ?? vbHeight * CSS_PX_TO_MM;
    const aspect = (root.getAttribute('preserveAspectRatio') ?? 'xMidYMid meet').trim().split(/\s+/);
    if (aspect[0] === 'none') {
      const sx = physicalWidth / vbWidth, sy = physicalHeight / vbHeight;
      return { matrix: { a: sx, b: 0, c: 0, d: sy, e: -minX * sx, f: -minY * sy }, widthMm: physicalWidth, heightMm: physicalHeight };
    }
    const alignment = aspect[0] === 'defer' ? aspect[1] : aspect[0];
    const mode = aspect[0] === 'defer' ? aspect[2] : aspect[1];
    if (mode === 'slice') throw new Error('SVG preserveAspectRatio="slice" uses viewport clipping, which is not supported for CNC path import.');
    if (mode && mode !== 'meet') throw new Error('The SVG uses an unsupported preserveAspectRatio setting.');
    const scale = Math.min(physicalWidth / vbWidth, physicalHeight / vbHeight);
    const extraX = physicalWidth - vbWidth * scale, extraY = physicalHeight - vbHeight * scale;
    const offsetX = alignment?.includes('xMin') ? 0 : alignment?.includes('xMax') ? extraX : extraX / 2;
    const offsetY = alignment?.includes('YMin') ? 0 : alignment?.includes('YMax') ? extraY : extraY / 2;
    return {
      matrix: { a: scale, b: 0, c: 0, d: scale, e: offsetX - minX * scale, f: offsetY - minY * scale },
      widthMm: physicalWidth,
      heightMm: physicalHeight,
    };
  }
  const userWidth = widthMm === undefined ? 300 : widthMm / CSS_PX_TO_MM;
  const userHeight = heightMm === undefined ? 150 : heightMm / CSS_PX_TO_MM;
  return { matrix: { a: CSS_PX_TO_MM, b: 0, c: 0, d: CSS_PX_TO_MM, e: 0, f: 0 }, widthMm: userWidth * CSS_PX_TO_MM, heightMm: userHeight * CSS_PX_TO_MM };
}

function defaultXMLFactory(): SVGXMLFactory {
  if (typeof DOMParser === 'undefined') throw new Error('This browser does not provide an SVG/XML parser.');
  return () => new DOMParser();
}

export function importSvgText(
  fileName: string,
  text: string,
  workArea: { width: number; height: number },
  parserFactory: SVGXMLFactory = defaultXMLFactory(),
): VectorImportResult {
  if (new TextEncoder().encode(text).byteLength > MAX_VECTOR_FILE_BYTES) throw new Error('SVG files must be 10 MB or smaller.');
  let xml: Document;
  try {
    xml = parserFactory().parseFromString(text, 'image/svg+xml');
  } catch (error) {
    throw new Error(`The SVG could not be parsed: ${error instanceof Error ? error.message : 'invalid XML'}`);
  }
  const root = xml.documentElement;
  if (!root || root.localName.toLowerCase() !== 'svg' || root.getElementsByTagName('parsererror').length) {
    throw new Error('This is not a valid SVG file.');
  }

  const viewport = parseViewBox(root);
  const baseName = displayNameFromFile(fileName);
  const paths: VectorObject[] = [];
  const budget = { paths: 0, nodes: 0 };
  const addElement = (element: Element, parentMatrix: Matrix, hidden: boolean, depth: number) => {
    if (depth > 40) throw new Error('The SVG has too many nested groups.');
    const tag = (element.localName || element.tagName).toLowerCase();
    if (tag === 'style') {
      const css = element.textContent ?? '';
      if (/(?:clip-path|mask|filter|display\s*:\s*none|visibility\s*:\s*hidden|transform\s*:)/i.test(css)) {
        throw new Error('The SVG stylesheet changes visible geometry or positioning. Convert the drawing to plain, transformed vector paths before importing.');
      }
      return;
    }
    if (['defs', 'title', 'desc', 'metadata', 'script'].includes(tag)) return;
    const display = styleValue(element, 'display');
    const visibility = styleValue(element, 'visibility');
    if (hidden || display === 'none' || visibility === 'hidden' || visibility === 'collapse') return;
    const effect = hasUnsupportedEffect(element);
    if (effect) throw new Error(`The SVG uses ${effect}, which changes the visible cut path and cannot be preserved. Remove it or export plain vector paths.`);

    const matrix = multiply(parentMatrix, parseTransform(element.getAttribute('transform')));
    const d = pathString(element);
    if (d !== null) {
      const label = element.getAttribute('data-name') || element.getAttribute('aria-label') || element.getAttribute('id');
      paths.push(...parsePathData(d, matrix, label ? `${baseName} · ${label}` : `${baseName} · path ${paths.length + 1}`, budget));
      return;
    }
    if (tag === 'svg' && element !== root) throw new Error('Nested SVG viewports are not supported. Export the artwork as a single SVG document.');
    if (['g', 'a', 'svg'].includes(tag)) {
      for (const child of Array.from(element.children)) addElement(child, matrix, false, depth + 1);
      return;
    }
    if (['text', 'tspan', 'textpath', 'image', 'use', 'foreignobject', 'symbol', 'switch', 'clippath', 'mask', 'filter', 'pattern', 'marker'].includes(tag)) {
      throw new Error(`The SVG contains <${tag}> content that cannot be converted to editable paths. Convert text to outlines and remove placed images/references before importing.`);
    }
    if (element.children.length) {
      for (const child of Array.from(element.children)) addElement(child, matrix, false, depth + 1);
      return;
    }
    throw new Error(`The SVG contains unsupported <${tag}> geometry. Export it as plain paths and try again.`);
  };
  const rootHidden = styleValue(root, 'display') === 'none' || styleValue(root, 'visibility') === 'hidden';
  for (const child of Array.from(root.children)) addElement(child, viewport.matrix, rootHidden, 0);

  const result = finishVectorImport(paths, 'SVG physical dimensions', undefined, workArea);
  return { ...result, sourceSizeMm: { width: viewport.widthMm, height: viewport.heightMm }, sourceUnits: 'SVG physical dimensions' };
}
