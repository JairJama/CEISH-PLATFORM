import { useCallback, useEffect, useState } from 'react';
import { DocxViewer } from '../../features/evaluation/components/DocxViewer';
import { apiErrorMessage, apiFetch } from '../../services/http';
import { storageService } from '../../services/storage';
import { cn } from '../../utils/cn';
import { btnClass, modalLayout, spinnerClass } from './common/ui';

interface Props {
  url: string;
  name: string;
  subtitle?: string;
  downloadUrl?: string;
  onClose: () => void;
}

type FileKind = 'PDF' | 'DOCX' | 'DOC' | 'XLS' | 'FILE';

function detectFileKind(name: string): FileKind {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx')) return 'DOCX';
  if (lower.endsWith('.doc')) return 'DOC';
  if (/\.xlsx?$/.test(lower)) return 'XLS';
  return 'FILE';
}

const KIND_BADGE_CLASS: Record<FileKind, string> = {
  PDF: 'border-red-200 bg-red-50 text-[#d92f2c]',
  DOCX: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  DOC: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  XLS: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  FILE: 'border-slate-200 bg-slate-100 text-slate-700',
};

function appendDownloadParam(url: string): string {
  if (!url.includes('/raw')) return url;
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

export function DocumentModal({ url, name, subtitle, downloadUrl, onClose }: Props) {
  const kind = detectFileKind(name);
  const isPdf = kind === 'PDF';
  const isDocx = kind === 'DOCX';
  const effectiveDownloadUrl = downloadUrl ?? appendDownloadParam(url);

  const [pdfState, setPdfState] = useState<{
    url: string;
    blobUrl: string | null;
    loading: boolean;
    error: string | null;
  }>(() => ({ url, blobUrl: null, loading: isPdf, error: null }));
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!isPdf) return;
    let active = true;
    let createdBlobUrl: string | null = null;

    const loadPdf = async () => {
      setPdfState({ url, blobUrl: null, loading: true, error: null });
      try {
        const res = await apiFetch(url);
        if (!res.ok) {
          throw new Error(await apiErrorMessage(res, 'No se pudo cargar el archivo PDF.'));
        }
        const blob = await res.blob();
        createdBlobUrl = URL.createObjectURL(blob);
        if (active) {
          setPdfState({ url, blobUrl: createdBlobUrl, loading: false, error: null });
        } else {
          URL.revokeObjectURL(createdBlobUrl);
        }
      } catch (err) {
        if (active) {
          setPdfState({
            url,
            blobUrl: null,
            loading: false,
            error: (err as Error).message || 'No se pudo cargar el archivo PDF.',
          });
        }
      }
    };

    void loadPdf();

    return () => {
      active = false;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [isPdf, url]);

  const handleDownload = useCallback(async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      await storageService.downloadFromApi(effectiveDownloadUrl, name);
    } catch (err) {
      setDownloadError((err as Error).message || 'No se pudo descargar el documento.');
    } finally {
      setDownloading(false);
    }
  }, [effectiveDownloadUrl, name]);

  const handleOpenTab = useCallback(() => {
    const target = pdfState.blobUrl ?? url;
    window.open(target, '_blank', 'noopener');
  }, [pdfState.blobUrl, url]);

  return (
    <div
      className="fixed inset-0 z-[1000] bg-slate-900/55 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_24px_70px_rgba(15,23,42,0.28)] w-full h-full max-w-[1220px] flex flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span
              className={cn(
                'inline-flex items-center justify-center px-2.5 h-8 rounded-lg border text-[10px] font-extrabold tracking-[0.06em] shrink-0',
                KIND_BADGE_CLASS[kind],
              )}
            >
              {kind === 'FILE' ? 'DOC' : kind}
            </span>
            <div className="min-w-0">
              <h2
                id="document-modal-title"
                className="text-[15px] font-semibold text-slate-900 truncate"
                title={name}
              >
                {name}
              </h2>
              {subtitle && (
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isPdf && (
              <button
                className={btnClass('outline', 'min-h-[32px] px-3 py-1.5')}
                type="button"
                onClick={handleOpenTab}
                title="Abrir en otra pestaña"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M9.5 2.5H13.5V6.5M13.5 2.5L7.5 8.5M6.5 3.5H4A1.5 1.5 0 002.5 5V12A1.5 1.5 0 004 13.5H11A1.5 1.5 0 0012.5 12V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="hidden sm:inline">Abrir pestaña</span>
              </button>
            )}
            <button
              className={btnClass('primary', 'min-h-[32px] px-3.5 py-1.5')}
              type="button"
              onClick={() => void handleDownload()}
              disabled={downloading}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {downloading ? 'Descargando...' : 'Descargar'}
            </button>
            <button
              className={cn(modalLayout.close, 'w-8 h-8 rounded-lg')}
              onClick={onClose}
              aria-label="Cerrar visor"
              type="button"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </header>

        {downloadError && (
          <div className="px-5 py-2 bg-red-50 border-b border-red-200 text-[12px] text-[#b91c1c]" role="alert">
            {downloadError}
          </div>
        )}

        <div className="relative flex-1 overflow-hidden bg-slate-200/85">
          {isPdf ? (
            <>
              {(pdfState.loading || pdfState.url !== url) && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/90 backdrop-blur-[2px]">
                  <div className={spinnerClass} />
                  <span className="text-[13px] font-medium text-slate-600">
                    Cargando documento PDF...
                  </span>
                </div>
              )}
              {pdfState.error ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center bg-white">
                  <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-red-50 border border-red-200 text-[#ef3e3a]">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                      <path d="M12 8v5M12 16v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </div>
                  <div className="max-w-[380px]">
                    <p className="text-[14px] font-semibold text-slate-900">No se pudo cargar el PDF</p>
                    <p className="mt-1 text-[12px] text-slate-500">{pdfState.error}</p>
                  </div>
                  <button className={btnClass('primary')} type="button" onClick={() => void handleDownload()}>
                    Descargar archivo
                  </button>
                </div>
              ) : (
                pdfState.blobUrl && (
                  <iframe
                    src={pdfState.blobUrl}
                    className="w-full h-full border-0 bg-slate-100"
                    title={name}
                  />
                )
              )}
            </>
          ) : isDocx ? (
            <DocxViewer url={url} onDownload={() => void handleDownload()} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full p-6 text-center bg-slate-50">
              <div className="max-w-[420px] w-full p-7 bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col items-center gap-3.5">
                <span
                  className={cn(
                    'inline-flex items-center justify-center w-12 h-12 rounded-xl border text-[12px] font-extrabold',
                    KIND_BADGE_CLASS[kind],
                  )}
                >
                  {kind === 'FILE' ? 'DOC' : kind}
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-slate-900">
                    Vista previa no disponible para formato {kind === 'DOC' ? '.doc' : 'actual'}
                  </h3>
                  <p className="mt-1 text-[12px] text-slate-500 leading-relaxed">
                    Puedes descargar el documento directamente a tu dispositivo para abrirlo con tu visor local.
                  </p>
                </div>
                <button
                  className={btnClass('primary', 'mt-1')}
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                >
                  {downloading ? 'Descargando...' : 'Descargar archivo'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
