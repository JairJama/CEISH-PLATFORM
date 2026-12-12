import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { User } from '../../../shared/types/platform.types';
import { workflowService, type AdminResearchItem } from '../../../services/workflowService';
import { platformService } from '../../../shared/services/platformService';
import { storageService } from '../../../services/storage';
import { DocumentModal } from '../../../shared/components/DocumentModal';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';
import { ProcessRail } from '../../../shared/components/common/ProcessRail';
import { stagesFrom } from '../../../shared/components/common/stages';

const STATUS_LABEL: Record<string, string> = {
  'awaiting-assignment': 'Sin estratificador',
  'awaiting-first': 'Pendiente de estratificación',
  'awaiting-second': 'Pendiente de segundo dictamen',
  'awaiting-consensus': 'Esperando consenso',
  classified: 'Clasificada',
  cancelled: 'Cancelada',
};

export function ResearchRow({
  research,
  members,
  onChanged,
}: {
  research: AdminResearchItem;
  members: User[];
  onChanged: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<{
    url: string;
    downloadUrl: string;
    name: string;
    subtitle?: string;
  } | null>(null);
  const canReassign = research.classification_status === 'awaiting-first' && !research.stratification_decided_at;
  const canReassignQualifier = Boolean(research.qualifier_id)
    && !['approved', 'cancelled', 'expired'].includes(research.qualification_status ?? '');
  const canCancel = research.classification_status !== 'cancelled' && research.qualification_status !== 'approved';

  const reassign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const stratifierId = new FormData(event.currentTarget).get('stratifierId') as string | null;
    if (!stratifierId || stratifierId === research.stratifier_id) return;
    setSaving(true);
    setMessage(null);
    try {
      const result = await workflowService.reassignStratifier(research.submission_id, stratifierId);
      setMessage(result.message);
      await onChanged();
    } catch (cause) {
      setMessage((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    if (!window.confirm('¿Deseas cancelar esta investigación? Esta acción cerrará cualquier flujo activo.')) return;
    setSaving(true);
    setMessage(null);
    try {
      const result = await workflowService.cancelResearch(research.submission_id);
      setMessage(result.message);
      await onChanged();
    } catch (cause) {
      setMessage((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const reassignQualifier = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const qualifierId = new FormData(event.currentTarget).get('qualifierId') as string | null;
    if (!qualifierId || qualifierId === research.qualifier_id) return;
    setSaving(true);
    setMessage(null);
    try {
      const result = await workflowService.reassignQualifier(research.submission_id, qualifierId);
      setMessage(result.message);
      await onChanged();
    } catch (cause) {
      setMessage((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const openAnnex = async (
    annex: AdminResearchItem['annexes'][number],
    download: boolean,
  ) => {
    setMessage(null);
    const rawUrl = workflowService.getAnnexDocumentRawUrl(annex.id);
    const downloadUrl = workflowService.getAnnexDocumentRawUrl(annex.id, true);
    const filename = annex.documentName || `Anexo-${annex.annexNumber}.docx`;
    if (download) {
      try {
        await storageService.downloadFromApi(downloadUrl, filename);
      } catch (cause) {
        setMessage((cause as Error).message);
      }
      return;
    }
    setViewingDoc({
      url: rawUrl,
      downloadUrl,
      name: filename,
      subtitle: `Anexo ${annex.annexNumber}${annex.revisionNumber ? ` · Revisión ${annex.revisionNumber}` : ''}`,
    });
  };

  return (
    <article className="flex flex-col gap-3.5 p-5 border border-slate-200 rounded-xl bg-white shadow-xs">
      <div className="flex items-start justify-between gap-3.5 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900">{research.document_name}</h2>
          <p className="mt-1 text-[12px] text-slate-500">{research.researcher_name} · {research.researcher_email}</p>
        </div>
        <span className={badgeClass(research.classification_status === 'cancelled' ? 'neutral' : 'info')}>
          {STATUS_LABEL[research.classification_status] ?? research.classification_status}
        </span>
      </div>

      <div className="grid gap-3.5">
        <div className="flex flex-wrap gap-3 py-2 border-b border-slate-200 text-[11px]">
          <span className={cn(research.classification_status === 'awaiting-first' ? 'text-[#ef3e3a] font-semibold' : 'text-slate-500')}>
            1. Estratificación
          </span>
          <span className={cn(research.classification_status === 'classified' ? 'text-[#ef3e3a] font-semibold' : 'text-slate-500')}>
            2. Evaluación
          </span>
          <span className={cn(research.qualification_status === 'approved' ? 'text-[#ef3e3a] font-semibold' : 'text-slate-500')}>
            3. Dictamen
          </span>
        </div>

        <div className="flex flex-col gap-1 px-3 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-[12px] text-slate-500">
          <span>Estratificador asignado</span>
          {research.stratifier_name ? (
            <strong className="text-[13px] text-slate-900">
              {research.stratifier_name}{' '}
              <small className="ml-1 text-[11px] font-normal text-slate-500">{research.stratifier_email}</small>
            </strong>
          ) : (
            <strong className="text-[13px] text-slate-900">Sin asignación disponible</strong>
          )}
        </div>

        {research.second_stratifier_name && (
          <div className="flex flex-col gap-1 px-3 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-[12px] text-slate-500">
            <span>Segundo estratificador (riesgo mínimo o mayor al mínimo)</span>
            <strong className="text-[13px] text-slate-900">
              {research.second_stratifier_name}{' '}
              <small className="ml-1 text-[11px] font-normal text-slate-500">{research.second_stratifier_email}</small>
            </strong>
            <span className="text-[11px]">
              {research.second_stratifier_agreement === 'agree'
                ? 'De acuerdo con la estratificación'
                : research.second_stratifier_agreement === 'disagree'
                  ? 'En desacuerdo: el miembro original debe re-estratificar'
                  : 'Pendiente de pronunciarse sobre el Anexo 27'}
            </span>
          </div>
        )}

        {canReassign ? (
          <form className="flex items-end flex-wrap gap-2.5" onSubmit={reassign}>
            <label className="flex flex-1 flex-col gap-1.5 min-w-[230px] text-[12px] font-medium text-slate-600">
              Cambiar a miembro CEISH
              <select
                className="h-[38px] px-2.5 border border-slate-300 rounded-md bg-white text-slate-900 text-[13px] font-normal normal-case tracking-normal outline-none focus:border-[#ef3e3a]"
                name="stratifierId"
                defaultValue={research.stratifier_id ?? ''}
                disabled={saving}
              >
                {members.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}
              </select>
            </label>
            <button className={btnClass('outline')} type="submit" disabled={saving}>
              Reasignar
            </button>
          </form>
        ) : (
          <p className="text-[12px] text-slate-500">
            {research.classification_status === 'cancelled'
              ? 'La investigación está cancelada.'
              : 'La reasignación se bloqueó porque la estratificación ya inició.'}
          </p>
        )}

        {research.qualifier_id && (
          <div className="flex flex-col gap-1 px-3 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-[12px] text-slate-500">
            <span>{research.second_qualifier_id ? 'Evaluadores asignados' : 'Evaluador asignado'}</span>
            <strong className="text-[13px] text-slate-900">
              {research.qualifier_name}{' '}
              <small className="ml-1 text-[11px] font-normal text-slate-500">{research.qualifier_email}</small>
            </strong>
            {research.second_qualifier_id && (
              <strong className="text-[13px] text-slate-900">
                {research.second_qualifier_name}{' '}
                <small className="ml-1 text-[11px] font-normal text-slate-500">{research.second_qualifier_email}</small>
              </strong>
            )}
          </div>
        )}
        {canReassignQualifier && (
          <form className="flex items-end flex-wrap gap-2.5" onSubmit={reassignQualifier}>
            <label className="flex flex-1 flex-col gap-1.5 min-w-[230px] text-[12px] font-medium text-slate-600">
              Cambiar evaluador CEISH
              <select
                className="h-[38px] px-2.5 border border-slate-300 rounded-md bg-white text-slate-900 text-[13px] font-normal normal-case tracking-normal outline-none focus:border-[#ef3e3a]"
                name="qualifierId"
                defaultValue={research.qualifier_id ?? ''}
                disabled={saving}
              >
                {members.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}
              </select>
            </label>
            <button className={btnClass('outline')} type="submit" disabled={saving}>Reasignar evaluador</button>
          </form>
        )}

        <div className="flex flex-wrap gap-2 pt-0.5">
          <button
            className={btnClass('outline')}
            onClick={() =>
              setViewingDoc({
                url: storageService.getRawUrl(research.submission_id),
                downloadUrl: storageService.getRawUrl(research.submission_id, true),
                name: research.document_name,
                subtitle: `Investigación · ${research.researcher_name}`,
              })
            }
            type="button"
          >
            Ver investigación
          </button>
          {canCancel && (
            <button className={btnClass('dangerOutline')} disabled={saving} onClick={() => void cancel()} type="button">
              Cancelar investigación
            </button>
          )}
        </div>

        {research.annexes.length > 0 && (
          <aside className="mt-1 pt-3.5 border-t border-slate-200 grid gap-2 text-[13px]" aria-label="Anexos generados">
            <strong className="text-slate-800">Anexos Word generados</strong>
            <ul className="grid gap-1.5 list-none m-0 p-0">
              {research.annexes.map((annex) => (
                <li
                  key={annex.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-slate-200 bg-slate-50"
                >
                  <span className="text-slate-700">
                    Anexo {annex.annexNumber}
                    {annex.revisionNumber ? ` · Revisión ${annex.revisionNumber}` : ''}
                    {annex.status === 'voided' ? ' · Anulado' : ''}
                    {annex.issuedBy ? ` · ${annex.issuedBy}` : ''}
                    {annex.createdAt ? ` · ${new Date(annex.createdAt).toLocaleString('es-EC')}` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    <button className={btnClass('outline', 'min-h-[28px] px-2.5 py-1')} type="button" onClick={() => void openAnnex(annex, false)}>
                      {annex.documentReady ? 'Visualizar' : 'Generar y visualizar'}
                    </button>
                    <button className={btnClass('primary', 'min-h-[28px] px-2.5 py-1')} type="button" onClick={() => void openAnnex(annex, true)}>
                      Descargar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        )}
        {message && <p className="text-[12px] text-slate-600" role="status">{message}</p>}
      </div>
      {viewingDoc && (
        <DocumentModal
          url={viewingDoc.url}
          downloadUrl={viewingDoc.downloadUrl}
          name={viewingDoc.name}
          subtitle={viewingDoc.subtitle}
          onClose={() => setViewingDoc(null)}
        />
      )}
    </article>
  );
}

export function ResearchFolderCard({ research, index = 0 }: { research: AdminResearchItem; index?: number }) {
  const status = STATUS_LABEL[research.classification_status] ?? research.classification_status;
  const stages = stagesFrom(research.classification_status, research.qualification_status);
  const assigned = [research.stratifier_name, research.second_stratifier_name, research.qualifier_name, research.second_qualifier_name]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link
      className="rise lift group relative flex min-h-[236px] flex-col gap-5 rounded-xl border border-black/10 bg-white p-5 text-inherit no-underline"
      style={{ '--i': index } as React.CSSProperties}
      to={`/admin/investigaciones/${research.submission_id}`}
    >
      <div className="flex items-center justify-between gap-3 text-[12px] text-slate-500">
        <span className="font-mono">{research.submission_id.slice(0, 8)}</span>
        <span className={badgeClass(research.classification_status === 'cancelled' ? 'danger' : 'info')}>{status}</span>
      </div>
      <div className="min-w-0">
        <h2 className="line-clamp-2 m-0 text-[17px] font-semibold leading-snug tracking-[-0.015em] text-slate-900">
          {research.document_name}
        </h2>
        <p className="mt-1.5 text-[13px] text-slate-500">{research.researcher_name}</p>
      </div>
      <ProcessRail stages={stages} className="mt-auto" />
      <div className="flex items-end justify-between gap-3 text-[12px] text-slate-500">
        <span className="min-w-0 truncate">{assigned || 'Sin miembro asignado'}</span>
        <span className="flex shrink-0 items-center gap-1 font-medium text-slate-900">
          Abrir
          <svg className="transition-transform duration-200 group-hover:translate-x-0.5" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </Link>
  );
}

export function ResearchManagementPanel() {
  const [research, setResearch] = useState<AdminResearchItem[]>([]);
  const [members, setMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [memberFilter, setMemberFilter] = useState('');
  const [researcherQuery, setResearcherQuery] = useState('');

  useEffect(() => {
    void Promise.all([workflowService.getAdminResearch(), platformService.getUsers()])
      .then(([researchData, users]) => {
        setResearch(researchData);
        setMembers(users.filter((user) => user.role === 'evaluator'));
      })
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  const visibleResearch = useMemo(() => {
    const query = researcherQuery.trim().toLowerCase();
    return research.filter((item) => {
      const matchesMember = !memberFilter || [
        item.stratifier_id,
        item.second_stratifier_id,
        item.qualifier_id,
        item.second_qualifier_id,
      ].includes(memberFilter);
      const matchesResearcher = !query
        || item.researcher_name.toLowerCase().includes(query)
        || (item.researcher_cedula ?? '').toLowerCase().includes(query);
      return matchesMember && matchesResearcher;
    });
  }, [research, memberFilter, researcherQuery]);

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Investigaciones y estratificación</h1>
          <p className={pageLayout.subtitle}>Supervisa asignaciones, reasigna antes del dictamen o cancela investigaciones</p>
        </div>
      </div>
      <div className={pageLayout.body}>
        {error && <div className={pageLayout.alertError} role="alert">{error}</div>}
        {!loading && research.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-black/10 bg-white px-4 py-3.5">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-slate-600">
              Miembro CEISH
              <select
                className="h-[38px] min-w-[220px] rounded-md border border-black/18 bg-white px-2.5 text-[13px] font-normal text-slate-900 outline-none focus:border-black focus:ring-2 focus:ring-black/10"
                value={memberFilter}
                onChange={(event) => setMemberFilter(event.target.value)}
              >
                <option value="">Todos los miembros</option>
                {members.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}
              </select>
            </label>
            <label className="flex flex-1 flex-col gap-1.5 min-w-[220px] text-[12px] font-medium text-slate-600">
              Investigador (nombre o cédula)
              <input
                className="h-[38px] rounded-md border border-black/18 bg-white px-2.5 text-[13px] font-normal text-slate-900 outline-none placeholder:text-slate-400 focus:border-black focus:ring-2 focus:ring-black/10"
                type="text"
                value={researcherQuery}
                onChange={(event) => setResearcherQuery(event.target.value)}
                placeholder="Buscar por nombre o cédula..."
              />
            </label>
            {(memberFilter || researcherQuery) && (
              <button
                className={btnClass('ghost', 'min-h-[38px]')}
                type="button"
                onClick={() => { setMemberFilter(''); setResearcherQuery(''); }}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        )}
        {loading ? (
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            <span>Cargando...</span>
          </div>
        ) : research.length === 0 ? (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>No hay investigaciones enviadas</p>
          </div>
        ) : visibleResearch.length === 0 ? (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>No hay investigaciones con esos filtros</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-5 items-stretch">
            {visibleResearch.map((item, index) => <ResearchFolderCard key={item.submission_id} research={item} index={index} />)}
          </div>
        )}
      </div>
    </div>
  );
}
