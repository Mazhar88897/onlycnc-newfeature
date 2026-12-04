import type { Unit } from './model.ts';
import { MAX_VECTOR_FILE_BYTES, type VectorImportResult } from './vector-import-shared.ts';
import { importSvgText } from './import-svg.ts';
import { importDxfText } from './import-dxf.ts';

export { MAX_VECTOR_FILE_BYTES };
export type { VectorImportResult };

export async function importVectorText(
  fileName: string,
  text: string,
  unit: Unit,
  workArea: { width: number; height: number },
): Promise<VectorImportResult> {
  const extension = fileName.split('.').at(-1)?.toLowerCase();
  if (extension === 'eps' || extension === 'ai') {
    throw new Error(`${extension.toUpperCase()} files are not supported yet. Their vector content cannot be converted reliably in the browser. Export or save the artwork as SVG or DXF, then import that file.`);
  }
  if (extension === 'svg') return importSvgText(fileName, text, workArea);
  if (extension === 'dxf') return importDxfText(fileName, text, unit, workArea);
  throw new Error('Choose an SVG or DXF vector file. EPS and Illustrator AI files must first be exported as SVG or DXF.');
}
