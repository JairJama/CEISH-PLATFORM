import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workflowService, type CommitteeDistribution, type CommitteeResearch } from '../../services/workflowService';
import { btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';

function assignedResearchers(count: number) {
  return count === 1 ? '1 investigador asignado' : `${count} investigadores asignados`;
}

function AssignmentList({ title, researches }: { title: string; researches: CommitteeResearch[] }) {
  const byResearcher = new Map<string, CommitteeResearch[]>();
  for (const research of researches) {
    const existing = byResearcher.get(research.researcherId);
    if (existing) existing.push(research);
    else byResearcher.set(research.researcherId, [research]);
  };

  return (
    <section className="py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="text-xs tabular-nums text-slate-600">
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
                      className="wrap-anywhere rounded-sm text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-brand-hover hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover"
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

function CommitteeMemberCard({ member }: { member: CommitteeDistribution['members'][number] }) {
  const assigned = new Set([...member.stratification, ...member.evaluation].map((research) => research.researcherId));

  return (
    <details className="group min-w-0 rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-start gap-3 rounded-xl px-4 py-3.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover group-open:rounded-b-none group-open:bg-slate-50 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <strong className="block wrap-anywhere text-sm font-semibold text-slate-900">{member.name}</strong>
          <small className="block wrap-anywhere text-xs text-slate-600">{member.email}</small>
          <span className="mt-2 block text-xs font-medium tabular-nums text-slate-700">{assignedResearchers(assigned.size)}</span>
        </span>
        <span aria-hidden="true" className="mt-1 size-2 shrink-0 rotate-45 border-r-2 border-b-2 border-slate-500 group-open:translate-y-1 group-open:rotate-225" />
      </summary>

      <div className="divide-y divide-slate-200 border-t border-slate-200 px-4">
        <AssignmentList title="Estratificación" researches={member.stratification} />
        <AssignmentList title="Evaluación" researches={member.evaluation} />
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
