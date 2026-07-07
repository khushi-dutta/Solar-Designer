// =============================================================================
// FabricationBatch — project-wide fabrication drawing generation
//
// `buildFabricationBatch` is the pure CPU-bound build (structural solve for
// every sub-array + document composition). `generateFabricationBatch` runs it
// in a Web Worker so the UI stays responsive (same spawn pattern as
// ShadingEngine.runWorker); environments without Worker (unit tests, SSR)
// fall back to the same pure function on the calling thread.
// =============================================================================

import { generateStructure, resolveMountingConfig } from './MountingStructureEngine';
import { buildFabricationDrawingSetHtmlForAll, type FabDrawingMeta, type FabDrawingSubject } from './FabricationDrawingSet';
import { exportFabricationDrawingSetDxfForAll } from './FabricationDrawingSetDxf';
import type { DesignSubArray, ModuleSpec } from '../store/types';

export interface FabricationBatchItem {
  subArray: DesignSubArray;
  moduleSpec: ModuleSpec;
  roof?: unknown;
  baseElevationM: number;
  siteLat?: number;
  siteLng?: number;
  pxPerMeter: number;
}

export interface FabricationBatchInput {
  items: FabricationBatchItem[];
  meta: FabDrawingMeta;
  format: 'pdf' | 'cad';
}

export interface FabricationBatchOutput {
  ok: boolean;
  result?: string;
  error?: string;
}

/** Pure batch build — shared by the worker and the synchronous fallback. */
export function buildFabricationBatch(input: FabricationBatchInput): string {
  const subjects: FabDrawingSubject[] = input.items.map(item => {
    const assembly = generateStructure({
      subArray: item.subArray,
      moduleSpec: item.moduleSpec,
      pxPerMeter: item.pxPerMeter,
      baseElevationM: item.baseElevationM,
      siteLat: item.siteLat,
      siteLng: item.siteLng,
      roof: item.roof,
    });
    const config = resolveMountingConfig(item.subArray, { lat: item.siteLat, lng: item.siteLng }, item.roof);
    return { assembly, config, moduleSpec: item.moduleSpec, subArray: item.subArray };
  });
  return input.format === 'pdf'
    ? buildFabricationDrawingSetHtmlForAll(subjects, input.meta)
    : exportFabricationDrawingSetDxfForAll(subjects, input.meta);
}

let activeWorker: Worker | null = null;

export function generateFabricationBatch(input: FabricationBatchInput): Promise<string> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(buildFabricationBatch(input));
  }
  return new Promise((resolve, reject) => {
    // A new request supersedes any batch still running.
    if (activeWorker) activeWorker.terminate();
    const worker = new Worker(new URL('./FabricationBatch.worker.ts', import.meta.url), { type: 'module' });
    activeWorker = worker;
    const done = () => { if (activeWorker === worker) activeWorker = null; worker.terminate(); };
    worker.onmessage = (e: MessageEvent<FabricationBatchOutput>) => {
      done();
      const msg = e.data;
      if (msg.ok && msg.result != null) resolve(msg.result);
      else reject(new Error(msg.error || 'Fabrication batch failed'));
    };
    worker.onerror = (err) => {
      done();
      // Worker bootstrap failures (CSP, bundling) shouldn't kill the feature —
      // fall back to generating on the main thread.
      try { resolve(buildFabricationBatch(input)); }
      catch { reject(err.error instanceof Error ? err.error : new Error(err.message || 'Fabrication batch worker failed')); }
    };
    worker.postMessage(input);
  });
}
