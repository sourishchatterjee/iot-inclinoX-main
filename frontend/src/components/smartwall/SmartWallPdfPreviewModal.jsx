import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, X, Loader2 } from 'lucide-react';
import { subscribePdfPreview, closePdfPreview } from '../../utils/smartwallPdfExporter';

export default function SmartWallPdfPreviewModal() {
  const [state, setState] = useState({
    open: false,
    loading: false,
    error: '',
    blobUrl: '',
    fileName: 'TECHFAB_SmartWall_Report.pdf',
    title: 'PDF Preview',
    subtitle: '',
    pageCount: 0,
    sizeKb: 0,
  });

  useEffect(() => {
    const unsubscribe = subscribePdfPreview((next) => {
      setState(next);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!state.open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closePdfPreview();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.open]);

  if (!state.open) return null;

  const handleDownload = () => {
    if (!state.blobUrl) return;
    const link = document.createElement('a');
    link.href = state.blobUrl;
    link.download = state.fileName || 'TECHFAB_SmartWall_Report.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOpenNewTab = () => {
    if (!state.blobUrl) return;
    window.open(state.blobUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#0f172a]/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) closePdfPreview();
      }}
    >
      <div className="bg-white rounded-xl border border-[#d5d8de] shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Bar */}
        <div className="px-4 sm:px-5 py-3 bg-[#1c2430] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{state.title || 'PDF Report Preview'}</div>
              <div className="text-[11px] text-slate-300 truncate flex flex-wrap items-center gap-x-2">
                <span>{state.subtitle || state.fileName}</span>
                {state.pageCount > 0 && <span>· {state.pageCount} {state.pageCount === 1 ? 'page' : 'pages'}</span>}
                {state.sizeKb > 0 && <span>· {state.sizeKb} KB</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenNewTab}
              disabled={state.loading || !state.blobUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs bg-white/10 hover:bg-white/20 text-white border border-white/15 disabled:opacity-40 cursor-pointer transition-colors"
              title="Open in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open tab</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={state.loading || !state.blobUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs bg-[#c81e1e] hover:bg-[#a81818] text-white font-medium disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>

            <button
              type="button"
              onClick={closePdfPreview}
              className="p-1.5 rounded-md hover:bg-white/15 text-slate-200 hover:text-white cursor-pointer transition-colors"
              title="Close preview"
              aria-label="Close PDF preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* File info subtle strip */}
        <div className="px-4 sm:px-5 py-1.5 bg-[#f6f7f9] border-b border-[#dce1e8] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] shrink-0">
          <span className="truncate">File: {state.fileName}</span>
          <span>Review report preview before downloading</span>
        </div>

        {/* PDF Preview Body */}
        <div className="flex-1 bg-[#e5e7eb] relative min-h-0">
          {state.loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#f6f7f9] text-[#334155]">
              <Loader2 className="w-6 h-6 animate-spin text-[#1c2430]" />
              <div className="text-xs font-medium">Preparing PDF preview...</div>
            </div>
          )}

          {!state.loading && state.error && (
            <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#f6f7f9]">
              <div className="max-w-md w-full bg-white border border-[#dfc5c5] rounded-lg p-5 text-center space-y-3">
                <div className="text-sm font-medium text-[#7f2b2b]">Could not generate PDF preview</div>
                <div className="text-xs text-[#475569]">{state.error}</div>
                <button
                  type="button"
                  onClick={closePdfPreview}
                  className="px-3.5 py-1.5 rounded-md text-xs border border-[#d1d5db] bg-white hover:bg-[#f4f5f7] text-[#1f2937] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {!state.loading && !state.error && state.blobUrl && (
            <iframe
              key={state.blobUrl}
              src={`${state.blobUrl}#toolbar=1&navpanes=0&view=FitH`}
              title={state.fileName || 'SmartWall PDF Preview'}
              className="w-full h-full border-0 bg-[#525659]"
            />
          )}
        </div>
      </div>
    </div>
  );
}
