import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  FileDown,
  ZoomIn,
  ZoomOut,
  BookOpen,
  Loader2,
} from 'lucide-react';
import { exportElementToPdfA4, printCleanDocument } from '../../utils/homeroomPrint';

interface PrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle: string;
  children: React.ReactNode;
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  isOpen,
  onClose,
  documentTitle,
  children,
}) => {
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [pdfProgressText, setPdfProgressText] = useState<string>('');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const contentContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('print-modal-active');
    setStatusMessage(null);
    return () => {
      document.body.classList.remove('print-modal-active');
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const getPrintableTarget = (): HTMLElement | null => {
    const root = contentContainerRef.current;
    if (!root) return null;
    // Prefer the canonical printable book container inside the preview if present
    const innerBook = root.querySelector<HTMLElement>('#homeroom-book-printable');
    return innerBook || root;
  };

  const handleExportPdf = async () => {
    const target = getPrintableTarget();
    if (!target || isExportingPdf) return;
    setIsExportingPdf(true);
    setStatusMessage(null);
    setPdfProgressText('Đang chuẩn bị PDF...');
    try {
      await exportElementToPdfA4(target, documentTitle, (curr, total) => {
        setPdfProgressText(`Đang xuất PDF (${curr}/${total})...`);
      });
      setStatusMessage({
        type: 'success',
        text: 'Đã tải xuống file PDF khổ A4 sạch thành công. Bạn có thể mở file để in ngay.',
      });
    } catch (err) {
      console.error('Preview export PDF error:', err);
      setStatusMessage({
        type: 'error',
        text: 'Xuất file PDF gặp sự cố. Vui lòng thử lại hoặc dùng nút In Ngay.',
      });
    } finally {
      setIsExportingPdf(false);
      setPdfProgressText('');
    }
  };

  const handlePrint = async () => {
    const target = getPrintableTarget();
    if (!target || isPrinting) return;
    setIsPrinting(true);
    setStatusMessage(null);
    try {
      const result = await printCleanDocument(target, documentTitle);
      if (result.likelyBlockedBySandbox) {
        setStatusMessage({
          type: 'warning',
          text: 'Khung xem nhúng đang chặn hộp thoại In trực tiếp. Hệ thống đang tự động tải file PDF (A4) để bạn in ngay!',
        });
        setIsPrinting(false);
        await handleExportPdf();
        return;
      }
    } catch (err) {
      console.error('Preview isolated print error:', err);
      setStatusMessage({
        type: 'warning',
        text: 'Không thể mở hộp thoại in trực tiếp. Đang chuyển sang tải file PDF (A4)...',
      });
      setIsPrinting(false);
      await handleExportPdf();
      return;
    } finally {
      setIsPrinting(false);
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex flex-col p-2 sm:p-4 overflow-hidden print:static print:inset-auto print:z-auto print:bg-white print:p-0 print:overflow-visible print:block">
      {/* Top Floating Control Toolbar (Screen Only) */}
      <div className="bg-slate-900 text-white px-5 py-3 rounded-2xl flex items-center justify-between gap-4 border border-slate-800 shadow-2xl shrink-0 text-xs print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-indigo-600 rounded-xl text-white shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm tracking-tight truncate max-w-md">
              {documentTitle}
            </div>
            <div className="text-[11px] text-slate-400">
              Chế độ xem trước khi in (A4 Preview) • Khổ chuẩn A4 Portrait
            </div>
          </div>
        </div>

        {/* Zoom Controls */}
        <div className="hidden sm:flex items-center gap-1.5 bg-slate-800 p-1 rounded-xl text-xs font-bold text-slate-300">
          <button
            type="button"
            onClick={() => setZoomLevel((z) => Math.max(z - 15, 60))}
            className="p-1.5 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            title="Thu nhỏ"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="w-12 text-center font-mono text-[11px]">{zoomLevel}%</span>
          <button
            type="button"
            onClick={() => setZoomLevel((z) => Math.min(z + 15, 150))}
            className="p-1.5 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            title="Phóng to"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel(100)}
            className="px-2 py-1 text-[10px] hover:bg-slate-700 rounded-lg transition-colors text-slate-400 cursor-pointer"
          >
            Mặc định
          </button>
        </div>

        {/* Primary Print / PDF Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExportingPdf}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/30 transition-all cursor-pointer"
          >
            {isExportingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4" />
            )}
            <span>{isExportingPdf ? pdfProgressText || 'Đang tạo PDF...' : 'Tải PDF (A4)'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={isPrinting || isExportingPdf}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all cursor-pointer"
          >
            {isPrinting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>{isPrinting ? 'Đang mở lệnh in...' : 'In Ngay'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl transition-colors ml-1 cursor-pointer"
            title="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Inline Status Notice (Screen Only) */}
      {statusMessage && (
        <div
          className={`mt-2 px-4 py-2 rounded-xl text-xs flex items-center justify-between shrink-0 print:hidden ${
            statusMessage.type === 'success'
              ? 'bg-emerald-600 text-white'
              : statusMessage.type === 'warning'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'bg-rose-600 text-white'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="hover:underline text-[11px] font-bold ml-3 cursor-pointer shrink-0"
          >
            Đóng ✕
          </button>
        </div>
      )}

      {/* Scrollable Document Canvas Container */}
      <div className="flex-1 overflow-y-auto mt-3 p-4 sm:p-8 flex justify-center bg-slate-950/40 rounded-2xl print:mt-0 print:p-0 print:bg-white print:rounded-none print:overflow-visible print:block">
        <div
          ref={contentContainerRef}
          style={{
            transform: `scale(${zoomLevel / 100})`,
            transformOrigin: 'top center',
            transition: 'transform 0.15s ease-out',
          }}
          className="w-full max-w-4xl print-reset-zoom"
        >
          {children}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
