/**
 * Clean A4 Print & Direct PDF Export engine for Sổ Chủ Nhiệm Điện Tử.
 *
 * 1. printCleanDocument(): Renders ONLY the target document inside an isolated
 *    hidden <iframe> with standalone A4 print CSS (zero app header/sidebar/modals)
 *    and detects if an embedded sandboxed iframe blocks window.print().
 * 2. exportElementToPdfA4(): Generates a real, multi-page A4 .pdf file directly
 *    in the browser (works everywhere, including inside sandboxed iframes!) using
 *    html2canvas-pro (full Tailwind v4 oklch/oklab support) + jsPDF.
 */

export interface PrintResult {
  triggered: boolean;
  likelyBlockedBySandbox: boolean;
}

function sanitizeFileName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function prepareCleanPrintableClone(sourceEl: HTMLElement, forCanvasPdf: boolean): HTMLElement {
  const clone = sourceEl.cloneNode(true) as HTMLElement;

  // Remove every screen-only element inside the cloned tree
  clone.querySelectorAll('.print\\:hidden, [data-print-hidden="true"]').forEach((el) => {
    el.remove();
  });

  // Clean outer card chrome so content sits flush on A4 paper
  clone.style.background = '#ffffff';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.boxShadow = 'none';
  clone.style.padding = '0';
  clone.style.margin = '0';
  clone.style.width = '100%';
  clone.style.maxWidth = 'none';
  clone.style.overflow = 'visible';

  // Ensure table wrappers never clip or display scrollbars
  clone.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach((wrap) => {
    wrap.style.overflow = 'visible';
  });

  // On canvas PDF render, force responsive print grid overrides explicitly
  if (forCanvasPdf) {
    clone.querySelectorAll<HTMLElement>('[class*="print:grid-cols-1"]').forEach((el) => {
      el.style.gridTemplateColumns = 'minmax(0, 1fr)';
    });
    clone.querySelectorAll<HTMLElement>('[class*="print:grid-cols-2"]').forEach((el) => {
      el.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    });
    clone.querySelectorAll<HTMLElement>('[class*="print:border-none"]').forEach((el) => {
      el.style.border = 'none';
    });
    clone.querySelectorAll<HTMLElement>('[class*="print:rounded-none"]').forEach((el) => {
      el.style.borderRadius = '0';
    });
    clone.querySelectorAll<HTMLElement>('[class*="print:pt-0"]').forEach((el) => {
      el.style.paddingTop = '0';
    });
  }

  return clone;
}

function collectStylesMarkup(): string {
  const parts: string[] = [];
  document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
    parts.push(node.outerHTML);
  });
  return parts.join('\n');
}

export async function printCleanDocument(
  sourceEl: HTMLElement,
  documentTitle: string
): Promise<PrintResult> {
  const clone = prepareCleanPrintableClone(sourceEl, false);
  const stylesMarkup = collectStylesMarkup();

  // Remove any stale print iframe from earlier runs
  const existing = document.getElementById('scn-isolated-print-iframe');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'scn-isolated-print-iframe';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '210mm';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const iframeWin = iframe.contentWindow;
  const iframeDoc = iframe.contentDocument || iframeWin?.document;

  if (!iframeWin || !iframeDoc) {
    iframe.remove();
    return { triggered: false, likelyBlockedBySandbox: true };
  }

  const escapedTitle = documentTitle
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapedTitle}</title>
  ${stylesMarkup}
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm;
    }
    html, body {
      background: #ffffff !important;
      color: #0f172a !important;
      margin: 0 !important;
      padding: 0 !important;
      width: 100% !important;
      height: auto !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    #homeroom-section-cover {
      min-height: 256mm !important;
      border-radius: 0 !important;
      padding: 12mm !important;
      box-sizing: border-box !important;
    }
    section + section {
      break-before: page !important;
      page-break-before: always !important;
      padding-top: 0 !important;
      margin-top: 0 !important;
    }
    table {
      width: 100% !important;
      border-collapse: collapse !important;
      page-break-inside: auto !important;
    }
    thead {
      display: table-header-group !important;
    }
    tr, .print-avoid-break {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    h1, h2, h3 {
      break-after: avoid !important;
      page-break-after: avoid !important;
    }
  </style>
</head>
<body>
  <div id="print-stage"></div>
</body>
</html>`;

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  const stage = iframeDoc.getElementById('print-stage');
  if (stage) {
    stage.appendChild(iframeDoc.importNode(clone, true));
  }

  // Wait for stylesheets & fonts inside the isolated iframe
  await new Promise<void>((resolve) => {
    const waitStyles = Array.from(iframeDoc.querySelectorAll('link[rel="stylesheet"]')).map(
      (link) =>
        new Promise<void>((res) => {
          const el = link as HTMLLinkElement;
          if (el.sheet) return res();
          el.addEventListener('load', () => res(), { once: true });
          el.addEventListener('error', () => res(), { once: true });
          setTimeout(res, 1200);
        })
    );
    Promise.all(waitStyles).then(() => {
      const fontsReady = (iframeDoc as Document & { fonts?: { ready: Promise<unknown> } }).fonts
        ?.ready;
      if (fontsReady) {
        Promise.race([fontsReady, new Promise((r) => setTimeout(r, 800))]).finally(() =>
          setTimeout(resolve, 150)
        );
      } else {
        setTimeout(resolve, 200);
      }
    });
  });

  let beforePrintFired = false;
  const onBeforePrint = () => {
    beforePrintFired = true;
  };
  const onAfterPrint = () => {
    setTimeout(() => iframe.remove(), 500);
  };

  iframeWin.addEventListener('beforeprint', onBeforePrint, { once: true });
  iframeWin.addEventListener('afterprint', onAfterPrint, { once: true });

  const start = performance.now();
  try {
    iframeWin.focus();
    iframeWin.print();
  } catch {
    iframe.remove();
    return { triggered: false, likelyBlockedBySandbox: true };
  }
  const elapsed = performance.now() - start;

  // Give browser a brief tick to dispatch beforeprint if print dialog is asynchronous
  await new Promise((r) => setTimeout(r, 180));

  // Detect sandboxed iframe silent block (window.print returns immediately and beforeprint never fires)
  const inIframe = window.self !== window.top;
  const likelyBlockedBySandbox = inIframe && !beforePrintFired && elapsed < 80;

  // Fallback cleanup if afterprint doesn't fire
  setTimeout(() => {
    if (document.body.contains(iframe)) {
      iframe.remove();
    }
  }, 60000);

  return {
    triggered: !likelyBlockedBySandbox,
    likelyBlockedBySandbox,
  };
}

export async function exportElementToPdfA4(
  sourceEl: HTMLElement,
  fileNameBase: string,
  onProgress?: (current: number, total: number, label: string) => void
): Promise<void> {
  const [{ jsPDF }, html2canvasModule] = await Promise.all([
    import('jspdf'),
    import('html2canvas-pro'),
  ]);
  const html2canvas = html2canvasModule.default;

  const clone = prepareCleanPrintableClone(sourceEl, true);

  // Build offscreen A4 render container (794px = 210mm at 96dpi, 718px printable inner width)
  const RENDER_WIDTH_PX = 760;
  const stage = document.createElement('div');
  stage.style.position = 'fixed';
  stage.style.left = '-12000px';
  stage.style.top = '0';
  stage.style.width = `${RENDER_WIDTH_PX}px`;
  stage.style.background = '#ffffff';
  stage.style.color = '#0f172a';
  stage.style.padding = '0';
  stage.style.margin = '0';
  stage.style.zIndex = '-1';
  stage.style.pointerEvents = 'none';
  stage.appendChild(clone);
  document.body.appendChild(stage);

  try {
    // Allow layout & web fonts to settle
    if (document.fonts?.ready) {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
    }
    await new Promise((r) => setTimeout(r, 100));

    const directSections = Array.from(clone.querySelectorAll<HTMLElement>(':scope > section'));
    const targets = directSections.length > 0 ? directSections : [clone];

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const PAGE_WIDTH_MM = 210;
    const PAGE_HEIGHT_MM = 297;
    const MARGIN_X_MM = 10;
    const MARGIN_Y_MM = 10;
    const CONTENT_WIDTH_MM = PAGE_WIDTH_MM - MARGIN_X_MM * 2; // 190mm
    const CONTENT_HEIGHT_MM = PAGE_HEIGHT_MM - MARGIN_Y_MM * 2; // 277mm

    let isFirstPdfPage = true;

    for (let i = 0; i < targets.length; i++) {
      const section = targets[i];
      const heading =
        section.id === 'homeroom-section-cover'
          ? 'Trang bìa'
          : section.querySelector('h2')?.textContent?.trim() || `Phần ${i + 1}`;
      onProgress?.(i + 1, targets.length, heading);

      // Prepare section spacing for crisp standalone A4 page rendering
      section.style.marginTop = '0';
      section.style.marginBottom = '0';
      if (section.id === 'homeroom-section-cover') {
        section.style.minHeight = '1060px';
        section.style.padding = '42px';
        section.style.borderRadius = '0';
        section.style.boxSizing = 'border-box';
      } else {
        section.style.paddingTop = '0';
      }

      // Collect safe horizontal break Y coordinates (in CSS px relative to section top)
      // so long tables never get sliced through the middle of a student row or signature block
      const sectionRect = section.getBoundingClientRect();
      const safeBreaksCssPx = new Set<number>([0]);
      section
        .querySelectorAll<HTMLElement>('tr, .print-avoid-break, thead, tbody > tr')
        .forEach((row) => {
          const r = row.getBoundingClientRect();
          const topRel = Math.round(r.top - sectionRect.top);
          const botRel = Math.round(r.bottom - sectionRect.top);
          if (topRel > 0) safeBreaksCssPx.add(topRel);
          if (botRel > 0) safeBreaksCssPx.add(botRel);
        });
      const sortedSafeBreaksCss = Array.from(safeBreaksCssPx).sort((a, b) => a - b);

      const canvas = await html2canvas(section, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        windowWidth: RENDER_WIDTH_PX,
      });

      const scaleFactor = canvas.width / Math.max(sectionRect.width, 1);
      const pxPerMm = canvas.width / CONTENT_WIDTH_MM;
      const maxSliceHeightPx = Math.floor(CONTENT_HEIGHT_MM * pxPerMm);

      if (canvas.height <= maxSliceHeightPx + 4) {
        if (!isFirstPdfPage) pdf.addPage();
        isFirstPdfPage = false;

        const imgHeightMm = Math.min(canvas.height / pxPerMm, CONTENT_HEIGHT_MM);
        const imgData = canvas.toDataURL('image/jpeg', 0.94);
        pdf.addImage(imgData, 'JPEG', MARGIN_X_MM, MARGIN_Y_MM, CONTENT_WIDTH_MM, imgHeightMm);
      } else {
        // Multi-page section: slice along safe row boundaries
        const safeBreaksCanvasPx = sortedSafeBreaksCss
          .map((y) => Math.round(y * scaleFactor))
          .filter((y) => y > 0 && y < canvas.height);

        let cursorY = 0;
        while (cursorY < canvas.height) {
          let nextY = Math.min(cursorY + maxSliceHeightPx, canvas.height);

          if (nextY < canvas.height) {
            // Find the largest safe row boundary within [cursorY + 30% page, nextY]
            const minAcceptableY = cursorY + Math.floor(maxSliceHeightPx * 0.35);
            let bestBreak = -1;
            for (const brk of safeBreaksCanvasPx) {
              if (brk >= minAcceptableY && brk <= nextY) {
                bestBreak = brk;
              }
            }
            if (bestBreak > cursorY) {
              nextY = bestBreak;
            }
          }

          const sliceHeightPx = Math.max(nextY - cursorY, 1);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceHeightPx;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(
              canvas,
              0,
              cursorY,
              canvas.width,
              sliceHeightPx,
              0,
              0,
              canvas.width,
              sliceHeightPx
            );

            if (!isFirstPdfPage) pdf.addPage();
            isFirstPdfPage = false;

            const sliceHeightMm = sliceHeightPx / pxPerMm;
            const imgData = sliceCanvas.toDataURL('image/jpeg', 0.94);
            pdf.addImage(
              imgData,
              'JPEG',
              MARGIN_X_MM,
              MARGIN_Y_MM,
              CONTENT_WIDTH_MM,
              sliceHeightMm
            );
          }

          cursorY = nextY;
        }
      }
    }

    const finalFileName = `${sanitizeFileName(fileNameBase || 'So_Chu_Nhiem_A4')}.pdf`;
    pdf.save(finalFileName);
  } finally {
    stage.remove();
  }
}
