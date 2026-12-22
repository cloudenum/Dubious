import { confirm, open as openFileDialog, save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isTauri } from "@tauri-apps/api/core";
import {
  createIcons,
  Archive,
  Combine,
  Files,
  Image,
  Scissors,
  RotateCcw,
  CopyPlus,
  Trash2,
  ShieldCheck,
  FolderOpen,
  FilePlus2,
  Undo2,
  Redo2,
  RotateCw,
  Crop,
  Stamp,
  Info,
  Images,
  Save,
} from "lucide";
import {
  PdfPasswordRequiredError,
  type CompressionPreset,
  type PageBounds,
  type PdfDocument,
  type PdfEngine,
  type PdfOptimizer,
} from "../pdf/index.ts";
import {
  movePage,
  parseRanges,
  planSave,
  removePage,
  rotatePage,
  splitEveryPage,
  splitAtInterval,
  duplicatePage,
  rotatePageBy,
  cropPages,
  type OrganizerPage,
  type PageStamp,
} from "./PageModel.ts";
import { PageHistory } from "./PageHistory.ts";
import { parseExportDpi } from "./ExportDpi.ts";
import { samePath } from "./FilePath.ts";
import { DocumentSessions } from "./DocumentSessions.ts";
import { actualImageStampBounds, sessionIsDirty, sessionStateKey, stampPageNumber, validateStampRange } from "./StampRange.ts";

const THUMBNAIL_SIZE = 240;
const SLOT_WIDTH = 150;
const SLOT_HEIGHT = 180;
const PDF_FILTERS = [{ name: "PDF", extensions: ["pdf"] }];
const THUMBNAIL_CACHE_LIMIT = 120;
const EMPTY_HISTORY = new PageHistory();
const EMPTY_SELECTION = new Set<number>();
const EMPTY_THUMBNAILS: ThumbnailTask[] = [];

interface SourceDocument {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly password: string;
  readonly document: PdfDocument;
  readonly pageCount: number;
  readonly bounds: ReadonlyMap<number, PageBounds>;
  readonly thumbnails: Map<number, string>;
  readonly failedThumbnails: Set<number>;
}

interface LoadedDocument {
  readonly sources: SourceDocument[];
  pages: OrganizerPage[];
}

interface OrganizerSession {
  readonly id: string;
  loaded: LoadedDocument;
  readonly history: PageHistory;
  readonly selectedPages: Set<number>;
  lastSelectedPosition: number | null;
  thumbnailQueue: ThumbnailTask[];
  baselineKey: string;
}

interface ThumbnailTask {
  readonly doc: number;
  readonly source: number;
}

interface FileInput {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly password?: string;
}

export class Organizer {
  private readonly homeScreen: HTMLElement;
  private readonly organizerScreen: HTMLElement;
  private readonly errorDialog: HTMLDialogElement;
  private readonly errorMessageLabel: HTMLElement;
  private readonly homeResumeRow: HTMLElement;
  private readonly homeResumeDetail: HTMLElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly homeCombineButton: HTMLButtonElement;
  private readonly homeSplitButton: HTMLButtonElement;
  private readonly homeOrganizeButton: HTMLButtonElement;
  private readonly homeImagesButton: HTMLButtonElement;
  private readonly homeCompressButton: HTMLButtonElement;
  private readonly homePdfImagesButton: HTMLButtonElement;
  private readonly homeStampButton: HTMLButtonElement;
  private readonly homeButton: HTMLButtonElement;
  private readonly grid: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly openButton: HTMLButtonElement;
  private readonly addButton: HTMLButtonElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly redoButton: HTMLButtonElement;
  private readonly metadataButton: HTMLButtonElement;
  private readonly rotateAllButton: HTMLButtonElement;
  private readonly cropButton: HTMLButtonElement;
  private readonly saveButton: HTMLButtonElement;
  private readonly splitButton: HTMLButtonElement;
  private readonly nameLabel: HTMLElement;
  private readonly statusLabel: HTMLElement;
  private readonly splitDialog: HTMLDialogElement;
  private readonly metadataDialog: HTMLDialogElement;
  private readonly metadataList: HTMLElement;
  private readonly passwordDialog: HTMLDialogElement;
  private readonly passwordForm: HTMLFormElement;
  private readonly passwordInput: HTMLInputElement;
  private readonly passwordMessage: HTMLElement;
  private readonly commandDialog: HTMLDialogElement;
  private readonly commandSearch: HTMLInputElement;
  private readonly commandResults: HTMLElement;
  private readonly cropDialog: HTMLDialogElement;
  private readonly cropForm: HTMLFormElement;
  private readonly cropInputs: readonly HTMLInputElement[];
  private readonly cropScope: HTMLSelectElement;
  private readonly cropError: HTMLElement;
  private readonly exportButton: HTMLButtonElement;
  private readonly exportDialog: HTMLDialogElement;
  private readonly exportForm: HTMLFormElement;
  private readonly exportFormat: HTMLSelectElement;
  private readonly exportDpi: HTMLSelectElement;
  private readonly exportCustomDpi: HTMLInputElement;
  private readonly compressButton: HTMLButtonElement;
  private readonly compressDialog: HTMLDialogElement;
  private readonly compressForm: HTMLFormElement;
  private readonly compressPreset: HTMLSelectElement;
  private readonly compressEstimate: HTMLElement;
  private readonly stampButton: HTMLButtonElement;
  private readonly stampDialog: HTMLDialogElement;
  private readonly stampForm: HTMLFormElement;
  private readonly stampText: HTMLInputElement;
  private readonly stampImage: HTMLInputElement;
  private readonly stampOpacity: HTMLInputElement;
  private readonly stampOpacityValue: HTMLOutputElement;
  private readonly stampRotation: HTMLInputElement;
  private readonly stampX: HTMLInputElement;
  private readonly stampY: HTMLInputElement;
  private readonly stampSize: HTMLInputElement;
  private readonly stampFontFamily: HTMLSelectElement;
  private readonly stampFontSize: HTMLInputElement;
  private readonly stampTextFont: HTMLElement;
  private readonly stampIncludeText: HTMLInputElement;
  private readonly stampImageScaleField: HTMLElement;
  private readonly stampSizeUnit: HTMLElement;
  private readonly stampInset: HTMLInputElement;
  private readonly stampPageOffset: HTMLInputElement;
  private readonly stampBehind: HTMLInputElement;
  private readonly stampSkipCover: HTMLInputElement;
  private readonly stampFirstPage: HTMLInputElement;
  private readonly stampLastPage: HTMLInputElement;
  private readonly stampPageCount: HTMLElement;
  private readonly stampPlacement: HTMLSelectElement;
  private readonly stampError: HTMLElement;
  private readonly stampCustomCoordinates: HTMLElement;
  private readonly imagesDialog: HTMLDialogElement;
  private readonly imagesForm: HTMLFormElement;
  private readonly imagesPageSize: HTMLSelectElement;
  private readonly imagesOrientation: HTMLSelectElement;
  private readonly imagesMargin: HTMLInputElement;
  private readonly previewDialog: HTMLDialogElement;
  private readonly previewImage: HTMLImageElement;
  private readonly previewScale: HTMLElement;
  private readonly previewViewport: HTMLElement;
  private previewUrl: string | null = null;
  private previewZoom = 1;
  private stampMode: "watermark" | "numbering" | "header" = "watermark";
  private stampImageBytes: Uint8Array | null = null;
  private passwordResolve: ((password: string | null) => void) | null = null;
  private readonly splitForm: HTMLFormElement;
  private readonly splitRanges: HTMLInputElement;
  private readonly splitInterval: HTMLInputElement;
  private readonly splitSummary: HTMLElement;
  private readonly splitError: HTMLElement;
  private readonly splitEveryButton: HTMLButtonElement;
  private readonly splitIntervalButton: HTMLButtonElement;
  private readonly splitSelectionButton: HTMLButtonElement;
  private readonly splitCancelButton: HTMLButtonElement;
  private readonly sessions = new DocumentSessions<OrganizerSession>();
  private pumpingThumbnails = false;
  private thumbnailPumpSessionId: string | null = null;
  private renderRequested = false;
  private draggingPosition: number | null = null;
  private dropInsert: number | null = null;
  private get activeSession(): OrganizerSession | null {
    return this.sessions.active?.state ?? null;
  }

  private get loaded(): LoadedDocument | null { return this.activeSession?.loaded ?? null; }
  private set loaded(value: LoadedDocument | null) {
    const session = this.activeSession;
    if (session && value) session.loaded = value;
  }
  private get history(): PageHistory { return this.activeSession?.history ?? EMPTY_HISTORY; }
  private get selectedPages(): Set<number> { return this.activeSession?.selectedPages ?? EMPTY_SELECTION; }
  private get lastSelectedPosition(): number | null { return this.activeSession?.lastSelectedPosition ?? null; }
  private set lastSelectedPosition(value: number | null) {
    const session = this.activeSession;
    if (session) session.lastSelectedPosition = value;
  }
  private get thumbnailQueue(): ThumbnailTask[] { return this.activeSession?.thumbnailQueue ?? EMPTY_THUMBNAILS; }
  private set thumbnailQueue(value: ThumbnailTask[]) {
    if (this.activeSession) this.activeSession.thumbnailQueue = value;
  }

  constructor(
    root: HTMLElement,
    private readonly engine: PdfEngine,
    private readonly optimizer: PdfOptimizer,
  ) {
    this.homeScreen = requireElement(root, "#home-screen");
    this.organizerScreen = requireElement(root, "#organizer-screen");
    this.errorDialog = requireElement(root, "#home-error-dialog");
    this.errorMessageLabel = requireElement(root, "#home-error-message");
    this.homeResumeRow = requireElement(root, "#home-resume-row");
    this.homeResumeDetail = requireElement(root, "#home-resume-detail");
    this.resumeButton = requireElement(root, "#resume-button");
    this.homeCombineButton = requireElement(root, "#home-combine");
    this.homeSplitButton = requireElement(root, "#home-split");
    this.homeOrganizeButton = requireElement(root, "#home-organize");
    this.homeImagesButton = requireElement(root, "#home-images");
    this.homeCompressButton = requireElement(root, "#home-compress");
    this.homePdfImagesButton = requireElement(root, "#home-pdf-images");
    this.homeStampButton = requireElement(root, "#home-stamp");
    this.homeButton = requireElement(root, "#home-button");
    this.grid = requireElement(root, "#page-grid");
    this.tabs = requireElement(root, "#document-tabs");
    this.openButton = requireElement(root, "#open-button");
    this.addButton = requireElement(root, "#add-button");
    this.undoButton = requireElement(root, "#undo-button");
    this.redoButton = requireElement(root, "#redo-button");
    this.metadataButton = requireElement(root, "#metadata-button");
    this.rotateAllButton = requireElement(root, "#rotate-all-button");
    this.cropButton = requireElement(root, "#crop-button");
    this.saveButton = requireElement(root, "#save-button");
    this.splitButton = requireElement(root, "#split-button");
    this.nameLabel = requireElement(root, "#document-name");
    this.statusLabel = requireElement(root, "#status");
    this.splitDialog = requireElement(root, "#split-dialog");
    this.metadataDialog = requireElement(root, "#metadata-dialog");
    this.metadataList = requireElement(root, "#metadata-list");
    this.passwordDialog = requireElement(root, "#password-dialog");
    this.passwordForm = requireElement(root, "#password-form");
    this.passwordInput = requireElement(root, "#pdf-password");
    this.passwordMessage = requireElement(root, "#password-message");
    this.commandDialog = requireElement(root, "#command-dialog");
    this.commandSearch = requireElement(root, "#command-search");
    this.commandResults = requireElement(root, "#command-results");
    this.cropDialog = requireElement(root, "#crop-dialog");
    this.cropForm = requireElement(root, "#crop-form");
    this.cropInputs = ["#crop-left", "#crop-top", "#crop-right", "#crop-bottom"].map((selector) => requireElement(root, selector));
    this.cropScope = requireElement(root, "#crop-scope");
    this.cropError = requireElement(root, "#crop-error");
    this.exportButton = requireElement(root, "#export-images-button");
    this.exportDialog = requireElement(root, "#export-dialog");
    this.exportForm = requireElement(root, "#export-form");
    this.exportFormat = requireElement(root, "#export-format");
    this.exportDpi = requireElement(root, "#export-dpi");
    this.exportCustomDpi = requireElement(root, "#export-custom-dpi");
    this.compressButton = requireElement(root, "#compress-button");
    this.compressDialog = requireElement(root, "#compress-dialog");
    this.compressForm = requireElement(root, "#compress-form");
    this.compressPreset = requireElement(root, "#compress-preset");
    this.compressEstimate = requireElement(root, "#compress-estimate");
    this.stampButton = requireElement(root, "#stamp-button");
    this.stampDialog = requireElement(root, "#stamp-dialog");
    this.stampForm = requireElement(root, "#stamp-form");
    this.stampText = requireElement(root, "#stamp-text");
    this.stampImage = requireElement(root, "#stamp-image");
    this.stampOpacity = requireElement(root, "#stamp-opacity");
    this.stampOpacityValue = requireElement(root, "#stamp-opacity-value");
    this.stampRotation = requireElement(root, "#stamp-rotation");
    this.stampX = requireElement(root, "#stamp-x");
    this.stampY = requireElement(root, "#stamp-y");
    this.stampSize = requireElement(root, "#stamp-size");
    this.stampFontFamily = requireElement(root, "#stamp-font-family");
    this.stampFontSize = requireElement(root, "#stamp-font-size");
    this.stampTextFont = requireElement(root, "#stamp-text-font");
    this.stampIncludeText = requireElement(root, "#stamp-include-text");
    this.stampImageScaleField = requireElement(root, "#stamp-image-scale-field");
    this.stampSizeUnit = requireElement(root, "#stamp-size-unit");
    this.stampInset = requireElement(root, "#stamp-inset");
    this.stampPageOffset = requireElement(root, "#stamp-page-offset");
    requireElement<HTMLElement>(root, "#stamp-size-label").textContent = "Image scale";
    this.stampBehind = requireElement(root, "#stamp-behind");
    this.stampSkipCover = requireElement(root, "#stamp-skip-cover");
    this.stampFirstPage = requireElement(root, "#stamp-first-page");
    this.stampLastPage = requireElement(root, "#stamp-last-page");
    this.stampPageCount = requireElement(root, "#stamp-page-count");
    this.stampPlacement = requireElement(root, "#stamp-placement");
    this.stampError = requireElement(root, "#stamp-error");
    this.stampCustomCoordinates = requireElement(root, "#stamp-custom-coordinates");
    this.imagesDialog = requireElement(root, "#images-dialog");
    this.imagesForm = requireElement(root, "#images-form");
    this.imagesPageSize = requireElement(root, "#images-page-size");
    this.imagesOrientation = requireElement(root, "#images-orientation");
    this.imagesMargin = requireElement(root, "#images-margin");
    this.previewDialog = requireElement(root, "#preview-dialog");
    this.previewImage = requireElement(root, "#preview-image");
    this.previewScale = requireElement(root, "#preview-scale");
    this.previewViewport = requireElement(root, "#preview-viewport");
    this.splitForm = requireElement(root, "#split-form");
    this.splitRanges = requireElement(root, "#split-ranges");
    this.splitInterval = requireElement(root, "#split-interval");
    this.splitSummary = requireElement(root, "#split-summary");
    this.splitError = requireElement(root, "#split-error");
    this.splitEveryButton = requireElement(root, "#split-every");
    this.splitIntervalButton = requireElement(root, "#split-interval-button");
    this.splitSelectionButton = requireElement(root, "#split-selection-button");
    this.splitCancelButton = requireElement(root, "#split-cancel");

    this.homeCombineButton.addEventListener("click", () => void this.chooseCombine());
    this.homeSplitButton.addEventListener("click", () => void this.choosePdf("split"));
    this.homeOrganizeButton.addEventListener("click", () => void this.choosePdf("organize"));
    this.homeImagesButton.addEventListener("click", () => void this.imagesToPdf());
    this.homeCompressButton.addEventListener("click", () => void this.choosePdf("compress"));
    this.homePdfImagesButton.addEventListener("click", () => void this.choosePdf("export-images"));
    this.homeStampButton.addEventListener("click", () => void this.choosePdf("stamp"));
    this.homeButton.addEventListener("click", () => this.showHome());
    requireElement<HTMLButtonElement>(root, "#home-error-close").addEventListener("click", () => this.errorDialog.close());
    this.resumeButton.addEventListener("click", () => this.showOrganizer());
    this.openButton.addEventListener("click", () => void this.openPdf());
    this.addButton.addEventListener("click", () => void this.addPdfs());
    this.undoButton.addEventListener("click", () => this.undo());
    this.redoButton.addEventListener("click", () => this.redo());
    this.metadataButton.addEventListener("click", () => this.openMetadata());
    this.rotateAllButton.addEventListener("click", () => this.rotateAll());
    this.cropButton.addEventListener("click", () => this.openCropDialog());
    this.exportButton.addEventListener("click", () => this.exportDialog.showModal());
    this.exportDpi.addEventListener("change", () => {
      this.exportCustomDpi.hidden = this.exportDpi.value !== "custom";
      if (!this.exportCustomDpi.hidden) this.exportCustomDpi.focus();
    });
    this.exportForm.addEventListener("submit", (event) => { event.preventDefault(); void this.exportPages(); });
    requireElement<HTMLButtonElement>(root, "#export-cancel").addEventListener("click", () => this.exportDialog.close());
    this.compressButton.addEventListener("click", () => this.openCompressDialog());
    this.compressPreset.addEventListener("change", () => this.updateCompressionEstimate());
    this.compressForm.addEventListener("submit", (event) => { event.preventDefault(); void this.saveCompressed(); });
    requireElement<HTMLButtonElement>(root, "#compress-cancel").addEventListener("click", () => this.compressDialog.close());
    this.stampButton.addEventListener("click", () => this.openStampDialog("watermark"));
    this.stampSize.addEventListener("input", () => this.updateStampPreview());
    this.stampImage.addEventListener("change", () => this.updateStampPreview());
    this.stampText.addEventListener("input", () => this.updateStampPreview());
    this.stampFontFamily.addEventListener("change", () => this.updateStampPreview());
    this.stampFontSize.addEventListener("input", () => this.updateStampPreview());
    this.stampInset.addEventListener("input", () => this.updateStampPageRange());
    this.stampIncludeText.addEventListener("change", () => {
      this.stampText.disabled = this.stampImageBytes !== null && !this.stampIncludeText.checked;
      this.updateStampPreview();
    });
    this.stampFirstPage.addEventListener("input", () => this.updateStampPageRange());
    this.stampLastPage.addEventListener("input", () => this.updateStampPageRange());
    this.stampOpacity.addEventListener("input", () => {
      this.stampOpacityValue.value = `${this.stampOpacity.value}%`;
      this.stampOpacityValue.textContent = `${this.stampOpacity.value}%`;
    });
    this.stampPlacement.addEventListener("change", () => {
      this.stampCustomCoordinates.hidden = this.stampPlacement.value !== "custom";
    });
    this.stampForm.addEventListener("submit", (event) => { event.preventDefault(); this.applyStamp(); });
    this.stampImage.addEventListener("change", () => {
      const file = this.stampImage.files?.[0];
      if (file) void file.arrayBuffer().then((buffer) => { this.stampImageBytes = new Uint8Array(buffer); });
      else this.stampImageBytes = null;
    });
    requireElement<HTMLButtonElement>(root, "#stamp-image-pick").addEventListener("click", () => void this.pickStampImage());
    requireElement<HTMLButtonElement>(root, "#stamp-image-clear").addEventListener("click", () => {
      this.clearStampImage();
      requireElement<HTMLButtonElement>(root, "#stamp-image-clear").hidden = true;
    });
    requireElement<HTMLButtonElement>(root, "#stamp-cancel").addEventListener("click", () => this.stampDialog.close());
    this.imagesForm.addEventListener("submit", (event) => { event.preventDefault(); void this.createImagePdf(); });
    requireElement<HTMLButtonElement>(root, "#images-cancel").addEventListener("click", () => this.imagesDialog.close());
    requireElement<HTMLButtonElement>(root, "#preview-close").addEventListener("click", () => this.closePreview());
    requireElement<HTMLButtonElement>(root, "#preview-zoom-in").addEventListener("click", () => this.setPreviewZoom(this.previewZoom * 1.25));
    requireElement<HTMLButtonElement>(root, "#preview-zoom-out").addEventListener("click", () => this.setPreviewZoom(this.previewZoom / 1.25));
    requireElement<HTMLButtonElement>(root, "#preview-fit").addEventListener("click", () => this.fitPreview());
    this.previewViewport.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      this.setPreviewZoom(this.previewZoom * (event.deltaY < 0 ? 1.1 : 0.9));
    }, { passive: false });
    this.previewViewport.addEventListener("pointerdown", (event) => this.startPreviewPan(event));
    this.previewImage.addEventListener("load", () => this.fitPreview());
    this.cropForm.addEventListener("submit", (event) => { event.preventDefault(); this.applyCrop(); });
    requireElement<HTMLButtonElement>(root, "#crop-cancel").addEventListener("click", () => this.cropDialog.close());
    requireElement<HTMLButtonElement>(root, "#metadata-close").addEventListener("click", () => this.metadataDialog.close());
    this.passwordForm.addEventListener("submit", (event) => {
      event.preventDefault();
      this.passwordDialog.close();
      this.passwordResolve?.(this.passwordInput.value);
      this.passwordResolve = null;
    });
    this.passwordDialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.passwordDialog.close();
      this.passwordResolve?.(null);
      this.passwordResolve = null;
    });
    this.commandSearch.addEventListener("input", () => this.renderCommands());
    this.commandResults.addEventListener("click", (event) => this.runCommand(event));
    requireElement<HTMLButtonElement>(root, "#password-cancel").addEventListener("click", () => {
      this.passwordDialog.close();
      this.passwordResolve?.(null);
      this.passwordResolve = null;
    });
    this.saveButton.addEventListener("click", () => void this.saveAs());
    this.splitButton.addEventListener("click", () => this.openSplitDialog());
    this.splitForm.addEventListener("submit", (event) => {
      event.preventDefault();
      this.submitSplitRanges();
    });
    this.splitEveryButton.addEventListener("click", () => this.submitSplitEveryPage());
    this.splitIntervalButton.addEventListener("click", () => this.submitSplitInterval());
    this.splitSelectionButton.addEventListener("click", () => this.submitSplitSelection());
    this.splitCancelButton.addEventListener("click", () => this.splitDialog.close());
    this.grid.addEventListener("click", (event) => this.handleGridClick(event));
    this.grid.addEventListener("click", (event) => this.handleCardSelection(event as MouseEvent));
    this.grid.addEventListener("keydown", (event) => this.handlePageKeydown(event));
    this.grid.addEventListener("pointerdown", (event) => this.handlePointerDown(event));
    this.grid.addEventListener("pointermove", (event) => this.handlePointerMove(event));
    this.grid.addEventListener("pointerup", () => this.handlePointerUp());
    this.tabs.addEventListener("click", (event) => this.handleTabClick(event));
    if (isTauri()) {
      void getCurrentWebview().onDragDropEvent((event) => {
        if (event.payload.type === "drop") void this.openDroppedPdfs(event.payload.paths);
      });
    }
    this.grid.addEventListener("scroll", () => this.scheduleRender());
    window.addEventListener("resize", () => this.scheduleRender());
    window.addEventListener("keydown", (event) => this.handleShortcut(event));
    window.addEventListener("beforeunload", () => this.closeAllSessions());
    root.addEventListener("dragover", (event) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    });
    root.addEventListener("drop", (event) => void this.handleFileDrop(event));

    this.render();
    this.renderIcons(root);
  }

  private showHome(): void {
    this.organizerScreen.hidden = true;
    this.homeScreen.hidden = false;
    const active = this.activeSession;
    this.homeResumeRow.hidden = !active;
    this.homeResumeDetail.textContent = active
      ? `${baseName(active.loaded.sources[0].path)} · ${active.loaded.pages.length} pages · ${this.sessions.all.length} open document${this.sessions.all.length === 1 ? "" : "s"}`
      : "";
    (active ? this.resumeButton : this.homeCombineButton).focus();
  }

  private showOrganizer(): void {
    this.homeScreen.hidden = true;
    this.organizerScreen.hidden = false;
    this.homeResumeRow.hidden = true;
    this.render();
    this.openButton.focus();
  }

  private async chooseCombine(): Promise<void> {
    try {
      const inputs = await this.pickPdfs(true);
      if (inputs.length === 0) {
        return;
      }
      await this.openNewSession(inputs);
      this.showOrganizer();
    } catch (error) {
      this.setHomeStatus(errorMessage(error), true);
    }
  }

  private async choosePdf(action: "split" | "organize" | "compress" | "export-images" | "stamp"): Promise<void> {
    try {
      const inputs = await this.pickPdfs(false);
      if (inputs.length === 0) {
        return;
      }
      await this.openNewSession(inputs);
      this.showOrganizer();
      if (action === "split") {
        this.openSplitDialog();
      } else if (action === "compress") {
        this.openCompressDialog();
      } else if (action === "export-images") {
        this.exportDialog.showModal();
      } else if (action === "stamp") {
        this.openStampDialog("watermark");
      }
    } catch (error) {
      this.setHomeStatus(errorMessage(error), true);
    }
  }

  private async pickPdfs(multiple: boolean): Promise<FileInput[]> {
    const selected = await openFileDialog({
      multiple,
      directory: false,
      filters: PDF_FILTERS,
    });
    const paths: string[] = Array.isArray(selected) ? selected : selected ? [selected] : [];
    const inputs: FileInput[] = [];
    for (const path of paths) {
      inputs.push({ path, bytes: await readFile(path) });
    }
    return inputs;
  }

  private async handleFileDrop(event: DragEvent): Promise<void> {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files].filter((file) => /\.pdf$/i.test(file.name));
    if (files.length === 0) {
      this.setStatus("Drop PDF files to open them.", true);
      return;
    }
    try {
      const inputs = await Promise.all(files.map(async (file) => ({
        path: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      })));
      if (this.loaded) await this.appendSources(this.loaded, inputs);
      else await this.openNewSession(inputs);
      this.showOrganizer();
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private async openDroppedPdfs(paths: string[]): Promise<void> {
    const pdfs = paths.filter((path) => /\.pdf$/i.test(path));
    if (!pdfs.length) return;
    try {
      const inputs: FileInput[] = [];
      for (const path of pdfs) inputs.push({ path, bytes: await readFile(path) });
      if (this.loaded) await this.appendSources(this.loaded, inputs);
      else await this.openNewSession(inputs);
      this.showOrganizer();
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private setHomeStatus(text: string, isError = false): void {
    if (!isError) return;
    this.showError(text);
  }

  private async imagesToPdf(): Promise<void> {
    try {
      const selected = await openFileDialog({
        multiple: true,
        directory: false,
        filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
      });
      const paths: string[] = Array.isArray(selected) ? selected : selected ? [selected] : [];
      if (paths.length === 0) return;
      const images: { bytes: Uint8Array; format: "png" | "jpg" | "webp" }[] = [];
      for (const path of paths) {
        const extension = path.split(".").pop()?.toLowerCase();
        const format = extension === "png" ? "png" : extension === "webp" ? "webp" : "jpg";
        images.push({ bytes: await readFile(path), format });
      }
      this.pendingImages = { paths, images };
      this.imagesDialog.showModal();
    } catch (error) {
      this.setHomeStatus(errorMessage(error), true);
    }
  }

  private pendingImages: { paths: string[]; images: { bytes: Uint8Array; format: "png" | "jpg" | "webp" }[] } | null = null;

  private async createImagePdf(): Promise<void> {
    const pending = this.pendingImages;
    if (!pending) return;
    try {
      const marginPoints = Number(this.imagesMargin.value) * 72 / 25.4;
      const bytes = this.engine.createFromImages(
        pending.images,
        this.imagesPageSize.value as "fit" | "a4" | "letter",
        this.imagesOrientation.value as "auto" | "portrait" | "landscape",
        marginPoints,
      );
      await this.openNewSession([{ path: `${baseName(pending.paths[0])}-images.pdf`, bytes }]);
      this.imagesDialog.close();
      this.pendingImages = null;
      this.showOrganizer();
    } catch (error) {
      this.setHomeStatus(errorMessage(error), true);
    }
  }

  private async exportPages(): Promise<void> {
    const loaded = this.loaded;
    if (!loaded) return;
    this.exportDialog.close();
    try {
      const folder = await openFileDialog({ title: "Choose image export folder", directory: true, multiple: false });
      if (typeof folder !== "string") return;
      const output = this.engine.open(this.buildOutput(loaded), loaded.sources[0].password);
      try {
        const format = this.exportFormat.value as "png" | "jpg";
        const dpi = parseExportDpi(this.exportDpi.value, this.exportCustomDpi.value);
        const trimmed = folder.replace(/[\\/]+$/, "");
        const separator = folder.includes("\\") ? "\\" : "/";
        const base = baseName(loaded.sources[0].path).replace(/\.pdf$/i, "");
        const count = output.pageCount();
        const positions = this.selectedPages.size > 0
          ? [...this.selectedPages].sort((left, right) => left - right)
          : Array.from({ length: count }, (_, index) => index);
        const targets = positions.map((page) => `${trimmed}${separator}${base}-${String(page + 1).padStart(3, "0")}.${format}`);
        let collisions = 0;
        for (const target of targets) if (await fileExists(target)) collisions += 1;
        if (collisions > 0) {
          const overwrite = await confirm(`Replace ${collisions} existing image file(s)?`, { title: "Overwrite image files?", kind: "warning" });
          if (!overwrite) return;
        }
        for (let index = 0; index < positions.length; index += 1) {
          const page = positions[index];
          const bytes = output.exportPage(page, dpi, format);
          await writeFile(targets[index], bytes);
          this.setStatus(`Exported page ${page + 1} of ${count}`);
        }
        this.setStatus(`Exported ${positions.length} images to ${folder}`);
      } finally {
        output.close();
      }
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private async openCompressDialog(): Promise<void> {
    if (!this.loaded) return;
    this.compressDialog.showModal();
    await this.updateCompressionEstimate();
  }

  private async updateCompressionEstimate(): Promise<void> {
    if (!this.loaded) return;
    try {
      this.compressEstimate.textContent = "Optimizing PDF…";
      const result = await this.optimizer.compress(
        this.buildOutput(this.loaded),
        this.compressPreset.value as CompressionPreset,
        this.loaded.sources[0].password,
      );
      const original = this.loaded.sources.reduce((sum, source) => sum + source.bytes.byteLength, 0);
      const change = ((original - result.byteLength) / original) * 100;
      this.compressEstimate.textContent = `Estimated output: ${formatBytes(result.byteLength)} (${change >= 0 ? `${change.toFixed(1)}% smaller` : `${Math.abs(change).toFixed(1)}% larger`})`;
    } catch (error) {
      this.compressEstimate.textContent = errorMessage(error);
    }
  }

  private async saveCompressed(): Promise<void> {
    const loaded = this.loaded;
    if (!loaded) return;
    this.compressDialog.close();
    try {
      const path = await saveFileDialog({ defaultPath: loaded.sources[0].path, filters: PDF_FILTERS });
      if (!path) return;
      if (loaded.sources.some((source) => samePath(source.path, path))) {
        const overwrite = await confirm("This file is one of the original PDFs. Overwriting it cannot be undone. Continue?", { title: "Overwrite original PDF?", kind: "warning" });
        if (!overwrite) return;
      }
      if (await fileExists(path) && !loaded.sources.some((source) => samePath(source.path, path))) {
        const overwrite = await confirm(`A file already exists at ${path}. Replace it?`, { title: "Overwrite file?", kind: "warning" });
        if (!overwrite) return;
      }
      this.setStatus("Compressing PDF…");
      const bytes = await this.optimizer.compress(
        this.buildOutput(loaded),
        this.compressPreset.value as CompressionPreset,
        loaded.sources[0].password,
      );
      await writeFile(path, bytes);
      const session = this.activeSession;
      if (session) session.baselineKey = sessionStateKey(session.loaded.pages);
      this.renderTabs();
      this.setStatus(`Compressed PDF saved (${formatBytes(bytes.byteLength)})`);
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private openStampDialog(mode: "watermark" | "numbering" | "header"): void {
    if (!this.loaded) return;
    this.stampMode = mode;
    requireElement<HTMLElement>(this.stampDialog, "#stamp-title").textContent =
      mode === "watermark" ? "Text watermark" : mode === "numbering" ? "Page numbering" : "Headers and footers";
    this.stampText.value = mode === "numbering" ? "Page {page} of {total_pages}" : mode === "header" ? "{date} — {title}" : "CONFIDENTIAL";
    if (this.loaded) this.stampLastPage.value = String(this.loaded.pages.length);
      this.stampText.disabled = mode === "watermark" && this.stampImageBytes !== null && !this.stampIncludeText.checked;
    this.stampIncludeText.hidden = mode !== "watermark";
    this.stampImage.disabled = mode !== "watermark";
    requireElement<HTMLButtonElement>(this.stampDialog, "#stamp-image-pick").disabled = mode !== "watermark";
    this.stampOpacity.disabled = mode !== "watermark";
    this.stampRotation.disabled = mode !== "watermark";
    this.stampSizeUnit.textContent = "percent of original";
    this.stampTextFont.hidden = mode === "watermark";
    this.stampImageScaleField.hidden = mode !== "watermark" || this.stampImageBytes === null;
    this.stampPageOffset.disabled = mode !== "numbering";
    this.stampInset.disabled = mode === "watermark";
    requireElement<HTMLElement>(this.stampDialog, "#stamp-inset-field").hidden = mode === "watermark";
    requireElement<HTMLElement>(this.stampDialog, "#stamp-page-offset-field").hidden = mode !== "numbering";
    this.stampSize.disabled = mode !== "watermark";
    this.stampOpacityValue.value = `${this.stampOpacity.value}%`;
    this.stampOpacityValue.textContent = `${this.stampOpacity.value}%`;
    this.stampCustomCoordinates.hidden = this.stampPlacement.value !== "custom";
    this.stampError.textContent = "";
    this.updateStampPreview();
    this.updateStampPageRange();
    this.stampDialog.showModal();
    this.stampText.focus();
  }

  private async pickStampImage(): Promise<void> {
    try {
      const path = await openFileDialog({ multiple: false, directory: false, filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg"] }] });
      if (typeof path !== "string") return;
      this.stampImageBytes = await readFile(path);
      this.stampImage.value = baseName(path);
      this.stampImageScaleField.hidden = false;
      requireElement<HTMLButtonElement>(this.stampDialog, "#stamp-image-clear").hidden = false;
      this.stampText.disabled = this.stampMode === "watermark" && !this.stampIncludeText.checked;
      this.updateStampPreview();
    } catch (error) {
      this.stampError.textContent = errorMessage(error);
    }
  }

  private clearStampImage(): void {
    this.stampImageBytes = null;
    this.stampImage.value = "";
    this.stampImageScaleField.hidden = true;
    this.stampText.disabled = false;
    requireElement<HTMLButtonElement>(this.stampDialog, "#stamp-image-clear").hidden = true;
    this.updateStampPreview();
  }

  private updateStampPreview(): void {
    const preview = requireElement<HTMLElement>(this.stampDialog, "#stamp-preview-sample");
    preview.textContent = this.stampImageBytes
      ? this.stampIncludeText.checked
        ? `${this.stampImage.value || "Image watermark"} · ${this.stampText.value}`
        : this.stampImage.value || "Image watermark"
      : this.stampText.value || "Text preview";
    preview.style.opacity = String(Number(this.stampOpacity.value) / 100);
    const previewScale = this.stampImageBytes ? Number(this.stampSize.value) / 100 : Number(this.stampFontSize.value) / 24;
    preview.style.transform = `rotate(${Number(this.stampRotation.value)}deg) scale(${previewScale})`;
    preview.style.fontFamily = this.stampFontFamily.value === "Times-Roman" ? "Georgia, serif"
      : this.stampFontFamily.value === "Courier" ? "monospace" : "Arial, sans-serif";
  }

  private updateStampPageRange(): void {
    const count = this.loaded?.pages.length ?? 0;
    const first = Number(this.stampFirstPage.value);
    const last = Number(this.stampLastPage.value);
    const valid = Number.isInteger(first) && Number.isInteger(last) && first >= 1 && last >= first && last <= count;
    const inset = Number(this.stampInset.value);
    const insetValid = Number.isFinite(inset) && inset >= 0 && inset <= 100;
    this.stampPageCount.textContent = valid && insetValid
      ? `Will stamp pages ${first}–${last} of ${count}`
      : !insetValid
        ? "Header/footer inset must be between 0 and 100 mm."
        : `Enter a page range from 1 to ${count}; end page must be at least start page.`;
    this.stampPageCount.classList.toggle("error", !valid || !insetValid);
  }

  private updateSessionDirtyState(): void {
    this.renderTabs();
    this.render();
  }

  private async applyStamp(): Promise<void> {
    const loaded = this.loaded;
    if (!loaded) return;
    try {
      const firstPage = Number(this.stampFirstPage.value);
      const lastPage = Number(this.stampLastPage.value);
      validateStampRange(firstPage, lastPage, loaded.pages.length);
      if (this.stampMode === "watermark" &&
        ((!this.stampImageBytes && !this.stampText.value.trim()) ||
         (this.stampImageBytes && this.stampIncludeText.checked && !this.stampText.value.trim()))) {
        throw new RangeError("Enter watermark text or choose an image");
      }
      const firstApplied = Math.max(firstPage, this.stampSkipCover.checked ? 2 : 1);
      if (firstApplied > lastPage) throw new RangeError("Page range excludes every page; include at least one page");
      if (this.stampMode === "numbering") {
        const startNumber = Number(this.stampPageOffset.value);
        if (!Number.isInteger(startNumber) || startNumber < 1) throw new RangeError("Starting page number must be a positive whole number");
      }
      if (this.stampMode !== "watermark") {
        const inset = Number(this.stampInset.value);
        if (!Number.isFinite(inset) || inset < 0 || inset > 100) throw new RangeError("Header/footer inset must be between 0 and 100 mm");
      }
      if (Number(this.stampOpacity.value) === 0) {
        const applyInvisible = await confirm("Opacity is 0%, so the stamp will be invisible. Apply it anyway?", { title: "Invisible stamp", kind: "warning" });
        if (!applyInvisible) return;
      }
      const template = this.stampText.value;
      const now = new Date().toLocaleDateString();
      const title = loaded.sources[0].document.metadata().title;
      const imageDimensions = this.stampImageBytes ? await readImageDimensions(this.stampImageBytes) : null;
      this.recordHistory();
      for (let index = 0; index < loaded.pages.length; index += 1) {
        if (this.stampSkipCover.checked && index === 0) continue;
        if (index + 1 < firstPage || index + 1 > lastPage) continue;
        const text = template
          .replace(/\{page\}/g, String(stampPageNumber(index, Number(this.stampPageOffset.value))))
          .replace(/\{total_pages\}/g, String(loaded.pages.length))
          .replace(/\{date\}/g, now)
          .replace(/\{title\}/g, title);
        const position = this.stampPosition(index, imageDimensions);
        const textSize = Number(this.stampFontSize.value);
        const image = this.stampMode === "watermark" ? this.stampImageBytes : null;
        const includeText = !image || this.stampIncludeText.checked;
        const stamp: PageStamp = {
          text: includeText ? text : undefined,
          opacity: this.stampMode === "watermark" ? Number(this.stampOpacity.value) / 100 : 1,
          rotation: Number(this.stampRotation.value),
          x: position.x,
          y: position.y,
          size: image ? 24 : textSize,
          font: this.stampMode === "watermark" ? "Helvetica" : this.stampFontFamily.value as PageStamp["font"],
          width: image ? position.width : undefined,
          height: image ? position.height : undefined,
          behind: this.stampBehind.checked,
        };
        loaded.pages[index] = {
          ...loaded.pages[index],
          stamps: [...(loaded.pages[index].stamps ?? []), ...(image ? [{ ...stamp, image }] : []), ...(!image || includeText ? [{ ...stamp, image: undefined }] : [])],
        };
      }
      this.stampDialog.close();
      this.updateSessionDirtyState();
      this.setStatus("Stamp applied; save as to write output");
    } catch (error) {
      this.stampError.textContent = errorMessage(error);
    }
  }

  private stampPosition(
    index: number,
    imageDimensions: { width: number; height: number } | null = null,
  ): { x: number; y: number; width: number; height: number } {
    const page = this.loaded!.pages[index];
    const bounds = this.loaded!.sources[page.doc].bounds.get(page.source)!;
    const pageWidth = bounds[2] - bounds[0];
    const pageHeight = bounds[3] - bounds[1];
    const imageSize = imageDimensions
      ? actualImageStampBounds(imageDimensions.width * 72 / 96, imageDimensions.height * 72 / 96, Number(this.stampSize.value))
      : null;
    const width = imageSize?.width ?? Number(this.stampFontSize.value) * 7;
    const height = imageSize?.height ?? Number(this.stampFontSize.value);
    const offsetX = Number(this.stampX.value);
    const offsetY = Number(this.stampY.value);
    const pad = Number(this.stampInset.value) * 72 / 25.4;
    const placements: Record<string, { x: number; y: number }> = {
      "header-left": { x: pad, y: pad },
      "header-center": { x: bounds[0] + pageWidth / 2 - width / 2, y: pad },
      "header-right": { x: Math.max(pad, pageWidth - pad - width), y: pad },
      "footer-left": { x: pad, y: Math.max(pad, pageHeight - pad - height) },
      "footer-center": { x: bounds[0] + pageWidth / 2 - width / 2, y: Math.max(pad, pageHeight - pad - height) },
      "footer-right": { x: Math.max(pad, pageWidth - pad - width), y: Math.max(pad, pageHeight - pad - height) },
    };
    const placement = placements[this.stampPlacement.value] ?? { x: bounds[0] + offsetX, y: bounds[3] - offsetY - height };
    const clamped = {
      x: Math.max(bounds[0], Math.min(bounds[2] - width, placement.x + (this.stampPlacement.value === "custom" ? offsetX : 0))),
      y: Math.max(bounds[1], Math.min(bounds[3] - height, placement.y - (this.stampPlacement.value === "custom" ? offsetY : 0))),
    };
    return { ...clamped, width, height };
  }

  private async openPdf(): Promise<void> {
    try {
      const inputs = await this.pickPdfs(false);
      if (inputs.length === 0) {
        return;
      }
      await this.openNewSession(inputs);
      this.showOrganizer();
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private async addPdfs(): Promise<void> {
    try {
      const inputs = await this.pickPdfs(true);
      if (inputs.length === 0) {
        return;
      }

      if (this.loaded) {
        await this.appendSources(this.loaded, inputs);
      } else {
        await this.openNewSession(inputs);
        this.showOrganizer();
      }
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private async replaceDocument(inputs: readonly FileInput[]): Promise<void> {
    const sources: SourceDocument[] = [];
    const pages: OrganizerPage[] = [];
    try {
      for (const [doc, input] of inputs.entries()) {
        const indexed = await this.indexSource(input, doc);
        sources.push(indexed.source);
        pages.push(...indexed.pages);
      }
    } catch (error) {
      for (const source of sources) {
        source.document.close();
      }
      throw error;
    }

    const loaded = { sources, pages };
    this.openSession(loaded);
    this.setStatus(`${pages.length} page${pages.length === 1 ? "" : "s"} loaded`);
    this.renderTabs();
    this.render();
    void this.pumpThumbnails();
  }

  private async openNewSession(inputs: readonly FileInput[]): Promise<void> {
    await this.replaceDocument(inputs);
  }

  private openSession(
    loaded: LoadedDocument,
    history = new PageHistory(),
    selectedPages = new Set<number>(),
    thumbnailQueue: ThumbnailTask[] = [],
  ): OrganizerSession {
    const session: OrganizerSession = {
      id: crypto.randomUUID(),
      loaded,
      history,
      selectedPages,
      lastSelectedPosition: null,
      thumbnailQueue,
      baselineKey: sessionStateKey(loaded.pages),
    };
    this.sessions.open(session.id, session);
    this.renderTabs();
    return session;
  }

  private activateSession(id: string): void {
    if (this.sessions.active?.id === id) return;
    try { this.sessions.activate(id); } catch { return; }
    this.draggingPosition = null;
    this.dropInsert = null;
    this.renderTabs();
    this.render();
    void this.pumpThumbnails();
  }

  private async closeSession(id: string): Promise<void> {
    const candidate = this.sessions.all.find((entry) => entry.id === id)?.state;
    if (!candidate) return;
    if (sessionIsDirty(candidate.loaded.pages, candidate.baselineKey)) {
      const discard = await confirm(
        `Close ${baseName(candidate.loaded.sources[0].path)} and discard unsaved page edits?`,
        { title: "Discard unsaved edits?", kind: "warning" },
      );
      if (!discard) return;
    }
    const wasActive = this.sessions.active?.id === id;
    let closed: OrganizerSession;
    try { closed = this.sessions.close(id).closed.state; } catch { return; }
    this.closeDocument(closed.loaded);
    this.renderTabs();
    if (wasActive) this.render();
    if (this.sessions.all.length === 0) this.showHome();
    else void this.pumpThumbnails();
  }

  private closeDocument(loaded: LoadedDocument): void {
    for (const source of loaded.sources) {
      for (const url of source.thumbnails.values()) URL.revokeObjectURL(url);
      source.document.close();
    }
  }

  private closeAllSessions(): void {
    for (const session of this.sessions.all) this.closeDocument(session.state.loaded);
    while (this.sessions.active) this.sessions.close(this.sessions.active.id);
  }

  private renderTabs(): void {
    this.tabs.replaceChildren();
    for (const entry of this.sessions.all) {
      const session = entry.state;
      const tab = document.createElement("div");
      tab.className = "document-tab";
      tab.classList.toggle("active", session.id === this.sessions.active?.id);
      const select = document.createElement("button");
      select.type = "button";
      select.className = "document-tab-select";
      select.dataset.session = session.id;
      select.setAttribute("aria-current", session.id === this.sessions.active?.id ? "true" : "false");
      select.textContent = baseName(session.loaded.sources[0].path);
      const count = document.createElement("span");
      count.className = "document-tab-count";
      count.textContent = String(session.loaded.pages.length);
      select.append(count);
      const dirty = sessionIsDirty(session.loaded.pages, session.baselineKey);
      tab.classList.toggle("dirty", dirty);
      select.title = `${baseName(session.loaded.sources[0].path)} · ${session.loaded.pages.length} pages${dirty ? " · unsaved edits" : ""}`;
      const close = document.createElement("button");
      close.type = "button";
      close.className = "document-tab-close";
      close.dataset.closeSession = session.id;
      close.setAttribute("aria-label", `Close ${baseName(session.loaded.sources[0].path)}`);
      close.title = dirty ? "Close and discard unsaved edits" : "Close tab";
      close.textContent = "×";
      tab.append(select, close);
      this.tabs.append(tab);
    }
  }

  private handleTabClick(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    const close = target?.closest<HTMLButtonElement>("button[data-close-session]");
    if (close?.dataset.closeSession) {
      this.closeSession(close.dataset.closeSession);
      return;
    }
    const select = target?.closest<HTMLButtonElement>("button[data-session]");
    if (select?.dataset.session) this.activateSession(select.dataset.session);
  }

  private async appendSources(loaded: LoadedDocument, inputs: readonly FileInput[]): Promise<void> {
    const firstDoc = loaded.sources.length;
    const added: SourceDocument[] = [];
    const pages: OrganizerPage[] = [];
    try {
      for (const [offset, input] of inputs.entries()) {
        const indexed = await this.indexSource(input, firstDoc + offset);
        added.push(indexed.source);
        pages.push(...indexed.pages);
      }
    } catch (error) {
      for (const source of added) {
        source.document.close();
      }
      throw error;
    }

    this.recordHistory();
    loaded.sources.push(...added);
    loaded.pages.push(...pages);
    this.setStatus(`${loaded.pages.length} pages loaded`);
    this.render();
    void this.pumpThumbnails();
  }

  private async indexSource(
    input: FileInput,
    doc: number,
  ): Promise<{ source: SourceDocument; pages: OrganizerPage[] }> {
    let password = input.password ?? "";
    let pdf: PdfDocument;
    for (;;) {
      try {
        pdf = this.engine.open(input.bytes, password);
        break;
      } catch (error) {
        if (!(error instanceof PdfPasswordRequiredError)) throw error;
        const entered = await this.requestPassword(input.path, password.length > 0);
        if (entered === null) throw new Error("Opening cancelled");
        password = entered;
      }
    }
    try {
      const pageCount = pdf.pageCount();
      if (pageCount === 0) {
        throw new RangeError("PDF has no pages");
      }

      const bounds = new Map<number, PageBounds>();
      const pages: OrganizerPage[] = [];
      for (let source = 0; source < pageCount; source += 1) {
        const storedRotation = pdf.pageRotation(source);
        bounds.set(source, pdf.pageBounds(source));
        pages.push({ doc, source, storedRotation, rotation: storedRotation });
      }

      return {
        source: {
          path: input.path,
          bytes: input.bytes,
          password,
          document: pdf,
          pageCount,
          bounds,
          thumbnails: new Map(),
          failedThumbnails: new Set(),
        },
        pages,
      };
    } catch (error) {
      pdf.close();
      throw error;
    }
  }

  private requestPassword(path: string, incorrect: boolean): Promise<string | null> {
    if (this.passwordResolve) {
      const previous = this.passwordResolve;
      this.passwordResolve = null;
      previous(null);
    }
    this.passwordMessage.textContent = incorrect
      ? `Password was incorrect for ${baseName(path)}. Try again.`
      : `Enter the password to open ${baseName(path)}.`;
    this.passwordInput.value = "";
    this.passwordDialog.showModal();
    this.passwordInput.focus();
    return new Promise((resolve) => {
      this.passwordResolve = resolve;
    });
  }

  private async pumpThumbnails(): Promise<void> {
    const requested = this.activeSession;
    if (!requested) return;
    if (this.pumpingThumbnails) {
      if (this.thumbnailPumpSessionId === requested.id) return;
      return;
    }
    this.pumpingThumbnails = true;
    this.thumbnailPumpSessionId = requested.id;

    try {
      const session = requested;
      while (this.activeSession === session && session.thumbnailQueue.length > 0) {
        const loaded = session.loaded;
        const task = session.thumbnailQueue.shift()!;
        const sourceDoc = loaded.sources[task.doc];
        if (
          !sourceDoc ||
          sourceDoc.thumbnails.has(task.source) ||
          sourceDoc.failedThumbnails.has(task.source)
        ) {
          continue;
        }

        await yieldToBrowser();
        if (this.activeSession !== session || session.loaded !== loaded) {
          continue;
        }

        try {
          const png = sourceDoc.document.renderPage(task.source, THUMBNAIL_SIZE);
          const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
          sourceDoc.thumbnails.set(task.source, url);
          while (loaded.sources.reduce((count, source) => count + source.thumbnails.size, 0) > THUMBNAIL_CACHE_LIMIT) {
            const owner = loaded.sources.find((source) => source.thumbnails.size > 0);
            const first = owner?.thumbnails.keys().next().value;
            if (!owner || first === undefined) break;
            if (first === task.source && owner === sourceDoc && owner.thumbnails.size === 1) break;
            const oldUrl = owner.thumbnails.get(first);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            owner.thumbnails.delete(first);
          }
          this.fillThumbnail(task, url);
        } catch {
          sourceDoc.failedThumbnails.add(task.source);
          this.fillThumbnail(task, null);
        }
      }
    } finally {
      this.pumpingThumbnails = false;
      this.thumbnailPumpSessionId = null;
      if (this.activeSession && this.activeSession.thumbnailQueue.length > 0) void this.pumpThumbnails();
    }
  }

  private fillThumbnail(task: ThumbnailTask, url: string | null): void {
    const card = this.grid.querySelector<HTMLElement>(
      `.page-card[data-doc="${task.doc}"][data-source="${task.source}"]`,
    );
    const sheet = card?.querySelector<HTMLElement>(".page-sheet");
    if (!card || !sheet) {
      return;
    }

    sheet.classList.remove("loading");
    if (url === null) {
      sheet.classList.add("failed");
      return;
    }

    const delta = Number(card.dataset.rotationDelta ?? 0);
    sheet.replaceChildren(
      createThumbnailImage(url, delta, parseFloat(sheet.style.width), parseFloat(sheet.style.height)),
    );
  }

  private async saveAs(): Promise<void> {
    const loaded = this.loaded;
    if (!loaded) {
      return;
    }

    try {
      const path = await saveFileDialog({
        defaultPath: loaded.sources[0].path,
        filters: PDF_FILTERS,
      });
      if (!path) {
        return;
      }

      if (loaded.sources.some((source) => samePath(source.path, path))) {
        const overwrite = await confirm(
          "This file is one of the original PDFs. Overwriting it cannot be undone. Continue?",
          { title: "Overwrite original PDF?", kind: "warning" },
        );
        if (!overwrite) return;
      }

      this.setStatus("Saving…");
      const bytes = this.buildOutput(loaded);
      if (await fileExists(path) && !loaded.sources.some((source) => samePath(source.path, path))) {
        const overwrite = await confirm(`A file already exists at ${path}. Replace it?`, { title: "Overwrite file?", kind: "warning" });
        if (!overwrite) return;
      }
      await writeFile(path, bytes);
      const session = this.activeSession;
      if (session) session.baselineKey = sessionStateKey(session.loaded.pages);
      this.renderTabs();
      this.setStatus(`Saved to ${path}`);
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private buildOutput(loaded: LoadedDocument, saveOptions?: string): Uint8Array {
    const plan = planSave(
      loaded.pages,
      loaded.sources.map((source) => source.pageCount),
    );
    const output = this.engine.open(loaded.sources[0].bytes, loaded.sources[0].password);

    try {
      for (let doc = 1; doc < loaded.sources.length; doc += 1) {
        output.mergeFrom(loaded.sources[doc].bytes, loaded.sources[doc].password);
      }
      output.reorderPages(plan.order);
      loaded.pages.forEach((page, position) => {
        if (page.crop) {
          const source = loaded.sources[page.doc];
          const original = source.bounds.get(page.source)!;
          const originalRotation = source.document.pageRotation(page.source);
          const delta = (page.rotation - originalRotation + 360) % 360;
          const [left, top, right, bottom] = page.crop;
          const margins = delta === 90 ? [bottom, left, top, right]
            : delta === 180 ? [right, bottom, left, top]
            : delta === 270 ? [top, right, bottom, left]
            : [left, top, right, bottom];
          if (original[2] <= original[0] || original[3] <= original[1]) {
            throw new RangeError("Page has invalid crop bounds");
          }
          output.cropPage(position, margins as [number, number, number, number]);
        }
        if (page.rotation !== page.storedRotation) {
          output.setPageRotation(position, page.rotation);
        }
        for (const stamp of page.stamps ?? []) {
          if (stamp.image) output.stampImage(position, stamp.image, {
            opacity: stamp.opacity, rotation: stamp.rotation, x: stamp.x, y: stamp.y,
            width: stamp.width ?? 100, height: stamp.height ?? 100, behind: stamp.behind,
          });
          if (stamp.text) output.stampText(position, stamp.text, stamp);
        }
      });
      return output.save(saveOptions);
    } finally {
      output.close();
    }
  }

  private openSplitDialog(): void {
    const loaded = this.loaded;
    if (!loaded || loaded.pages.length < 2) {
      return;
    }

    const count = loaded.pages.length;
    this.splitSummary.textContent = `${count} pages. Enter ranges like 1-3, 5, 8-10. Unlisted pages are omitted.`;
    this.splitRanges.value = "";
    this.splitInterval.value = "";
    this.splitError.textContent = "";
    this.splitSelectionButton.disabled = this.selectedPages.size === 0 || this.selectedPages.size >= count;
    this.splitDialog.showModal();
    this.splitRanges.focus();
  }

  private submitSplitRanges(): void {
    const loaded = this.loaded;
    if (!loaded) {
      return;
    }

    let groups: number[][];
    try {
      groups = parseRanges(this.splitRanges.value, loaded.pages.length);
    } catch (error) {
      this.splitError.textContent = errorMessage(error);
      return;
    }

    this.splitDialog.close();
    void this.writeSplit(loaded, groups);
  }

  private submitSplitEveryPage(): void {
    const loaded = this.loaded;
    if (!loaded || loaded.pages.length < 2) {
      return;
    }

    this.splitDialog.close();
    void this.writeSplit(loaded, splitEveryPage(loaded.pages.length));
  }

  private submitSplitInterval(): void {
    const loaded = this.loaded;
    if (!loaded) return;
    try {
      const interval = Number(this.splitInterval.value);
      const groups = splitAtInterval(loaded.pages.length, interval);
      this.splitDialog.close();
      void this.writeSplit(loaded, groups);
    } catch (error) {
      this.splitError.textContent = errorMessage(error);
    }
  }

  private submitSplitSelection(): void {
    const loaded = this.loaded;
    if (!loaded || this.selectedPages.size === 0 || this.selectedPages.size >= loaded.pages.length) return;
    const selected = [...this.selectedPages].sort((a, b) => a - b);
    const remaining = Array.from({ length: loaded.pages.length }, (_, index) => index)
      .filter((index) => !this.selectedPages.has(index));
    this.splitDialog.close();
    void this.writeSplit(loaded, [selected, remaining]);
  }

  private async writeSplit(
    loaded: LoadedDocument,
    groups: readonly (readonly number[])[],
  ): Promise<void> {
    try {
      const folder = await openFileDialog({
        title: "Choose folder for split parts",
        directory: true,
        multiple: false,
      });
      if (typeof folder !== "string") {
        return;
      }

      this.setStatus("Splitting…");
      const output = this.engine.open(this.buildOutput(loaded), loaded.sources[0].password);
      let parts: Uint8Array[];
      try {
        parts = output.split(groups);
      } finally {
        output.close();
      }

      const base = baseName(loaded.sources[0].path).replace(/\.pdf$/i, "");
      const trimmed = folder.replace(/[\\/]+$/, "");
      const separator = folder.includes("\\") ? "\\" : "/";
      const targets = parts.map((_, index) => `${trimmed}${separator}${base}-part${index + 1}.pdf`);
      let collisions = 0;
      for (const target of targets) if (await fileExists(target)) collisions += 1;
      if (collisions > 0) {
        const overwrite = await confirm(`Replace ${collisions} existing split file(s)?`, { title: "Overwrite split files?", kind: "warning" });
        if (!overwrite) return;
      }
      for (let index = 0; index < parts.length; index += 1) {
        await writeFile(targets[index], parts[index]);
      }
      this.setStatus(`Wrote ${parts.length} files to ${folder}`);
    } catch (error) {
      this.setStatus(errorMessage(error), true);
    }
  }

  private render(): void {
    const loaded = this.loaded;
    this.saveButton.disabled = loaded === null;
    this.splitButton.disabled = loaded === null || loaded.pages.length < 2;
    this.undoButton.disabled = !this.history.canUndo;
    this.redoButton.disabled = !this.history.canRedo;
    this.metadataButton.disabled = loaded === null;
    this.rotateAllButton.disabled = loaded === null || loaded.pages.length === 0;
    this.cropButton.disabled = loaded === null;
    this.stampButton.disabled = loaded === null;
    this.exportButton.disabled = loaded === null;
    this.compressButton.disabled = loaded === null;
    this.nameLabel.textContent = loaded
      ? loaded.sources.length > 1
        ? `${baseName(loaded.sources[0].path)} +${loaded.sources.length - 1}`
        : baseName(loaded.sources[0].path)
      : "";
    this.renderTabs();
    this.grid.replaceChildren();

    if (!loaded) {
      this.grid.classList.add("empty");
      const message = document.createElement("p");
      message.className = "empty-message";
      message.textContent = "Open a PDF to organize its pages.";
      this.grid.append(message);
      return;
    }

    this.grid.classList.remove("empty");
    this.grid.setAttribute("aria-multiselectable", "true");
    const gridStyle = getComputedStyle(this.grid);
    const gridGap = Number.parseFloat(gridStyle.columnGap) || 14;
    const minCardWidth = Number.parseFloat(gridStyle.getPropertyValue("--card-min-width")) || 190;
    const columns = Math.max(1, Math.floor((this.grid.clientWidth + gridGap) / (minCardWidth + gridGap)));
    const rowHeight = 252;
    const visibleRows = Math.ceil(this.grid.clientHeight / rowHeight);
    const firstRow = Math.max(0, Math.floor(this.grid.scrollTop / rowHeight) - 2);
    const lastRow = Math.min(Math.ceil(loaded.pages.length / columns), firstRow + visibleRows + 4);
    const first = firstRow * columns;
    const last = Math.min(loaded.pages.length, lastRow * columns);
    const visibleKeys = new Set<string>();
    for (let position = first; position < last; position += 1) {
      const page = loaded.pages[position];
      visibleKeys.add(`${page.doc}:${page.source}`);
    }
    this.thumbnailQueue = this.thumbnailQueue.filter((task) => visibleKeys.has(`${task.doc}:${task.source}`));
    if (first > 0) this.grid.append(spacer(firstRow * rowHeight));
    for (let position = first; position < last; position += 1) {
      const page = loaded.pages[position];
      this.grid.append(this.createCard(loaded, page, position));
      const source = loaded.sources[page.doc];
      if (!source.thumbnails.has(page.source) && !source.failedThumbnails.has(page.source)) {
        this.thumbnailQueue.push({ doc: page.doc, source: page.source });
      }
    }
    if (last < loaded.pages.length) {
      const rowsRemaining = Math.ceil(loaded.pages.length / columns) - lastRow;
      this.grid.append(spacer(rowsRemaining * rowHeight));
    }
    void this.pumpThumbnails();
    this.renderIcons(this.organizerScreen);
  }

  private renderIcons(root: HTMLElement): void {
    createIcons({ icons: {
      Archive, Combine, Files, Image, Scissors, ShieldCheck, FolderOpen, FilePlus2,
      Undo2, Redo2, RotateCw, RotateCcw, CopyPlus, Trash2, Crop, Stamp, Info, Images, Save,
    }, root });
  }

  private scheduleRender(): void {
    if (this.renderRequested) return;
    this.renderRequested = true;
    requestAnimationFrame(() => {
      this.renderRequested = false;
      this.render();
    });
  }

  private openMetadata(): void {
    const loaded = this.loaded;
    if (!loaded) return;
    const metadata = loaded.sources[0].document.metadata();
    const values: [string, string | number][] = [
      ["Title", metadata.title], ["Author", metadata.author], ["Subject", metadata.subject],
      ["Keywords", metadata.keywords], ["Creator", metadata.creator], ["Producer", metadata.producer],
      ["Creation date", metadata.creationDate], ["Modification date", metadata.modificationDate],
      ["PDF version", metadata.version], ["Page count", loaded.pages.length],
      ["File size", `${loaded.sources.reduce((sum, source) => sum + source.bytes.byteLength, 0)} bytes`],
    ];
    this.metadataList.replaceChildren();
    for (const [label, value] of values) {
      const term = document.createElement("dt");
      term.textContent = label;
      const detail = document.createElement("dd");
      detail.textContent = String(value) || "—";
      this.metadataList.append(term, detail);
    }
    this.metadataDialog.showModal();
  }

  private createCard(loaded: LoadedDocument, page: OrganizerPage, position: number): HTMLElement {
    const sourceDoc = loaded.sources[page.doc];
    const bounds = sourceDoc?.bounds.get(page.source);
    if (!sourceDoc || !bounds) {
      throw new Error(`Missing source page ${page.doc}:${page.source}`);
    }

    const crop = page.crop ?? [0, 0, 0, 0];
    const width = bounds[2] - bounds[0] - crop[0] - crop[2];
    const height = bounds[3] - bounds[1] - crop[1] - crop[3];
    const delta = (page.rotation - page.storedRotation + 360) % 360;
    const swapped = delta === 90 || delta === 270;
    const displayedWidth = swapped ? height : width;
    const displayedHeight = swapped ? width : height;
    const scale = Math.min(SLOT_WIDTH / displayedWidth, SLOT_HEIGHT / displayedHeight);
    const sheetWidth = displayedWidth * scale;
    const sheetHeight = displayedHeight * scale;

    const card = document.createElement("article");
    card.className = "page-card";
    card.draggable = false;
    card.dataset.doc = String(page.doc);
    card.dataset.source = String(page.source);
    card.dataset.position = String(position);
    card.dataset.rotationDelta = String(delta);
    card.classList.toggle("selected", this.selectedPages.has(position));
    card.setAttribute("aria-label", `Page ${position + 1}`);
    const select = document.createElement("button");
    select.type = "button";
    select.className = "page-select";
    select.dataset.selectPage = String(position);
    select.textContent = this.selectedPages.has(position) ? "✓" : String(position + 1);
    select.setAttribute("aria-pressed", String(this.selectedPages.has(position)));
    select.setAttribute("aria-label", `Select page ${position + 1}${this.selectedPages.has(position) ? ", selected" : ""}`);

    const frame = document.createElement("div");
    frame.className = "page-frame";

    const sheet = document.createElement("div");
    sheet.className = "page-sheet";
    sheet.style.width = `${sheetWidth}px`;
    sheet.style.height = `${sheetHeight}px`;

    const thumbnail = sourceDoc.thumbnails.get(page.source);
    if (thumbnail) {
      const image = createThumbnailImage(thumbnail, delta, sheetWidth, sheetHeight);
      image.dataset.action = "preview";
      image.tabIndex = 0;
      image.setAttribute("role", "button");
      image.setAttribute("aria-label", `Preview page ${position + 1}`);
      image.addEventListener("click", () => this.openPreview(position));
      image.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.openPreview(position); }
      });
      sheet.append(image);
    } else if (sourceDoc.failedThumbnails.has(page.source)) {
      sheet.classList.add("failed");
    } else {
      sheet.classList.add("loading");
    }
    frame.append(sheet, select);

    const footer = document.createElement("footer");
    footer.className = "page-footer";

    const label = document.createElement("span");
    label.className = "page-number";
    label.textContent = `Page ${position + 1}`;

    const actions = document.createElement("div");
    actions.className = "page-actions";

    actions.append(
      pageAction("rotate", `Rotate page ${position + 1} clockwise`, "rotate-cw", "Rotate clockwise"),
      pageAction("rotate-ccw", `Rotate page ${position + 1} counter-clockwise`, "rotate-ccw", "Rotate counter-clockwise"),
      pageAction("duplicate", `Duplicate page ${position + 1}`, "copy-plus", "Duplicate"),
      pageAction("delete", `Delete page ${position + 1}`, "trash-2", "Delete", loaded.pages.length <= 1),
    );
    footer.append(label, actions);
    card.append(frame, footer);
    return card;
  }

  private handleGridClick(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest<HTMLButtonElement>("button[data-action]");
    const card = button?.closest<HTMLElement>(".page-card");
    const loaded = this.loaded;
    if (!button || !card || !loaded) {
      return;
    }

    const position = Number(card.dataset.position);
    if (button.dataset.action === "delete" && loaded.pages.length <= 1) return;
    this.recordHistory();
    const positions = this.selectedPages.has(position) ? [...this.selectedPages].sort((a, b) => a - b) : [position];
    if (button.dataset.action === "rotate") {
      for (const selected of positions) loaded.pages = rotatePage(loaded.pages, selected);
    } else if (button.dataset.action === "rotate-ccw") {
      for (const selected of positions) loaded.pages = rotatePageBy(loaded.pages, selected, 270);
    } else if (button.dataset.action === "duplicate") {
      let offset = 0;
      for (const selected of positions) {
        loaded.pages = duplicatePage(loaded.pages, selected + offset);
        offset += 1;
      }
    } else if (button.dataset.action === "delete" && loaded.pages.length > 1) {
      for (const selected of positions.sort((a, b) => b - a)) {
        if (loaded.pages.length > 1) loaded.pages = removePage(loaded.pages, selected);
      }
      this.selectedPages.clear();
    } else {
      return;
    }

    this.selectedPages.clear();
    this.render();
  }

  private handleCardSelection(event: MouseEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest<HTMLElement>(".page-card");
    if (!card || !this.loaded) return;
    const pageButton = target?.closest<HTMLButtonElement>("button[data-select-page]");
    if (pageButton) {
      this.selectPage(Number(pageButton.dataset.selectPage), event);
      return;
    }
    if (target?.closest("button")) return;
    this.selectPage(Number(card.dataset.position), event);
  }

  private selectPage(position: number, event: Pick<MouseEvent, "shiftKey" | "ctrlKey" | "metaKey">): void {
    if (event.shiftKey && this.lastSelectedPosition !== null) {
      this.selectedPages.clear();
      const start = Math.min(this.lastSelectedPosition, position);
      const end = Math.max(this.lastSelectedPosition, position);
      for (let index = start; index <= end; index += 1) this.selectedPages.add(index);
    } else if (event.ctrlKey || event.metaKey) {
      if (this.selectedPages.has(position)) this.selectedPages.delete(position);
      else this.selectedPages.add(position);
      this.lastSelectedPosition = position;
    } else {
      this.selectedPages.clear();
      this.selectedPages.add(position);
      this.lastSelectedPosition = position;
    }
    this.render();
  }

  private handlePageKeydown(event: KeyboardEvent): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-select-page]") : null;
    const loaded = this.loaded;
    if (!target || !loaded) return;
    const position = Number(target.dataset.selectPage);
    const style = getComputedStyle(this.grid);
    const gap = Number.parseFloat(style.columnGap) || 14;
    const minWidth = Number.parseFloat(style.getPropertyValue("--card-min-width")) || 190;
    const columns = Math.max(1, Math.floor((this.grid.clientWidth + gap) / (minWidth + gap)));
    if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const insert = position + (event.key === "ArrowRight" ? 2 : -1);
      if (insert >= 0 && insert <= loaded.pages.length) {
        this.recordHistory();
        loaded.pages = movePage(loaded.pages, position, insert);
        const next = Math.max(0, Math.min(loaded.pages.length - 1, insert - 1));
        this.grid.scrollTop = Math.floor(next / columns) * 252;
        this.render();
        this.grid.querySelector<HTMLButtonElement>(`button[data-select-page="${next}"]`)?.focus();
      }
      return;
    }
    const move = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1
      : event.key === "ArrowUp" ? -columns : event.key === "ArrowDown" ? columns : 0;
    if (move) {
      event.preventDefault();
      const next = Math.max(0, Math.min(loaded.pages.length - 1, position + move));
      this.grid.scrollTop = Math.floor(next / columns) * 252;
      this.selectPage(next, event);
      this.grid.querySelector<HTMLButtonElement>(`button[data-select-page="${next}"]`)?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : loaded.pages.length - 1;
      this.grid.scrollTop = Math.floor(next / columns) * 252;
      this.selectPage(next, event);
      this.grid.querySelector<HTMLButtonElement>(`button[data-select-page="${next}"]`)?.focus();
    } else if ((event.key === " " || event.key === "Enter") && (event.ctrlKey || event.metaKey || event.shiftKey)) {
      event.preventDefault();
      this.selectPage(position, event);
    }
  }

  private rotateAll(): void {
    if (!this.loaded) return;
    this.recordHistory();
    this.loaded.pages = this.loaded.pages.map((page) => ({
      ...page,
      rotation: ((page.rotation + 90) % 360) as OrganizerPage["rotation"],
    }));
    this.render();
  }

  private openCropDialog(): void {
    if (!this.loaded) return;
    this.cropError.textContent = "";
    this.cropDialog.showModal();
  }

  private applyCrop(): void {
    const loaded = this.loaded;
    if (!loaded) return;
    const margins = this.cropInputs.map((input) => Number(input.value) * 72 / 25.4) as [number, number, number, number];
    const position = this.selectedPages.values().next().value ?? 0;
    try {
      const scope = this.cropScope.value as "current" | "odd" | "even" | "all";
      const affected = loaded.pages.map((_, index) =>
        scope === "all" || (scope === "current" && index === position) ||
        (scope === "odd" && index % 2 === 0) || (scope === "even" && index % 2 === 1),
      );
      const next = [...loaded.pages];
      for (let index = 0; index < loaded.pages.length; index += 1) {
        if (!affected[index]) continue;
        const target = loaded.pages[index];
        const targetBounds = loaded.sources[target.doc].bounds.get(target.source)!;
        next[index] = cropPages(loaded.pages, index, margins, "current", targetBounds)[index];
      }
      this.recordHistory();
      loaded.pages = next;
      this.cropDialog.close();
      this.render();
    } catch (error) {
      this.cropError.textContent = errorMessage(error);
    }
  }

  private handlePointerDown(event: PointerEvent): void {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button"))) return;
    const card = (event.target as Element | null)?.closest<HTMLElement>(".page-card");
    if (!card || !this.loaded) return;
    this.draggingPosition = Number(card.dataset.position);
    this.dropInsert = null;
    card.classList.add("dragging");
    this.grid.setPointerCapture(event.pointerId);
  }

  private handlePointerMove(event: PointerEvent): void {
    if (this.draggingPosition === null) return;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const card = target?.closest<HTMLElement>(".page-card");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const position = Number(card.dataset.position);
    const after = event.clientX > rect.left + rect.width / 2;
    this.dropInsert = position + (after ? 1 : 0);
    for (const marked of this.grid.querySelectorAll(".drop-before, .drop-after")) {
      marked.classList.remove("drop-before", "drop-after");
    }
    card.classList.add(after ? "drop-after" : "drop-before");
  }

  private handlePointerUp(): void {
    if (this.draggingPosition === null || this.dropInsert === null || !this.loaded) {
      this.clearDragState();
      return;
    }
    const from = this.draggingPosition;
    const insertBefore = this.dropInsert;
    this.clearDragState();
    if (insertBefore === from || insertBefore === from + 1) return;
    this.selectedPages.clear();
    this.recordHistory();
    this.loaded.pages = movePage(this.loaded.pages, from, insertBefore);
    this.render();
  }

  private recordHistory(): void {
    const session = this.activeSession;
    if (session) session.history.record(session.loaded.pages);
  }

  private undo(): void {
    if (!this.loaded) return;
    const pages = this.history.undo(this.loaded.pages);
    if (pages === "closed") {
      const session = this.activeSession;
      if (session) this.closeSession(session.id);
      return;
    }
    if (pages) {
      this.loaded.pages = pages;
      this.render();
      return;
    }
  }

  private redo(): void {
    if (!this.loaded) return;
    const pages = this.history.redo(this.loaded.pages);
    if (pages && pages !== "closed") {
      this.loaded.pages = pages;
      this.render();
      return;
    }
  }

  private handleShortcut(event: KeyboardEvent): void {
    const command = event.ctrlKey || event.metaKey;
    if (command && event.key.toLowerCase() === "k") {
      event.preventDefault();
      this.commandSearch.value = "";
      this.renderCommands();
      this.commandDialog.showModal();
      this.commandSearch.focus();
      return;
    }
    if (command && event.key === "Tab" && this.sessions.all.length > 1) {
      event.preventDefault();
      const entries = this.sessions.all;
      const active = Math.max(0, entries.findIndex((entry) => entry.id === this.sessions.active?.id));
      const delta = event.shiftKey ? -1 : 1;
      const next = (active + delta + entries.length) % entries.length;
      this.activateSession(entries[next].id);
      this.tabs.querySelector<HTMLButtonElement>(`button[data-session="${entries[next].id}"]`)?.focus();
      return;
    }
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches("button[data-session]")) {
      const entries = this.sessions.all;
      const active = entries.findIndex((entry) => entry.id === this.sessions.active?.id);
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const delta = event.key === "ArrowLeft" ? -1 : 1;
        const next = (active + delta + entries.length) % entries.length;
        this.activateSession(entries[next].id);
        this.tabs.querySelector<HTMLButtonElement>(`button[data-session="${entries[next].id}"]`)?.focus();
        return;
      }
    }
    if (command && !event.shiftKey && event.key.toLowerCase() === "y") {
      event.preventDefault();
      this.redo();
      return;
    }
    if (command && (event.key === "+" || event.key === "=" || event.key === "-")) {
      if (!this.previewDialog.open) return;
      event.preventDefault();
      this.setPreviewZoom(this.previewZoom * (event.key === "-" ? 0.8 : 1.25));
      return;
    }
    if (!command || event.key.toLowerCase() !== "z") return;
    event.preventDefault();
    if (event.shiftKey) this.redo();
    else this.undo();
  }

  private openPreview(position: number): void {
    const loaded = this.loaded;
    if (!loaded) return;
    const page = loaded.pages[position];
    const source = loaded.sources[page.doc];
    const bytes = this.buildOutput(loaded);
    const output = this.engine.open(bytes, loaded.sources[0].password);
    try {
      const png = output.renderPage(position, 1400);
      if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = URL.createObjectURL(new Blob([png], { type: "image/png" }));
      this.previewImage.src = this.previewUrl;
      this.previewImage.alt = `Page ${position + 1} preview from ${baseName(source.path)}`;
      this.previewZoom = 1;
      this.previewDialog.showModal();
      this.updatePreviewScale();
    } finally {
      output.close();
    }
  }

  private closePreview(): void {
    this.previewDialog.close();
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = null;
    this.previewImage.removeAttribute("src");
  }

  private setPreviewZoom(zoom: number): void {
    this.previewZoom = Math.min(4, Math.max(0.25, zoom));
    this.updatePreviewScale();
  }

  private updatePreviewScale(): void {
    this.previewImage.style.width = `${this.previewZoom * 100}%`;
    this.previewImage.style.height = "auto";
    this.previewScale.textContent = `${Math.round(this.previewZoom * 100)}%`;
  }

  private fitPreview(): void {
    const naturalWidth = this.previewImage.naturalWidth;
    if (naturalWidth === 0) return;
    const fit = Math.min(
      (this.previewViewport.clientWidth - 48) / naturalWidth,
      (this.previewViewport.clientHeight - 48) / this.previewImage.naturalHeight,
    );
    this.previewZoom = Math.max(0.25, Math.min(4, fit));
    this.updatePreviewScale();
  }

  private startPreviewPan(event: PointerEvent): void {
    if (this.previewZoom <= 1) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const left = this.previewViewport.scrollLeft;
    const top = this.previewViewport.scrollTop;
    this.previewViewport.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => {
      this.previewViewport.scrollLeft = left - (next.clientX - startX);
      this.previewViewport.scrollTop = top - (next.clientY - startY);
    };
    const end = () => {
      this.previewViewport.removeEventListener("pointermove", move);
      this.previewViewport.removeEventListener("pointerup", end);
      this.previewViewport.removeEventListener("pointercancel", end);
    };
    this.previewViewport.addEventListener("pointermove", move);
    this.previewViewport.addEventListener("pointerup", end, { once: true });
    this.previewViewport.addEventListener("pointercancel", end, { once: true });
  }

  private renderCommands(): void {
    const query = this.commandSearch.value.trim().toLocaleLowerCase();
    const commands = [
      ["Combine PDFs", "combine"], ["Split PDF", "split"], ["Reorganize PDF", "organize"],
      ["Open PDF", "open"], ["Save As", "save"], ["Properties", "properties"],
      ["Rotate all pages clockwise", "rotate-all"], ["Undo", "undo"], ["Redo", "redo"], ["Home", "home"],
      ["Images to PDF", "images"], ["Export pages to images", "export"],
      ["PDF to Images", "export-images"],
      ["Crop page margins", "crop"], ["Compress PDF", "compress"],
      ["Stamp / Watermark", "stamp-tool"], ["Add watermark", "watermark"], ["Add page numbers", "numbering"],
      ["Add header or footer", "header"],
      ["Text watermark", "watermark"], ["Page numbering", "numbering"], ["Headers and footers", "header"],
    ] as const;
    this.commandResults.replaceChildren();
    for (const [label, action] of commands.filter(([label]) => label.toLocaleLowerCase().includes(query))) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.command = action;
      button.className = "command-item";
      button.textContent = label;
      this.commandResults.append(button);
    }
  }

  private runCommand(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    const action = target?.closest<HTMLButtonElement>("button[data-command]")?.dataset.command;
    if (!action) return;
    this.commandDialog.close();
    switch (action) {
      case "combine": void this.chooseCombine(); break;
      case "split": void this.choosePdf("split"); break;
      case "organize": void this.choosePdf("organize"); break;
      case "open": void this.openPdf(); break;
      case "save": void this.saveAs(); break;
      case "properties": this.openMetadata(); break;
      case "rotate-all": this.rotateAll(); break;
      case "undo": this.undo(); break;
      case "redo": this.redo(); break;
      case "home": this.showHome(); break;
      case "images": void this.imagesToPdf(); break;
      case "export": this.exportDialog.showModal(); break;
      case "export-images": void this.choosePdf("export-images"); break;
      case "crop": this.openCropDialog(); break;
      case "compress": this.openCompressDialog(); break;
      case "stamp-tool": void this.choosePdf("stamp"); break;
      case "watermark": this.openStampDialog("watermark"); break;
      case "numbering": this.openStampDialog("numbering"); break;
      case "header": this.openStampDialog("header"); break;
    }
  }

  private clearDragState(): void {
    this.draggingPosition = null;
    this.dropInsert = null;
    for (const marked of this.grid.querySelectorAll(".drop-before, .drop-after, .dragging")) {
      marked.classList.remove("drop-before", "drop-after", "dragging");
    }
  }

  private setStatus(text: string, isError = false): void {
    if (isError) {
      this.showError(text);
      return;
    }
    this.statusLabel.textContent = text;
    this.statusLabel.classList.remove("error");
    this.statusLabel.title = text;
  }

  private showError(text: string): void {
    this.errorMessageLabel.textContent = text;
    if (!this.errorDialog.open) this.errorDialog.showModal();
    requireElement<HTMLButtonElement>(this.errorDialog, "#home-error-close").focus();
  }
}

async function readImageDimensions(bytes: Uint8Array): Promise<{ width: number; height: number }> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const bitmap = await createImageBitmap(new Blob([copy.buffer]));
  try {
    return { width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

function spacer(height: number): HTMLElement {
  const element = document.createElement("div");
  element.className = "virtual-spacer";
  element.style.height = `${height}px`;
  element.setAttribute("aria-hidden", "true");
  return element;
}

function pageAction(
  action: string,
  label: string,
  icon: string,
  title: string,
  disabled = false,
  text?: string,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.title = title;
  button.setAttribute("aria-label", label);
  button.disabled = disabled;
  if (text) {
    button.textContent = text;
  } else {
    const glyph = document.createElement("i");
    glyph.dataset.lucide = icon;
    glyph.setAttribute("aria-hidden", "true");
    button.append(glyph);
  }
  return button;
}

function requireElement<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }
  return element;
}

function createThumbnailImage(
  url: string,
  delta: number,
  sheetWidth: number,
  sheetHeight: number,
): HTMLImageElement {
  const swapped = delta === 90 || delta === 270;
  const image = document.createElement("img");
  image.src = url;
  image.alt = "";
  image.draggable = false;
  image.style.width = `${swapped ? sheetHeight : sheetWidth}px`;
  image.style.height = `${swapped ? sheetWidth : sheetHeight}px`;
  image.style.transform = `translate(-50%, -50%) rotate(${delta}deg)`;
  return image;
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function errorMessage(error: unknown): string {
  if (error instanceof PdfPasswordRequiredError) {
    return "PDF password required. Enter the correct password to open it.";
  }
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "File access was denied. Choose a file or folder you can access.";
  }
  return error instanceof Error ? error.message : String(error);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function fileExists(path: string): Promise<boolean> {
  try { await readFile(path); return true; } catch { return false; }
}


function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
