import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workflowService, type CommitteeDistribution, type CommitteeResearch } from '../../services/workflowService';
import { btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';
import { ROLE_TONE, formatDate, initials, segmentedClass } from './adminUi';

type StageFilter = 'all' | 'stratification' | 'evaluation';
type Member = CommitteeDistribution['members'][number];

function researchDetail(research: CommitteeResearch, stage: Exclude<StageFilter, 'all'>) {
  if (stage === 'stratification') return research.assignedAt ? `Asignada el ${formatDate(research.assignedAt)}` : '';
  if (research.qualificationStatus === 'corrections-required' && research.correctionDueAt)
    return `Correcciones · vence ${formatDate(research.correctionDueAt)}`;
  if (research.qualificationStatus === 'resubmitted') return `Correcciones recibidas · Rev. ${research.cycleNumber ?? 1}`;
  return research.cycleNumber ? `Revisión ${research.cycleNumber}` : 'Por iniciar';
}

function MemberCard({ member, filter }: { member: Member; filter: StageFilter }) {
  const [expanded, setExpanded] = useState(false);
  const items = [
    ...(filter !== 'evaluation' ? member.stratification.map((research) => ({ research, stage: 'stratification' as const })) : []),
    ...(filter !== 'stratification' ? member.evaluation.map((research) => ({ research, stage: 'evaluation' as const })) : []),
  ];
  const total = member.stratification.length + member.evaluation.length;
  const scale = Math.max(5, total);
  const listId = `member-research-${member.id}`;

  return (
    <article className={cn('min-w-0 overflow-hidden rounded-2xl border bg-white transition-shadow', expanded ? 'border-slate-300 shadow-md' : 'border-slate-200')}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full flex-col gap-3 px-4.5 py-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-hover"
      >
        <span className="flex w-full items-center gap-3">
          <span aria-hidden="true" className={cn('flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold', ROLE_TONE.evaluator)}>
            {initials(member.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900">{member.name}</span>
            <span className="block truncate text-xs text-slate-600">{member.email}</span>
          </span>
          <span className="text-right">
            <span className="block text-xl leading-none font-semibold tabular-nums text-slate-900">{items.length}</span>
            <span className="mt-1 block text-[11px] text-slate-600">a cargo</span>
          </span>
          <svg aria-hidden="true" viewBox="0 0 20 20" className={cn('size-4 shrink-0 text-slate-500 transition-transform', expanded && 'rotate-180')}>
            <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <span className="grow-x rounded-full bg-indigo-500" style={{ width: `${(member.stratification.length / scale) * 100}%` }} />
          <span className="grow-x rounded-full bg-amber-500" style={{ width: `${(member.evaluation.length / scale) * 100}%` }} />
        </span>
        <span className="sr-only">{member.stratification.length} en estratificación, {member.evaluation.length} en evaluación</span>
      </button>

      {expanded && (
        <div id={listId} className="border-t border-slate-100 p-1.5">
          <p className="flex gap-3.5 px-3 pt-1.5 pb-1 text-[11px] text-slate-600">
            <span>{member.stratification.length} en estratificación</span>
            <span>{member.evaluation.length} en evaluación</span>
          </p>
          {items.length ? (
            <ul className="flex flex-col">
              {items.map(({ research, stage }) => (
                <li key={`${stage}-${research.id}`}>
                  <Link
                    to={`/admin/investigaciones/${research.id}`}
                    className="flex flex-col gap-1.5 rounded-lg px-3 py-2.5 text-slate-900 no-underline hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover"
                  >
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', stage === 'stratification' ? 'bg-indigo-50 text-indigo-800' : 'bg-amber-50 text-amber-800')}>
                        {stage === 'stratification' ? 'Estratificación' : 'Evaluación'}
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-600">{research.researchCode}</span>
                      <span className="ml-auto text-[11px] text-slate-600">{researchDetail(research, stage)}</span>
                    </span>
                    <span className="line-clamp-2 text-[13px] leading-snug font-medium">{research.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-600">
              {total === 0 ? 'Sin investigaciones asignadas · disponible para nuevas asignaciones' : 'Sin investigaciones en esta etapa'}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

export function AdminDashboard() {
  const [distribution, setDistribution] = useState<CommitteeDistribution | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<StageFilter>('all');
  const [columnCount, setColumnCount] = useState(3);
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);

  // Columnas independientes: al desplegar un miembro solo baja lo que está debajo en su columna.
  useEffect(() => {
    if (!grid) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setColumnCount(width >= 1000 ? 3 : width >= 600 ? 2 : 1);
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, [grid]);

  useEffect(() => {
    let current = true;
    void workflowService.getCommitteeDistribution()
      .then((result) => { if (current) setDistribution(result); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [attempt]);

  const { members, active, evaluating } = distribution ?? { members: [], active: 0, evaluating: 0 };
  const representatives = distribution?.representatives ?? [];
  const consents = distribution?.consents ?? 0;
  const queued = consents - representatives.reduce((total, member) => total + member.consentTasks.length, 0);
  const stratifying = Math.max(0, active - evaluating - consents);
  const assignedTotal = stratifying + evaluating;
  const busyMembers = members.filter((member) => member.stratification.length + member.evaluation.length > 0).length;
  const averageLoad = members.length ? (members.reduce((sum, member) =>
    sum + member.stratification.length + member.evaluation.length, 0) / members.length) : 0;
  const breakdown = [
    { label: 'Anexo 3', value: consents, color: 'bg-sky-500' },
    { label: 'Estratificación', value: stratifying, color: 'bg-indigo-500' },
    { label: 'Evaluación ética', value: evaluating, color: 'bg-amber-500' },
  ];
  const filters: Array<{ key: StageFilter; label: string }> = [
    { key: 'all', label: `Todas · ${assignedTotal}` },
    { key: 'stratification', label: `Estratificación · ${stratifying}` },
    { key: 'evaluation', label: `Evaluación · ${evaluating}` },
  ];

  return (
    <div className={pageLayout.root}>
      <header className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Panel de control</h1>
          <p className={pageLayout.subtitle}>Estado general de las investigaciones y carga de trabajo del comité.</p>
        </div>
      </header>
      <div className={pageLayout.body}>
        {failed ? (
          <div className={pageLayout.alertError} role="alert">
            <p>No se pudo cargar el panel de control.</p>
            <button type="button" className={btnClass('outline', 'mt-2')} onClick={() => {
              setFailed(false);
              setAttempt((previous) => previous + 1);
            }}>Reintentar</button>
          </div>
        ) : !distribution ? (
          <div className={pageLayout.loading} role="status">
            <div className={spinnerClass} aria-hidden="true" />
            Cargando panel…
          </div>
        ) : (
          <>
            <section aria-label="Estadísticas generales" className="grid gap-4 md:grid-cols-3">
              <div className="rise flex flex-col gap-4.5 rounded-2xl border border-slate-200 bg-white p-6 md:col-span-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-medium text-slate-600">Investigaciones activas</p>
                    <p className="mt-1.5 flex items-baseline gap-2.5">
                      <span className="text-[44px] leading-none font-semibold tracking-[-0.03em] tabular-nums text-slate-900">{active}</span>
                      <span className="text-[13px] text-slate-600">en trámite ahora</span>
                    </p>
                  </div>
                  <Link to="/admin/investigaciones" className="py-1.5 text-[13px] font-medium text-[#c62828] no-underline hover:text-[#991b1b]">
                    Ver todas →
                  </Link>
                </div>
                <div
                  className="flex h-3 gap-[3px] overflow-hidden rounded-full bg-slate-100"
                  role="img"
                  aria-label={breakdown.map(({ label, value }) => `${value} ${label.toLowerCase()}`).join(', ')}
                >
                  {breakdown.filter(({ value }) => value > 0).map(({ label, value, color }) => (
                    <span key={label} className={cn('grow-x', color)} style={{ flex: `${value} 1 0` }} />
                  ))}
                </div>
                <dl className="grid grid-cols-3 gap-3">
                  {breakdown.map(({ label, value, color }) => (
                    <div key={label} className="flex flex-col gap-1">
                      <dt className="flex items-center gap-2 text-xs text-slate-600">
                        <span aria-hidden="true" className={cn('size-2 rounded-[2px]', color)} />
                        {label}
                      </dt>
                      <dd className="text-[22px] font-semibold tabular-nums text-slate-900">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="rise flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-6 [--i:1]">
                <p className="text-[13px] font-medium text-slate-600">Miembros CEISH</p>
                <p className="text-4xl leading-none font-semibold tracking-[-0.02em] tabular-nums text-slate-900">{members.length}</p>
                <p className="text-[13px] leading-relaxed text-slate-600">
                  {busyMembers} con investigaciones a cargo · {members.length - busyMembers} {members.length - busyMembers === 1 ? 'disponible' : 'disponibles'}
                </p>
                <p className="mt-auto border-t border-slate-100 pt-3 text-xs text-slate-600">
                  Carga promedio: <strong className="font-semibold text-slate-900">{averageLoad.toLocaleString('es-EC', { maximumFractionDigits: 1 })}</strong> por miembro
                </p>
              </div>

            </section>

            {(representatives.length > 0 || consents > 0) && (
              <section aria-labelledby="community-distribution" className="flex flex-col gap-4">
                <div>
                  <h2 id="community-distribution" className="text-lg font-semibold text-slate-900">Representantes de la comunidad</h2>
                  <p className="mt-1 text-[13px] text-slate-600">La carga incluye los anexos en revisión y en espera de correcciones.</p>
                </div>
                {queued > 0 && <Link to="/admin/investigaciones?etapa=consent" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                  {queued} en espera de representante. Revisa las cuentas activas y los posibles conflictos de interés.
                </Link>}
                <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {representatives.map(({ id, name, consentTasks }) => (
                    <details key={id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
                      <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                        {name}
                        <span className="ml-2 text-xs font-medium text-sky-800">
                          {consentTasks.length ? consentTasks.length + ' a cargo' : 'Disponible'}
                        </span>
                      </summary>
                      {!consentTasks.length && <p className="mt-3 text-sm text-slate-600">Sin anexos pendientes.</p>}
                      {consentTasks.map(task => (
                        <Link key={task.id} to={'/admin/investigaciones/' + task.id}
                          className="mt-3 block break-words border-t border-slate-100 pt-3 text-sm text-slate-900 hover:underline">
                          {task.researchCode} · {task.title}
                        </Link>
                      ))}
                    </details>
                  ))}
                </div>
              </section>
            )}
            <section aria-labelledby="committee-distribution" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="committee-distribution" className="text-lg font-semibold text-slate-900">Distribución del comité</h2>
                  <p className="mt-1 text-[13px] text-slate-600">Investigaciones a cargo de cada miembro. Haz clic en un miembro para ver su detalle.</p>
                </div>
                <div role="group" aria-label="Filtrar por etapa" className="flex gap-0.5 rounded-xl bg-black/7 p-[3px]">
                  {filters.map(({ key, label }) => (
                    <button key={key} type="button" aria-pressed={filter === key} className={segmentedClass(filter === key)} onClick={() => setFilter(key)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {members.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-sm text-slate-600">Aún no hay miembros CEISH registrados.</p>
              ) : (
                <div ref={setGrid} className="flex items-start gap-4">
                  {Array.from({ length: columnCount }, (_, column) => (
                    <div key={column} className="flex min-w-0 flex-1 flex-col gap-4">
                      {members.filter((_, index) => index % columnCount === column).map((member) => (
                        <MemberCard key={member.id} member={member} filter={filter} />
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
