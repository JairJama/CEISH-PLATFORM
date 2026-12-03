import { useEffect, useRef, useState } from 'react';
import * as docx from 'docx-preview';
import { apiErrorMessage, apiFetch } from '../../../services/http';
import { btnClass, spinnerClass } from '../../../shared/components/common/ui';

interface Props {
  url: string;
  onDownload?: () => void;
}

export function DocxViewer({ url, onDownload }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadState, setLoadState] = useState<{
    url: string;
    loading: boolean;
    error: string | null;
  }>(() => ({ url, loading: true, error: null }));

  const loading = loadState.url !== url || loadState.loading;
  const error = loadState.url === url ? loadState.error : null;

  useEffect(() => {
    let active = true;

    if (containerRef.current) {
      containerRef.current.innerHTML = '';
    }

    const loadDoc = async () => {
      try {
        const res = await apiFetch(url);
        if (!res.ok) {
          throw new Error(await apiErrorMessage(res, 'No se pudo cargar el documento Word.'));
        }
        const blob = await res.blob();

        if (active && containerRef.current) {
          await docx.renderAsync(blob, containerRef.current, undefined, {
            className: 'docx-viewer-content',
            inWrapper: true,
            ignoreWidth: false,
            ignoreHeight: false,
            ignoreFonts: false,
            breakPages: true,
            ignoreLastRenderedPageBreak: true,
            experimental: true,
          });
          if (active) setLoadState({ url, loading: false, error: null });
        }
      } catch (err) {
        if (active) {
          setLoadState({
            url,
            loading: false,
            error: (err as Error).message || 'No se pudo cargar el documento Word.',
          });
        }
      }
    };

    void loadDoc();

    return () => {
      active = false;
    };
  }, [url]);

  return (
    <div className="relative w-full h-full overflow-auto bg-slate-200/85 [scrollbar-width:thin] [scrollbar-color:#94a3b8_transparent]">
      {loading && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/90 backdrop-blur-[2px]">
          <div className={spinnerClass} />
          <span className="text-[13px] font-medium text-slate-600">
            Preparando vista previa de Word...
          </span>
        </div>
      )}
      {error && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 text-center bg-white/95">
          <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-red-50 border border-red-200 text-[#ef3e3a]">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
              <path d="M12 8v5M12 16v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </div>
          <div className="max-w-[380px]">
            <p className="text-[14px] font-semibold text-slate-900">No se pudo previsualizar el documento</p>
            <p className="mt-1 text-[12px] text-slate-500">{error}</p>
          </div>
          {onDownload && (
            <button className={btnClass('primary')} type="button" onClick={onDownload}>
              Descargar documento
            </button>
          )}
        </div>
      )}
      <div
        ref={containerRef}
        className="p-4 sm:p-7 min-h-full [&_.docx-wrapper]:bg-transparent [&_.docx-wrapper]:p-0 [&_.docx-viewer-content]:mx-auto [&_.docx-viewer-content]:shadow-[0_6px_28px_rgba(15,23,42,0.14)] [&_.docx-viewer-content]:rounded-[2px]"
      />
    </div>
  );
}
