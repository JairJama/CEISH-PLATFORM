import { useEffect, useRef } from 'react';

interface Props {
  code: string;
  onClose: () => void;
}

const DURATION_MS = 4000;

/** Aviso: una gota cae desde arriba, se abre en aviso naranja sólido y desaparece sola. */
export function DropletNotice({ code, onClose }: Props) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const t = setTimeout(() => closeRef.current(), DURATION_MS);
    return () => clearTimeout(t);
  }, [code]);

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex justify-center pointer-events-none">
      <div
        role="status"
        onClick={onClose}
        className="droplet pointer-events-auto relative flex items-center justify-center overflow-hidden cursor-pointer bg-brand shadow-[0_8px_20px_-10px_rgb(0_0_0/40%)]">
        <p className="droplet-text m-0 px-5 text-center text-white text-[12px] leading-snug">
          <span className="block font-semibold text-[13px]">Investigación creada</span>
          Código CEISH <strong className="font-bold tracking-[0.04em]">{code}</strong>
        </p>
      </div>
    </div>
  );
}
