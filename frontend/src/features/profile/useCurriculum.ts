import { useEffect, useRef, useState } from 'react';
import { useLocation, useOutletContext } from 'react-router-dom';
import { curriculumService, type Curriculum } from '../../services/curriculum';

interface Result {
  account: string;
  profile?: Curriculum;
  error?: string;
}

export function useLoadCurriculum(account?: string, admin = false) {
  const { pathname } = useLocation();
  const editing = pathname.endsWith('/hoja-de-vida');
  const version = useRef(0);
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!account) return;
    let disposed = false;
    const load = () => {
      const request = ++version.current;
      curriculumService.read(admin ? account : undefined).then(
        profile => { if (!disposed && request === version.current) setResult({ account, profile }); },
        () => {
          if (disposed || request !== version.current) return;
          setResult(previous => previous?.account === account && previous.profile ? previous :
            { account, error: 'No se pudo consultar la hoja de vida.' });
        },
      );
    };
    load();
    // Al volver desde otra cuenta, mantener intactas las ediciones sin guardar.
    window.addEventListener('focus', load);
    return () => {
      disposed = true;
      window.removeEventListener('focus', load);
    };
  }, [account, admin, attempt, editing]);
  const current = result?.account === account ? result : undefined;
  return {
    profile: current?.profile,
    error: current?.error,
    retry: () => { setResult(undefined); setAttempt(n => n + 1); },
    saved: (profile: Curriculum) => {
      version.current++;
      if (account) setResult({ account, profile });
    },
  };
}

export const useCurriculum = () => useOutletContext<ReturnType<typeof useLoadCurriculum>>();
