import { compress } from "hyper-compress-wasm";
import type { CompressionPreset, PdfOptimizer } from "../../domain/PdfOptimizer.ts";

export class HyperPdfOptimizerAdapter implements PdfOptimizer {
  async compress(source: Uint8Array, preset: CompressionPreset, password?: string): Promise<Uint8Array> {
    const result = await compress(source, { preset, password });
    return new Uint8Array(result.data);
  }
}
