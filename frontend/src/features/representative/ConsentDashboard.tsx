import { useEffect, useState } from 'react';
import { consentService, type ConsentTask } from '../../services/consents';
import type { ConsentVersion } from '../../shared/types/platform.types';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { badgeClass, btnClass, modalLayout, pageLayout } from '../../shared/components/common/ui';

type Decision = NonNullable<ConsentVersion['decision']>;

function ConsentReview({ task, onDecision }: {
  task: ConsentTask;
  onDecision: (id: string, decision: Decision) => void;
}) {
  const [current, previous] = task.consentVersions;
  const [preview, setPreview] = useState<ConsentVersion | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const correcting = decision === 'corrections-required';

  async function submit() {
    if (!decision || busy || (correcting && !notes.trim())) return;
    setBusy(true);
    setError('');
    try {
      await consentService.decide(current.id, decision, correcting ? notes.trim() : undefined);
      onDecision(current.id, decision);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span className="font-mono font-medium text-slate-900">{task.researchCode}</span>
        <span>Versión {current.version}</span>
        <span className={badgeClass(current.decision ? 'warning' : 'info')}>
          {current.decision ? 'En corrección' : previous ? 'Corregido para revisión' : 'Por revisar'}
        </span>
      </div>
      <h2 className="mt-3 break-words text-lg font-semibold text-slate-900">{task.title}</h2>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-slate-100 py-4">
        <button type="button" className="min-w-0 break-all text-left text-sm font-medium underline underline-offset-4" onClick={() => setPreview(current)}>
          Ver Anexo 3 · {current.documentName}
        </button>
        {!current.decision && !decision && (
          <div className="flex flex-wrap gap-2">
            <button className={btnClass('outline')} onClick={() => setDecision('corrections-required')}>Solicitar correcciones</button>
            <button className={btnClass('primary')} onClick={() => setDecision('approved')}>Aprobar Anexo 3</button>
          </div>
        )}
      </div>
      {(current.observations || previous?.observations) && (
        <div className="mt-4 text-sm text-slate-700">
          <p className="font-medium">{current.decision ? 'Observaciones enviadas al investigador' : 'Observaciones de la revisión anterior'}</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{current.observations || previous?.observations}</p>
          {previous && <button className="mt-2 underline" onClick={() => setPreview(previous)}>Ver versión anterior</button>}
        </div>
      )}
      {decision && (
        <div className="mt-4 grid gap-3 text-sm">
          {correcting ? (
            <label className={modalLayout.field}>¿Qué debe corregir el investigador en el Anexo 3?
              <textarea className={modalLayout.textarea} required maxLength={3000} rows={4} disabled={busy}
                value={notes} onChange={event => setNotes(event.target.value)} />
            </label>
          ) : <p>Al confirmar la aprobación del Anexo 3, la investigación pasará a estratificación.</p>}
          {error && <p role="alert" className={pageLayout.alertError}>{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button className={btnClass('primary')} disabled={busy || (correcting && !notes.trim())} onClick={() => void submit()}>
              {busy ? 'Guardando…' : correcting ? 'Enviar observaciones' : 'Confirmar aprobación'}
            </button>
            <button className={btnClass('outline')} disabled={busy} onClick={() => { setDecision(null); setError(''); }}>Cancelar</button>
          </div>
        </div>
      )}
      {preview && <DocumentModal {...consentService.document(preview)} onClose={() => setPreview(null)} />}
    </article>
  );
}

export function ConsentDashboard() {
  const [tasks, setTasks] = useState<ConsentTask[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    consentService.list().then(items => {
      if (active) { setTasks(items); setError(''); }
    }).catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [revision]);

  function handleDecision(id: string, decision: Decision) {
    setTasks(items => items?.filter(task => task.consentVersions[0].id !== id) ?? null);
    setNotice(decision === 'approved' ? 'Anexo 3 aprobado. La investigación pasó a estratificación.' : 'El investigador ya puede corregir el Anexo 3.');
    setRevision(value => value + 1);
  }

  const pending = tasks?.filter(task => !task.consentVersions[0].decision) ?? [];
  const waiting = tasks?.filter(task => task.consentVersions[0].decision) ?? [];
  return (
    <div className={pageLayout.root}>
      <header className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Representante de la comunidad</span>
          <h1 className={pageLayout.title}>Consentimientos informados</h1>
          <p className={pageLayout.subtitle}>Revisa el Anexo 3 antes de que comience la estratificación.</p>
        </div>
        <button className={btnClass('outline')} onClick={() => setRevision(value => value + 1)}>Actualizar</button>
      </header>
      <div className={pageLayout.body}>
        {error && <p role="alert" className={pageLayout.alertError}>{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        {!tasks && !error && <p className={pageLayout.loading}>Cargando consentimientos…</p>}
        {tasks && <>
          <h2 className="text-base font-semibold">Por revisar · {pending.length}</h2>
          {!pending.length && <p className={pageLayout.emptyState}>No tienes consentimientos pendientes de revisión.</p>}
          {pending.map(task => <ConsentReview key={task.consentVersions[0].id} task={task} onDecision={handleDecision} />)}
          {waiting.length > 0 && <h2 className="text-base font-semibold">En espera de corrección · {waiting.length}</h2>}
          {waiting.map(task => <ConsentReview key={task.consentVersions[0].id} task={task} onDecision={handleDecision} />)}
        </>}
      </div>
    </div>
  );
}
