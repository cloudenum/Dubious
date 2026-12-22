export class PdfPasswordRequiredError extends Error {
  constructor() {
    super("This PDF is password protected.");
    this.name = "PdfPasswordRequiredError";
  }
}
