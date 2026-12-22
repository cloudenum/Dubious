export type CompressionPreset = "low" | "medium" | "high" | "lossless";

export interface PdfOptimizer {
  compress(source: Uint8Array, preset: CompressionPreset, password?: string): Promise<Uint8Array>;
}
