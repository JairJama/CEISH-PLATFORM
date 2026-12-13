import { useEffect, useRef, useState } from 'react';
import { Document, Page, Thumbnail, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import { cn } from '../../../utils/cn';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

const BASE_PAGE_WIDTH = 680;

interface Props {
  file: Blob;
  zoom: number;
  numPages: number;
  currentPage: number;
  /** Página a la que desplazarse; cambia `jump.token` para repetir el salto a la misma página. */
  jump: { page: number; token: number };
  onLoad: (pages: number) => void;
  onError: () => void;
  onPageVisible: (page: number) => void;
  onJump: (page: number) => void;
}

/** PDF dibujado dentro de la app: páginas continuas, miniaturas y página visible sincronizada. */
export function PdfPreview({ file, zoom, numPages, currentPage, jump, onLoad, onError, onPageVisible, onJump }: Props) {
  // Callback ref: el escenario aparece solo después de que el PDF carga.
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const [stageWidth, setStageWidth] = useState(BASE_PAGE_WIDTH);

  useEffect(() => {
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => setStageWidth(entry.contentRect.width));
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage]);

  useEffect(() => {
    if (!stage || !numPages) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.find((entry) => entry.isIntersecting);
      if (visible) onPageVisible(Number((visible.target as HTMLElement).dataset.page));
    }, { root: stage, rootMargin: '-45% 0px -50% 0px' });
    pageRefs.current.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [stage, numPages, onPageVisible]);

  useEffect(() => {
    if (jump.token) pageRefs.current.get(jump.page)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [jump]);

  // Ajusta la página al ancho disponible (móvil) y aplica el zoom encima.
  const pageWidth = Math.round(Math.min(BASE_PAGE_WIDTH, Math.max(240, stageWidth)) * zoom);

  return (
    <Document
      file={file}
      onLoadSuccess={({ numPages: pages }) => onLoad(pages)}
      onLoadError={onError}
      loading=""
      error=""
      className="flex min-h-0 min-w-0 flex-1"
    >
      {numPages > 1 && (
        <nav aria-label="Páginas" className="hidden w-[112px] shrink-0 flex-col items-center gap-3.5 overflow-y-auto border-r border-slate-200 bg-slate-50 py-4 [scrollbar-width:thin] lg:flex">
          {Array.from({ length: numPages }, (_, index) => index + 1).map((page) => (
            <button
              key={page}
              type="button"
              aria-label={`Ir a la página ${page}`}
              aria-current={page === currentPage ? 'page' : undefined}
              onClick={() => onJump(page)}
              className={cn('flex flex-col items-center gap-1.5 rounded-md text-[11px] tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover',
                page === currentPage ? 'font-semibold text-slate-900' : 'text-slate-600 hover:text-slate-900')}
            >
              <span className={cn('block overflow-hidden rounded-[3px] bg-white shadow-[0_1px_3px_rgba(15,23,42,0.14)]',
                page === currentPage && 'outline-2 outline-offset-2 outline-[#ef3e3a]')}>
                <Thumbnail pageNumber={page} width={64} loading="" />
              </span>
              {page}
            </button>
          ))}
        </nav>
      )}
      <div
        ref={setStage}
        className="min-w-0 flex-1 overflow-auto bg-[#ececee] px-4 py-5 [scrollbar-color:#a1a1aa_transparent] [scrollbar-width:thin] sm:py-7"
      >
        <div className="mx-auto flex w-max flex-col items-center gap-4">
          {Array.from({ length: numPages }, (_, index) => index + 1).map((page) => (
            <div
              key={page}
              data-page={page}
              ref={(element) => {
                if (element) pageRefs.current.set(page, element);
                else pageRefs.current.delete(page);
              }}
              className="scroll-mt-5 overflow-hidden rounded-[3px] bg-white shadow-[0_8px_30px_-8px_rgba(15,23,42,0.22)]"
            >
              <Page pageNumber={page} width={pageWidth} loading={<div style={{ width: pageWidth, height: pageWidth * 1.3 }} />} />
            </div>
          ))}
        </div>
      </div>
    </Document>
  );
}
