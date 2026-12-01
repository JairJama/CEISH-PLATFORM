import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workflowService, type CommitteeDistribution, type CommitteeResearch } from '../../services/workflowService';
import { btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';

function AssignmentList({ title, researches }: { title: string; researches: CommitteeResearch[] }) {
  return (
    <section className="py-3">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {researches.length ? (
        <ul className="divide-y divide-slate-100">
          {researches.map((research) => (
            <li key={research.id} className="py-2">
              <strong className="block text-sm font-medium text-slate-900">{research.researcherName}</strong>
              <Link className="text-xs text-slate-600 underline underline-offset-2 hover:text-slate-900" to={`/admin/investigaciones/${research.id}`}>
                {research.researchCode} · {research.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-xs text-slate-500">Sin asignaciones en esta etapa.</p>}
    </section>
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
  const researcherIds = new Set(members.flatMap((member) =>
    [...member.stratification, ...member.evaluation].map((research) => research.researcherId),
  ));

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>ESPACIO CEISH</span>
          <h1 className={pageLayout.title}>Panel de control</h1>
          <p className={pageLayout.subtitle}>Actividad actual del comité y distribución de investigadores.</p>
        </div>
      </div>
      <div className={pageLayout.body}>
        {failed ? (
          <div className={pageLayout.alertError} role="alert">
            <p>No se pudo cargar la distribución del comité.</p>
            <button type="button" className={btnClass('outline', 'mt-2')} onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}>Reintentar</button>
          </div>
        ) : !distribution ? (
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            Cargando panel...
          </div>
        ) : (
          <>
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Resumen de investigaciones">
              <article className="p-[18px] border border-slate-200 rounded-[10px] bg-white shadow-xs">
                <span className="block text-slate-500 text-[11px]">Investigaciones activas</span>
                <strong className="block my-1.5 text-slate-900 text-[29px] font-bold">{active}</strong>
                <small className="block text-slate-400 text-[11px]">En proceso institucional</small>
              </article>
              <article className="p-[18px] border border-slate-200 rounded-[10px] bg-white shadow-xs">
                <span className="block text-slate-500 text-[11px]">En estratificación</span>
                <strong className="block my-1.5 text-slate-900 text-[29px] font-bold">{active - evaluating}</strong>
                <small className="block text-slate-400 text-[11px]">Pendientes de definir riesgo</small>
              </article>
              <article className="p-[18px] border border-slate-200 rounded-[10px] bg-white shadow-xs">
                <span className="block text-slate-500 text-[11px]">En evaluación</span>
                <strong className="block my-1.5 text-slate-900 text-[29px] font-bold">{evaluating}</strong>
                <small className="block text-slate-400 text-[11px]">Checklist o dictamen activos</small>
              </article>
              <article className="p-[18px] border border-slate-200 rounded-[10px] bg-white shadow-xs">
                <span className="block text-slate-500 text-[11px]">Miembros CEISH activos</span>
                <strong className="block my-1.5 text-slate-900 text-[29px] font-bold">{members.length}</strong>
                <small className="block text-slate-400 text-[11px]">Registrados en el comité</small>
              </article>
            </section>

            <section className="mt-4">
              <div className="flex justify-between items-end mb-3">
                <div>
                  <p className="text-[#ef3e3a] text-[10px] font-extrabold tracking-[0.1em]">MIEMBROS ACTIVOS</p>
                  <h2 className="text-slate-900 text-[17px] font-semibold">Distribución del comité</h2>
                </div>
                <span className="text-slate-500 text-[11px]">
                  {researcherIds.size} investigadores asignados
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(330px,1fr))] gap-3.5">
                {members.length === 0 && <p className="text-sm text-slate-500">Aún no hay miembros CEISH registrados.</p>}
                {members.map((member) => {
                  const assigned = new Set([...member.stratification, ...member.evaluation].map((research) => research.researcherId));
                  return (
                  <details className="group border border-slate-200 rounded-[10px] bg-white overflow-hidden shadow-xs" key={member.id}>
                    <summary className="flex items-center gap-3 p-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-slate-50/70 transition-colors">
                      <span className="grid w-9 h-9 place-items-center rounded-full bg-red-100 text-[#d92f2c] font-extrabold shrink-0">
                        {member.name.charAt(0)}
                      </span>
                      <span className="flex-1 min-w-0">
                        <strong className="block text-slate-900 text-[13px] truncate">{member.name}</strong>
                        <small className="block text-slate-500 text-[11px] truncate">{member.email}</small>
                      </span>
                      <b className="text-slate-900 text-[18px] text-center leading-tight">
                        {assigned.size}
                        <i className="block text-slate-500 text-[9px] not-italic font-medium">asignados</i>
                      </b>
                      <em className="text-slate-400 not-italic transition-transform group-open:rotate-180">⌄</em>
                    </summary>

                    <div className="divide-y divide-slate-200 border-t border-slate-200 px-4">
                      <AssignmentList title="Estratificación" researches={member.stratification} />
                      <AssignmentList title="Evaluación" researches={member.evaluation} />
                    </div>
                  </details>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
