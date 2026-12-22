export type { PdfDocument } from "./domain/PdfDocument.ts";
export type { PdfMetadata } from "./domain/PdfMetadata.ts";
export type { PdfEngine } from "./domain/PdfEngine.ts";
export type { CompressionPreset, PdfOptimizer } from "./domain/PdfOptimizer.ts";
export { HyperPdfOptimizerAdapter } from "./infrastructure/hyper/HyperPdfOptimizerAdapter.ts";
export { PdfPasswordRequiredError } from "./domain/PdfPasswordRequiredError.ts";
export type { PageBounds, PageRotation } from "./domain/PdfTypes.ts";
export { MuPdfEngineAdapter } from "./infrastructure/mupdf/MuPdfEngineAdapter.ts";
