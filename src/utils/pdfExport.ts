import { ensureFileExtension } from "./downloadFilename";
import { triggerBlobDownload } from "./eraporZipExport";

export interface ExportA4PdfOptions {
  fileName: string;
  orientation: "portrait" | "landscape";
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

  // Beri kesempatan ResizeObserver pada A4PreviewCanvas menghitung potongan halaman 1:1
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, 180);
      });
    });
  });
}

/**
 * Mengonversi seluruh lembar A4 yang dirender di dalam `container`
 * menjadi satu dokumen PDF multi-halaman dengan teks tajam (PNG lossless)
 * tanpa terpotong dan langsung mengunduhnya dengan nama file sesuai dokumen.
 */
export async function exportA4SheetsToPdf(
  container: HTMLElement,
  options: ExportA4PdfOptions
): Promise<string> {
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

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);

  const pageWidthMm = options.orientation === "landscape" ? 297 : 210;
  const pageHeightMm = options.orientation === "landscape" ? 210 : 297;
  const captureScale = sheets.length <= 12 ? 2.5 : 2;

  const pdf = new jsPDF({
    orientation: options.orientation,
    unit: "mm",
    format: "a4",
    compress: true,
  });

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    options.onProgress?.(i + 1, sheets.length);

    const captureW = Math.max(sheet.offsetWidth, sheet.scrollWidth);
    const captureH = Math.max(sheet.offsetHeight, sheet.scrollHeight);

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
        // Pindahkan kontainer offscreen ke viewport (0,0) di dokumen clone agar tidak terpotong/blank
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

    if (i > 0) {
      pdf.addPage("a4", options.orientation);
    }

    const imgData = canvas.toDataURL("image/png");
    const naturalHeightMm = (canvas.height / canvas.width) * pageWidthMm;
    if (naturalHeightMm <= pageHeightMm + 0.5) {
      pdf.addImage(
        imgData,
        "PNG",
        0,
        0,
        pageWidthMm,
        Math.min(pageHeightMm, naturalHeightMm),
        undefined,
        "FAST"
      );
    } else {
      // Skala proporsional agar konten yang sedikit lebih tinggi tetap muat utuh tanpa terpotong
      const fitScale = pageHeightMm / naturalHeightMm;
      const drawW = pageWidthMm * fitScale;
      const drawX = (pageWidthMm - drawW) / 2;
      pdf.addImage(imgData, "PNG", drawX, 0, drawW, pageHeightMm, undefined, "FAST");
    }
  }

  const finalFileName = ensureFileExtension(options.fileName, ".pdf");
  const blob = pdf.output("blob");
  triggerBlobDownload(blob, finalFileName);
  return finalFileName;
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
