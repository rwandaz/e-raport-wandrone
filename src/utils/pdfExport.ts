import { ensureFileExtension } from "./downloadFilename";
import { triggerBlobDownload } from "./eraporZipExport";
import arimo400Url from "@fontsource/arimo/files/arimo-latin-400-normal.woff2?url";
import arimo400ItalicUrl from "@fontsource/arimo/files/arimo-latin-400-italic.woff2?url";
import arimo700Url from "@fontsource/arimo/files/arimo-latin-700-normal.woff2?url";
import arimo700ItalicUrl from "@fontsource/arimo/files/arimo-latin-700-italic.woff2?url";

let cachedRaporFontCssPromise: Promise<string> | null = null;

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Gagal membaca font PDF."));
    reader.onerror = () => reject(reader.error ?? new Error("Gagal membaca font PDF."));
    reader.readAsDataURL(blob);
  });
}

async function getRaporFontEmbedCss(): Promise<string> {
  if (!cachedRaporFontCssPromise) {
    cachedRaporFontCssPromise = (async () => {
      const specs = [
        { url: arimo400Url, weight: 400, style: "normal" },
        { url: arimo400ItalicUrl, weight: 400, style: "italic" },
        { url: arimo700Url, weight: 700, style: "normal" },
        { url: arimo700ItalicUrl, weight: 700, style: "italic" },
      ];
      try {
        const rules = await Promise.all(
          specs.map(async ({ url, weight, style }) => {
            const res = await fetch(url);
            if (!res.ok) return "";
            const dataUrl = await blobToDataUrl(await res.blob());
            return `@font-face{font-family:'Arimo';font-style:${style};font-weight:${weight};src:url('${dataUrl}') format('woff2');}`;
          })
        );
        return rules.filter(Boolean).join("\n");
      } catch {
        return "";
      }
    })();
  }
  return cachedRaporFontCssPromise;
}

export type PaperSize = "A4" | "F4";

export function getPaperDimensionsMm(
  paperSize: PaperSize,
  orientation: "portrait" | "landscape"
): { widthMm: number; heightMm: number } {
  const shortMm = paperSize === "F4" ? 215 : 210;
  const longMm = paperSize === "F4" ? 330 : 297;
  return orientation === "landscape"
    ? { widthMm: longMm, heightMm: shortMm }
    : { widthMm: shortMm, heightMm: longMm };
}

export interface ExportA4PdfOptions {
  fileName: string;
  orientation: "portrait" | "landscape";
  paperSize?: PaperSize;
  onProgress?: (currentPage: number, totalPages: number) => void;
}

async function waitForContainerReady(container: HTMLElement): Promise<void> {
  try {
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => window.setTimeout(r, 800)),
      ]);
    }
  } catch {
    // Abaikan jika browser tidak mendukung FontFaceSet
  }

  const imgs = Array.from(container.querySelectorAll<HTMLImageElement>("img"));
  if (imgs.length > 0) {
    await Promise.race([
      Promise.all(
        imgs.map((img) => {
          if (img.complete) {
            return typeof img.decode === "function"
              ? img.decode().catch(() => undefined)
              : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          });
        })
      ),
      new Promise((r) => window.setTimeout(r, 1500)),
    ]);
  }

  // Beri kesempatan ResizeObserver pada A4PreviewCanvas menghitung potongan halaman ukuran asli
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, 220);
      });
    });
  });
}

async function renderSheetToPngDataUrl(
  sheet: HTMLElement,
  captureScale: number
): Promise<{ imgData: string; width: number; height: number }> {
  const captureW = Math.max(sheet.offsetWidth, sheet.scrollWidth);
  const captureH = Math.max(sheet.offsetHeight, sheet.scrollHeight);

  // Prioritaskan html-to-image (SVG foreignObject menggunakan engine browser asli:
  // border-collapse, rowSpan, vertical-align, dan table-fixed dirender presisi asli)
  try {
    const { toPng } = await import("html-to-image");
    const fontEmbedCSS =
      sheet.classList.contains("rapor-doc-font") ||
      sheet.classList.contains("a4-doc-font")
        ? await getRaporFontEmbedCss()
        : "";
    const imgData = await Promise.race([
      toPng(sheet, {
        pixelRatio: captureScale,
        backgroundColor: "#ffffff",
        width: captureW,
        height: captureH,
        skipFonts: !fontEmbedCSS,
        fontEmbedCSS,
        style: {
          boxShadow: "none",
          outline: "none",
          margin: "0",
        },
        filter: (node) => {
          if (node instanceof HTMLElement && node.dataset.pdfIgnore === "true") {
            return false;
          }
          return true;
        },
      }),
      new Promise<string>((_, reject) =>
        window.setTimeout(() => reject(new Error("toPng timeout")), 4000)
      ),
    ]);
    if (imgData && imgData.startsWith("data:image/png")) {
      return { imgData, width: captureW, height: captureH };
    }
  } catch {
    // Fallback ke html2canvas bila ada aset eksternal tanpa header CORS
  }

  const { default: html2canvas } = await import("html2canvas");
  const canvas = await html2canvas(sheet, {
    scale: captureScale,
    useCORS: true,
    allowTaint: false,
    backgroundColor: "#ffffff",
    logging: false,
    scrollX: 0,
    scrollY: 0,
    width: captureW,
    height: captureH,
    windowWidth: Math.max(1400, captureW + 120),
    windowHeight: Math.max(1600, captureH + 120),
    onclone: (clonedDoc, clonedEl) => {
      const pdfRoot = clonedDoc.querySelector<HTMLElement>('[data-pdf-root="true"]');
      if (pdfRoot) {
        pdfRoot.style.position = "fixed";
        pdfRoot.style.left = "0px";
        pdfRoot.style.top = "0px";
        pdfRoot.style.opacity = "1";
        pdfRoot.style.zIndex = "99999";
        pdfRoot.style.overflow = "visible";
      }
      clonedDoc.querySelectorAll<HTMLElement>(".print-sheet-scaler").forEach((el) => {
        el.style.transform = "none";
      });
      clonedEl.style.boxShadow = "none";
      clonedEl.style.outline = "none";
      clonedEl.style.margin = "0";
      clonedEl.classList.remove("shadow-md", "ring-1", "ring-slate-300");
    },
  });

  return {
    imgData: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Menghasilkan Blob PDF A4 multi-halaman tanpa langsung memicu download
 * sehingga dapat dipakai untuk pratinjau file PDF asli maupun unduhan langsung.
 */
export async function generateA4SheetsPdfBlob(
  container: HTMLElement,
  options: ExportA4PdfOptions
): Promise<{ fileName: string; blob: Blob; pageCount: number }> {
  await waitForContainerReady(container);

  const explicitSheets = Array.from(
    container.querySelectorAll<HTMLElement>('[data-a4-sheet="true"]')
  );
  const sheets =
    explicitSheets.length > 0
      ? explicitSheets
      : Array.from(container.querySelectorAll<HTMLElement>(".print-a4-paper"));

  if (sheets.length === 0) {
    throw new Error("Lembar dokumen A4 tidak ditemukan untuk diekspor ke PDF.");
  }

  const { jsPDF } = await import("jspdf");

  const paperSize: PaperSize = options.paperSize ?? "A4";
  const { widthMm: pageWidthMm, heightMm: pageHeightMm } = getPaperDimensionsMm(
    paperSize,
    options.orientation
  );
  const jsPdfFormat: string | number[] = paperSize === "F4" ? [215, 330] : "a4";
  const captureScale = sheets.length <= 12 ? 2.5 : 2;

  const pdf = new jsPDF({
    orientation: options.orientation,
    unit: "mm",
    format: jsPdfFormat,
    compress: true,
  });

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    options.onProgress?.(i + 1, sheets.length);

    const rendered = await renderSheetToPngDataUrl(sheet, captureScale);

    if (i > 0) {
      pdf.addPage(jsPdfFormat, options.orientation);
    }

    const naturalHeightMm = (rendered.height / rendered.width) * pageWidthMm;
    if (naturalHeightMm <= pageHeightMm + 0.5) {
      pdf.addImage(
        rendered.imgData,
        "PNG",
        0,
        0,
        pageWidthMm,
        Math.min(pageHeightMm, naturalHeightMm),
        undefined,
        "FAST"
      );
    } else {
      const fitScale = pageHeightMm / naturalHeightMm;
      const drawW = pageWidthMm * fitScale;
      const drawX = (pageWidthMm - drawW) / 2;
      pdf.addImage(rendered.imgData, "PNG", drawX, 0, drawW, pageHeightMm, undefined, "FAST");
    }
  }

  const finalFileName = ensureFileExtension(options.fileName, ".pdf");
  const blob = pdf.output("blob");
  return { fileName: finalFileName, blob, pageCount: sheets.length };
}

/**
 * Mengonversi seluruh lembar A4 yang dirender di dalam `container`
 * menjadi satu dokumen PDF multi-halaman dan langsung mengunduhnya.
 */
export async function exportA4SheetsToPdf(
  container: HTMLElement,
  options: ExportA4PdfOptions
): Promise<string> {
  const { fileName, blob } = await generateA4SheetsPdfBlob(container, options);
  triggerBlobDownload(blob, fileName);
  return fileName;
}

/**
 * Mengunduh berkas statis (misalnya PDF pedoman dari `public/dokumen/`)
 * melalui Blob agar nama file unduhan persis sesuai `fileName`.
 */
export async function downloadStaticPublicFile(
  publicUrl: string,
  fileName: string
): Promise<string> {
  const res = await fetch(publicUrl);
  if (!res.ok) {
    throw new Error(`Gagal mengunduh berkas (${res.status} ${res.statusText}).`);
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/html") && !fileName.toLowerCase().endsWith(".html")) {
    throw new Error(`Berkas "${fileName}" tidak ditemukan di server.`);
  }
  const blob = await res.blob();
  triggerBlobDownload(blob, fileName);
  return fileName;
}
