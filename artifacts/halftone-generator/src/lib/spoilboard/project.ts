import { z } from 'zod';

export const STAGES = ['Board & surfacing', 'T-tracks', 'Threaded inserts', 'Dog holes', 'Grid lines', 'Review & export'] as const;
const length = z.number().finite().min(0).max(10000);
const positive = length.positive();
const count = z.number().int().min(1).max(30);
const layout = z.object({
  scope: z.enum(['board', 'strip']),
  nx: count, ny: count,
  marginX: length, marginY: length,
  advanced: z.boolean(),
  offsetX: length, offsetY: length,
  spacingX: positive, spacingY: positive,
}).strict();
export const configSchema = z.object({
  unit: z.enum(['mm', 'in']),
  board: z.object({
    width: positive, height: positive,
    origin: z.enum(['bottom-left', 'bottom-right', 'top-left', 'top-right']),
    surfacing: z.boolean(), bitDiameter: positive,
  }).strict(),
  tracks: z.object({
    enabled: z.boolean(), count: z.number().int().min(1).max(12), width: positive,
    direction: z.enum(['vertical', 'horizontal']),
    construction: z.enum(['precut', 'machined']),
    custom: z.boolean(), widths: z.array(positive).max(13),
  }).strict(),
  inserts: z.object({
    enabled: z.boolean(), diameter: positive, recess: z.boolean(), recessDiameter: positive,
    layout,
  }).strict(),
  dogs: z.object({
    enabled: z.boolean(), diameter: positive, pattern: z.enum(['l', 'grid']),
    layout,
    nx: count, ny: count, linked: z.boolean(),
    offsetX: length, offsetY: length, spacingX: positive, spacingY: positive,
    custom: z.boolean(), spacesX: z.array(positive).max(29), spacesY: z.array(positive).max(29),
  }).strict(),
  safety: z.object({
    minimumEdgeWeb: length.default(10),
  }).strict().default({ minimumEdgeWeb: 10 }),
  grid: z.object({
    enabled: z.boolean(), scope: z.enum(['board', 'strip']),
    nx: z.number().int().min(0).max(50), ny: z.number().int().min(0).max(50),
    borderEnabled: z.boolean().default(false), borderInset: length.default(20),
  }).strict(),
  exclusions: z.array(z.string().max(160)).max(1200),
}).strict();
export type Config = z.infer<typeof configSchema>;
export type Layout = Config['inserts']['layout'];
export type Origin = Config['board']['origin'];
export const DEFAULT_CONFIG: Config = {
  unit: 'mm',
  board: { width: 600, height: 900, origin: 'bottom-left', surfacing: false, bitDiameter: 25 },
  tracks: { enabled: false, count: 3, width: 19, direction: 'vertical', construction: 'precut', custom: false, widths: [] },
  inserts: { enabled: false, diameter: 8, recess: false, recessDiameter: 12, layout: { scope: 'board', nx: 3, ny: 5, marginX: 35, marginY: 35, advanced: false, offsetX: 35, offsetY: 35, spacingX: 80, spacingY: 100 } },
  dogs: { enabled: false, diameter: 20, pattern: 'l', layout: { scope: 'board', nx: 4, ny: 6, marginX: 50, marginY: 50, advanced: false, offsetX: 50, offsetY: 50, spacingX: 96, spacingY: 96 }, nx: 5, ny: 7, linked: true, offsetX: 50, offsetY: 50, spacingX: 96, spacingY: 96, custom: false, spacesX: [], spacesY: [] },
  safety: { minimumEdgeWeb: 10 },
  grid: { enabled: false, scope: 'board', nx: 5, ny: 8, borderEnabled: false, borderInset: 20 },
  exclusions: [],
};
export const DRAFT_KEY = 'only-cncs:spoilboard:v1';
const projectSchema = z.object({
  format: z.literal('only-cncs-spoilboard'),
  version: z.literal(1),
  config: configSchema,
  stage: z.number().int().min(0).max(5),
}).strict();
export type Project = z.infer<typeof projectSchema>;
export function serializeProject(config: Config, stage: number): string {
  return JSON.stringify(projectSchema.parse({ format: 'only-cncs-spoilboard', version: 1, config, stage }), null, 2);
}
export function parseProject(text: string): Project {
  if (text.length > 1_000_000) throw new Error('Project is too large. Choose a spoilboard project under 1 MB.');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON. Your current project was not changed.'); }
  const result = projectSchema.safeParse(data);
  if (!result.success) throw new Error('Malformed or unsupported spoilboard project. Use a version 1 Only CNCs project; your current project was not changed.');
  return result.data;
}
export const fromDisplay = (value: number, unit: Config['unit']) => value * (unit === 'in' ? 25.4 : 1);
export const toDisplay = (mm: number, unit: Config['unit']) => mm / (unit === 'in' ? 25.4 : 1);
