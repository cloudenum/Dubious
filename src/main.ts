import { Organizer } from "./organizer/Organizer.ts";
import { HyperPdfOptimizerAdapter, MuPdfEngineAdapter } from "./pdf/index.ts";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app root element");
}

new Organizer(root, new MuPdfEngineAdapter(), new HyperPdfOptimizerAdapter());
