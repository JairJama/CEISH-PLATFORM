import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workflowService, type CommitteeDistribution, type CommitteeResearch } from '../../services/workflowService';
import { btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';

function assignedResearchers(count: number) {
  return count === 1 ? '1 investigador asignado' : `${count} investigadores asignados`;
}

const STAGE_STYLES = {
  stratification: {
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
    link: 'text-indigo-700 decoration-indigo-300 hover:text-indigo-900',
  },
  evaluation: {
    dot: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
    link: 'text-amber-700 decoration-amber-300 hover:text-amber-900',
  },
} as const;

function AssignmentList({
  title,
  researches,
  stage,
}: {
  title: string;
  researches: CommitteeResearch[];
  stage: keyof typeof STAGE_STYLES;
}) {
  const byResearcher = new Map<string, CommitteeResearch[]>();
  for (const research of researches) {
    const existing = byResearcher.get(research.researcherId);
    if (existing) existing.push(research);
    else byResearcher.set(research.researcherId, [research]);
  };
  const styles = STAGE_STYLES[stage];

  return (
    <section className="py-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span aria-hidden="true" className={`size-1.5 rounded-full ${styles.dot}`} />
          {title}
        </h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${styles.badge}`}>
          {researches.length} {researches.length === 1 ? 'expediente' : 'expedientes'}
        </span>
      </div>
      {researches.length ? (
        <ul className="mt-2 space-y-3">
          {[...byResearcher.entries()].map(([researcherId, expedientes]) => (
            <li key={researcherId}>
              <p className="wrap-anywhere text-sm font-medium text-slate-800">{expedientes[0].researcherName}</p>
              <ul className="mt-1 space-y-1">
                {expedientes.map((research) => (
                  <li key={research.id} className="text-sm leading-relaxed">
                    <Link
                      className={`wrap-anywhere rounded-sm underline underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover ${styles.link}`}
                      to={`/admin/investigaciones/${research.id}`}
                    >
                      {research.researchCode} · {research.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-sm text-slate-600">Sin asignaciones en esta etapa.</p>}
    </section>
  );
}

const AVATAR_PALETTE = [
  'bg-indigo-100 text-indigo-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-rose-100 text-rose-700',
  'bg-sky-100 text-sky-700',
  'bg-violet-100 text-violet-700',
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

function hashIndex(value: string, length: number) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash % length;
}

function CommitteeMemberCard({ member }: { member: CommitteeDistribution['members'][number] }) {
  const assigned = new Set([...member.stratification, ...member.evaluation].map((research) => research.researcherId));
  const avatarTone = AVATAR_PALETTE[hashIndex(member.email, AVATAR_PALETTE.length)];

  return (
    <details className="group min-w-0 rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-start gap-3 rounded-xl px-4 py-3.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover group-open:rounded-b-none group-open:bg-slate-50 [&::-webkit-details-marker]:hidden">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${avatarTone}`} aria-hidden="true">
          {initials(member.name)}
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block wrap-anywhere text-sm font-semibold text-slate-900">{member.name}</strong>
          <small className="block wrap-anywhere text-xs text-slate-600">{member.email}</small>
          <span
            className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
              assigned.size > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {assignedResearchers(assigned.size)}
          </span>
        </span>
        <span aria-hidden="true" className="mt-1 size-2 shrink-0 rotate-45 border-r-2 border-b-2 border-slate-500 group-open:translate-y-1 group-open:rotate-225" />
      </summary>

      <div className="divide-y divide-slate-200 border-t border-slate-200 px-4">
        <AssignmentList title="Estratificación" researches={member.stratification} stage="stratification" />
        <AssignmentList title="Evaluación" researches={member.evaluation} stage="evaluation" />
      </div>
    </details>
  );
}

export function AdminDashboard() {
  const [distribution, setDistribution] = useState<CommitteeDistribution | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void workflowService.getCommitteeDistribution()
      .then((result) => { if (current) setDistribution(result); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [attempt]);

  const { members, active, evaluating } = distribution ?? { members: [], active: 0, evaluating: 0 };
  const memberColumns = [
    members.filter((_, index) => index % 2 === 0),
    members.filter((_, index) => index % 2 === 1),
  ];
  const researcherIds = new Set(members.flatMap((member) =>
    [...member.stratification, ...member.evaluation].map((research) => research.researcherId),
  ));
  const metrics = [
    { label: 'Investigaciones activas', value: active },
    { label: 'En estratificación', value: active - evaluating },
    { label: 'En evaluación', value: evaluating },
    { label: 'Miembros CEISH', value: members.length },
  ];

  return (
    <div className={pageLayout.root}>
      <header className={pageLayout.header}>
        <div>
          <h1 className={pageLayout.title}>Panel de control</h1>
          <p className={pageLayout.subtitle}>Seguimiento de investigaciones y asignaciones del comité.</p>
        </div>
      </header>
      <div className={pageLayout.body}>
        {failed ? (
          <div className={pageLayout.alertError} role="alert">
            <p>No se pudo cargar la distribución del comité.</p>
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
            <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-4" aria-label="Resumen de investigaciones">
              {metrics.map(({ label, value }) => (
                <div key={label} className="border-slate-200 px-3 py-3.5 odd:border-r nth-[-n+2]:border-b sm:px-4 md:not-last:border-r md:nth-[-n+2]:border-b-0">
                  <dt className="text-sm font-medium text-slate-600">{label}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-900 sm:text-2xl">{value}</dd>
                </div>
              ))}
            </dl>

            <section className="mt-3" aria-labelledby="committee-distribution">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="committee-distribution" className="text-lg font-semibold text-slate-900">Distribución del comité</h2>
                <p className="text-sm tabular-nums text-slate-600">{assignedResearchers(researcherIds.size)} en el comité</p>
              </div>

              {members.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-sm text-slate-600">Aún no hay miembros CEISH registrados.</p>
              ) : (
                <>
                  <div className="grid grid-cols-1 items-start gap-3 sm:hidden">
                    {members.map((member) => <CommitteeMemberCard key={member.id} member={member} />)}
                  </div>
                  <div className="hidden grid-cols-2 items-start gap-3 sm:grid">
                    {memberColumns.map((column, columnIndex) => (
                      <div className="flex min-w-0 flex-col gap-3" key={columnIndex}>
                        {column.map((member) => <CommitteeMemberCard key={member.id} member={member} />)}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
