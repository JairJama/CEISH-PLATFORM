import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FileTypeIcon } from './common/FileTypeIcon';
import { DocxViewer } from '../../features/evaluation/components/DocxViewer';
import { apiErrorMessage, apiFetch } from '../../services/http';
import { storageService } from '../../services/storage';
import { cn } from '../../utils/cn';
import { btnClass, spinnerClass } from './common/ui';
import { PdfPreview } from './document-viewer/PdfPreview';

interface Props {
  url: string;
  name: string;
  subtitle?: string;
  downloadUrl?: string;
  onClose: () => void;
}

type FileKind = 'PDF' | 'DOCX' | 'OTHER';

const ZOOM_STEPS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2];

function detectFileKind(name: string): FileKind {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx')) return 'DOCX';
  return 'OTHER';
}

function appendDownloadParam(url: string): string {
  if (!url.includes('/raw')) return url;
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

const iconButton =
  'flex shrink-0 items-center justify-center rounded-[9px] text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover';
const toolButton =
  'flex size-[30px] items-center justify-center rounded-[7px] text-slate-700 transition-colors hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-hover';

const Chevron = ({ direction }: { direction: 'left' | 'right' }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d={direction === 'left' ? 'M10 3.5L5.5 8l4.5 4.5' : 'M6 3.5L10.5 8 6 12.5'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function StateCard({ tone, title, text, children }: { tone: 'error' | 'neutral'; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-[#ececee] p-6">
      <div className="flex w-full max-w-[320px] flex-col items-center gap-3 rounded-[14px] border border-slate-200 bg-white p-6 text-center" role={tone === 'error' ? 'alert' : undefined}>
        <span aria-hidden="true" className={cn('flex size-11 items-center justify-center rounded-xl', tone === 'error' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600')}>
          {tone === 'error' ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" /><path d="M12 8v5M12 16v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v13H7z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M14 3v5h5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
          )}
        </span>
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        <p className="text-xs leading-relaxed text-slate-600">{text}</p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">{children}</div>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center bg-[#ececee]" role="status">
      <span className="flex items-center gap-2 text-[13px] font-medium text-slate-700">
        <span className={spinnerClass} aria-hidden="true" />
        Preparando vista previa…
      </span>
    </div>
  );
}

/**
 * Visor de documentos: ventana de alto fijo sobre toda la app (portal en <body>),
 * fondo oscurecido sin desenfoque y el único scroll dentro del documento.
 */
export function DocumentModal({ url, name, subtitle, downloadUrl, onClose }: Props) {
  const kind = detectFileKind(name);
  const effectiveDownloadUrl = downloadUrl ?? appendDownloadParam(url);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [attempt, setAttempt] = useState(0);
  const [pdf, setPdf] = useState<{ key: string; blob: Blob | null; error: string | null }>({ key: '', blob: null, error: null });
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [jump, setJump] = useState({ page: 1, token: 0 });
  const [zoom, setZoom] = useState(1);
  const [viewError, setViewError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const pdfKey = `${url}#${attempt}`;
  const pdfReady = pdf.key === pdfKey;

  // Escape cierra; el foco entra al visor y vuelve a donde estaba al cerrarlo.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [onClose]);

  useEffect(() => {
    if (kind !== 'PDF') return;
    let active = true;
    apiFetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(await apiErrorMessage(res, 'No se pudo cargar el archivo PDF.'));
        return res.blob();
      })
      .then((blob) => { if (active) setPdf({ key: pdfKey, blob, error: null }); })
      .catch((err: Error) => {
        if (active) setPdf({ key: pdfKey, blob: null, error: err.message || 'No se pudo cargar el archivo PDF.' });
      });
    return () => { active = false; };
  }, [kind, url, pdfKey]);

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

  const openInTab = () => {
    if (!pdf.blob) return;
    const blobUrl = URL.createObjectURL(pdf.blob);
    window.open(blobUrl, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  };

  const retry = () => {
    setViewError(null);
    setNumPages(0);
    setCurrentPage(1);
    setAttempt((value) => value + 1);
  };

  const goToPage = (page: number) => {
    const target = Math.min(Math.max(1, page), numPages);
    setCurrentPage(target);
    setJump((previous) => ({ page: target, token: previous.token + 1 }));
  };
  const zoomIndex = ZOOM_STEPS.indexOf(zoom);
  const onPageVisible = useCallback((page: number) => setCurrentPage(page), []);
  const onPdfError = useCallback(() => setViewError('El archivo está dañado o vacío, y no se puede mostrar.'), []);
  const onDocxError = useCallback((message: string) => setViewError(message), []);

  const error = viewError ?? (pdfReady ? pdf.error : null);
  const canNavigate = kind === 'PDF' && numPages > 1 && !error;
  const canZoom = kind !== 'OTHER' && !error;

  const downloadButton = (tall = false) => (
    <button
      type="button"
      className={btnClass('primary', tall ? 'w-full text-[14px]' : 'px-3.5')}
      style={{ minHeight: tall ? 44 : 36 }}
      onClick={() => void handleDownload()}
      disabled={downloading}
    >
      <DownloadIcon />
      {downloading ? 'Descargando…' : 'Descargar'}
    </button>
  );

  const pageControls = canNavigate && (
    <>
      <button type="button" className={toolButton} aria-label="Página anterior" disabled={currentPage <= 1} onClick={() => goToPage(currentPage - 1)}>
        <Chevron direction="left" />
      </button>
      <span className="px-1.5 text-xs font-medium tabular-nums text-slate-900" aria-live="polite">{currentPage} / {numPages}</span>
      <button type="button" className={toolButton} aria-label="Página siguiente" disabled={currentPage >= numPages} onClick={() => goToPage(currentPage + 1)}>
        <Chevron direction="right" />
      </button>
    </>
  );

  let body: ReactNode;
  if (error) {
    body = (
      <StateCard tone="error" title="No se pudo mostrar el documento" text={`${error} Descárgalo para revisarlo en tu equipo.`}>
        <button type="button" className={btnClass('outline')} style={{ minHeight: 36 }} onClick={retry}>Reintentar</button>
        {downloadButton()}
      </StateCard>
    );
  } else if (kind === 'PDF') {
    body = !pdfReady || !pdf.blob ? <Loading /> : (
      <>
        {!numPages && <div className="absolute inset-0 z-10 flex"><Loading /></div>}
        <PdfPreview
          file={pdf.blob}
          zoom={zoom}
          numPages={numPages}
          currentPage={currentPage}
          jump={jump}
          onLoad={setNumPages}
          onError={onPdfError}
          onPageVisible={onPageVisible}
          onJump={goToPage}
        />
      </>
    );
  } else if (kind === 'DOCX') {
    body = <DocxViewer key={attempt} url={url} zoom={zoom} onError={onDocxError} />;
  } else {
    body = (
      <StateCard tone="neutral" title="Vista previa no disponible" text="Este formato no se puede mostrar aquí. Descarga el archivo para abrirlo con tu programa habitual.">
        {downloadButton()}
      </StateCard>
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-900/48 animate-fade sm:items-center sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="document-modal-title"
        className="flex h-[calc(100dvh-24px)] w-full flex-col overflow-hidden rounded-t-[18px] bg-white shadow-[0_30px_80px_-24px_rgba(15,23,42,0.45)] animate-pop sm:h-[min(860px,calc(100dvh-48px))] sm:max-w-[1040px] sm:rounded-2xl"
      >
        <span aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden" />
        <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 py-2.5 pr-2 pl-4 sm:gap-3.5 sm:py-3 sm:pr-3.5 sm:pl-[18px]">
          <FileTypeIcon name={name} className="h-9" />
          <div className="min-w-0 flex-1">
            <h2 id="document-modal-title" className="truncate text-sm font-semibold text-slate-900" title={name}>{name}</h2>
            {subtitle && <p className="mt-0.5 truncate text-xs text-slate-600">{subtitle}</p>}
          </div>
          {(canNavigate || canZoom) && (
            <div className="hidden items-center gap-0.5 rounded-[10px] bg-slate-100 p-[3px] sm:flex">
              {pageControls}
              {canNavigate && canZoom && <span aria-hidden="true" className="mx-1 h-[18px] w-px bg-slate-300" />}
              {canZoom && (
                <>
                  <button type="button" className={toolButton} aria-label="Alejar" disabled={zoomIndex <= 0} onClick={() => setZoom(ZOOM_STEPS[zoomIndex - 1])}>
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                  </button>
                  <button type="button" className="min-w-[46px] rounded-[7px] py-1.5 text-xs font-medium tabular-nums text-slate-900 hover:bg-white" title="Restablecer al 100 %" onClick={() => setZoom(1)}>
                    {Math.round(zoom * 100)}%
                  </button>
                  <button type="button" className={toolButton} aria-label="Acercar" disabled={zoomIndex >= ZOOM_STEPS.length - 1} onClick={() => setZoom(ZOOM_STEPS[zoomIndex + 1])}>
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                  </button>
                </>
              )}
            </div>
          )}
          {kind === 'PDF' && pdfReady && pdf.blob && !error && (
            <span className="hidden sm:block">
            <button type="button" className={cn(iconButton, 'size-9 border border-slate-200')} aria-label="Abrir en otra pestaña" title="Abrir en otra pestaña" onClick={openInTab}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9.5 2.5H13.5V6.5M13.5 2.5L7.5 8.5M6.5 3.5H4A1.5 1.5 0 002.5 5V12A1.5 1.5 0 004 13.5H11A1.5 1.5 0 0012.5 12V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            </span>
          )}
          <span className="hidden sm:block">{downloadButton()}</span>
          <span aria-hidden="true" className="hidden h-6 w-px bg-slate-200 sm:block" />
          <button ref={closeRef} type="button" className={cn(iconButton, 'size-11 sm:h-9 sm:w-9')} aria-label="Cerrar visor" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </header>

        {downloadError && (
          <p className="shrink-0 border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-[#b91c1c]" role="alert">{downloadError}</p>
        )}

        <div className="relative flex min-h-0 flex-1">{body}</div>

        <footer className="flex shrink-0 items-center gap-2 border-t border-slate-200 px-3 pt-2.5 pb-[max(14px,env(safe-area-inset-bottom))] sm:hidden">
          {canNavigate && <div className="flex items-center gap-0.5 rounded-[10px] bg-slate-100 p-[3px]">{pageControls}</div>}
          <div className="flex-1">{downloadButton(true)}</div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
