import { CurriculumDialog } from './CurriculumDialog';
import { CurriculumStatusBadge } from '../../profile/CurriculumStatusBadge';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  adminUsersService,
  type ManagedUser,
  type ResearchParticipation,
} from '../../../services/adminUsersService';
import { btnClass, modalLayout, pageLayout } from '../../../shared/components/common/ui';
import type { UserRole } from '../../../shared/types/platform.types';
import { useAuthStore } from '../../../store/authStore';
import { cn } from '../../../utils/cn';
import { STAGE_META, roleTone, formatDate, initials, segmentedClass } from '../adminUi';

const ROLE_LABELS: Record<UserRole, string> = {
  representative: 'Representante de la comunidad',
  student: 'Investigador',
  evaluator: 'Miembro CEISH',
  admin: 'Administrador',
};

const PARTICIPATION_LABELS: Record<ResearchParticipation, string> = {
  representative: 'Revisión del Anexo 3',
  principal: 'Investigador principal',
  collaborator: 'Coinvestigador',
  stratifier: 'Responsable CEISH · estratifica',
  evaluator: 'Responsable CEISH · evalúa',
};

const ROLE_FILTERS: Array<{ key: '' | UserRole; label: string }> = [
  { key: '', label: 'Todos' },
  { key: 'student', label: 'Investigadores' },
  { key: 'evaluator', label: 'Miembros CEISH' },
  { key: 'representative', label: 'Representantes' },
  { key: 'admin', label: 'Administradores' },
];

function roleLabel(role: string) {
  return role in ROLE_LABELS ? ROLE_LABELS[role as UserRole] : role;
}

function hasOpenCommitteeWork(user: ManagedUser) {
  return user.research.some((item) =>
    (item.participation === 'stratifier' || item.participation === 'evaluator') &&
    ['stratification', 'evaluation'].includes(item.stage));
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
      active ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800',
    )}>
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', active ? 'bg-emerald-500' : 'bg-amber-500')} />
      {active ? 'Activa' : 'Desactivada'}
    </span>
  );
}

function UserDetail({ user, self, onChanged, users, onLinksChanged }: {
  user: ManagedUser;
  users: ManagedUser[];
  onLinksChanged: (message: string) => Promise<void>;
  self: boolean;
  onChanged: (updated: ManagedUser, message: string) => void;
}) {
  const [showCV, setShowCV] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [researcherId, setResearcherId] = useState('');
  const [researcherSearch, setResearcherSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
  }, [confirming]);

  const change = async (active: boolean) => {
    setSaving(true);
    setError('');
    try {
      const updated = await adminUsersService.setActive(user.id, active);
      setConfirming(false);
      onChanged(updated, active ? 'Cuenta reactivada.' : 'Cuenta desactivada.');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const changeLink = async (unlink: boolean) => {
    setSaving(true);
    setError('');
    try {
      const result = unlink ? await adminUsersService.unlinkAccounts(user.id) : await adminUsersService.linkAccounts(user.id, researcherId);
      setResearcherId('');
      await onLinksChanged(result.message);
    } catch (cause) { setError((cause as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <aside aria-label={`Detalle de ${user.name}`} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white lg:sticky lg:top-4">
      <div className="flex flex-col gap-3.5 border-b border-slate-100 p-5.5">
        <div className="flex items-center gap-3.5">
          <span aria-hidden="true" className={cn('flex size-13 shrink-0 items-center justify-center rounded-full text-lg font-semibold', roleTone(user.role))}>
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <h2 className="wrap-anywhere text-base font-semibold text-slate-900">
              {user.name}{self && <span className="ml-2 text-xs font-normal text-slate-500">(Tú)</span>}
            </h2>
            <p className="wrap-anywhere text-xs text-slate-600">{user.email}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="rounded-lg bg-slate-50 px-3 py-2.5">
            <dt className="text-[11px] text-slate-600">Rol</dt>
            <dd className="mt-0.5 text-[13px] font-medium text-slate-900">{roleLabel(user.role)}</dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2.5">
            <dt className="text-[11px] text-slate-600">Registrado</dt>
            <dd className="mt-0.5 text-[13px] font-medium text-slate-900">{formatDate(user.created_at)}</dd>
          </div>
          {user.committee_profile && (
            <div className="col-span-2 rounded-lg bg-slate-50 px-3 py-2.5">
              <dt className="text-[11px] text-slate-600">Membresía</dt>
              <dd className="mt-0.5 text-[13px] font-medium text-slate-900">
                {user.committee_profile.membershipType === 'temporary' ? 'Temporal' : 'Permanente'} · {user.committee_profile.affiliation}
                {user.committee_profile.expectedEndDate && ` · Finalización prevista: ${user.committee_profile.expectedEndDate.slice(0, 10)}`}
              </dd>
            </div>
          )}
          {user.role === 'student' && (
            <div className="col-span-2 rounded-lg bg-slate-50 px-3 py-2.5">
              <dt className="text-[11px] text-slate-600">Tipo de investigador</dt>
              <dd className="mt-0.5 text-[13px] font-medium text-slate-900">
                {user.researcher_type === 'external' ? `Externo${user.affiliation ? ` · ${user.affiliation}` : ''}` : 'Interno'}
              </dd>
            </div>
          )}
        </dl>
      </div>

      {user.curriculum_status && (
        <section className="border-b border-slate-100 p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Hoja de vida</h3>
            <CurriculumStatusBadge status={user.curriculum_status} />
          </div>
          {user.curriculum_status !== 'empty' && (
            <button className={btnClass('outline', 'mt-3')} type="button" onClick={() => setShowCV(true)}>Ver hoja de vida</button>
          )}
          {showCV && <CurriculumDialog id={user.id} onClose={() => setShowCV(false)} />}
        </section>
      )}

      {user.role === 'evaluator' && (
        <section className="flex flex-col gap-2 border-b border-slate-100 p-5" aria-label="Cuenta de investigador vinculada">
          <h3 className="text-sm font-semibold">Cuenta de investigador vinculada</h3>
          <p className="text-xs leading-relaxed text-slate-600">Las cuentas vinculadas comparten la hoja de vida. Si ambas tienen una, se usa la del investigador y se conserva la otra para cuando se desvinculen.</p>
          {user.linked_account ? <>
            <p className="text-sm">{user.linked_account.name} · {user.linked_account.email}</p>
            <button type="button" disabled={saving} className={btnClass('outline')} onClick={() => void changeLink(true)}>Desvincular cuentas</button>
          </> : <>
            <label className="text-xs">Buscar por nombre, correo o cédula
              <input className={modalLayout.input} type="search" value={researcherSearch} onChange={(event) => { setResearcherSearch(event.target.value); setResearcherId(''); }} />
            </label>
            <label className="text-xs">Selecciona la cuenta de la misma persona
              <select className={modalLayout.input} value={researcherId} onChange={(event) => setResearcherId(event.target.value)}>
                <option value="">Selecciona un investigador</option>
                {users.filter((candidate) => candidate.role === 'student' && !candidate.linked_account && [candidate.name, candidate.email, candidate.cedula ?? ''].join(' ').toLocaleLowerCase('es').includes(researcherSearch.trim().toLocaleLowerCase('es'))).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.email}{candidate.cedula ? ` · ${candidate.cedula}` : ''}</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-600">Verifica que ambas cuentas correspondan a la misma persona.</p>
            <button type="button" disabled={saving || !researcherId} className={btnClass('outline')} onClick={() => void changeLink(false)}>Vincular cuentas</button>
          </>}
        </section>
      )}
      {user.role === 'student' && user.linked_account && <p className="border-b border-slate-100 p-5 text-sm">Cuenta CEISH vinculada: {user.linked_account.name} · {user.linked_account.email}</p>}
      <section className="flex flex-col gap-2.5 border-b border-slate-100 px-5.5 py-4.5" aria-labelledby="linked-research-title">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="linked-research-title" className="text-sm font-semibold text-slate-900">Investigaciones asociadas</h3>
          <span className="text-xs text-slate-600">{user.research.length}</span>
        </div>
        {user.research.length ? (
          <ul className="flex max-h-[420px] flex-col gap-2 overflow-y-auto">
            {user.research.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/admin/investigaciones/${item.id}`}
                  className="flex flex-col gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-slate-900 no-underline hover:border-slate-300 hover:bg-slate-50"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] tabular-nums text-slate-600">{item.research_code}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', STAGE_META[item.stage].chip)}>
                      {STAGE_META[item.stage].label}
                    </span>
                  </span>
                  <span className="line-clamp-2 text-[13px] leading-snug font-medium">{item.title}</span>
                  <span className="text-[11px] text-slate-600">{PARTICIPATION_LABELS[item.participation]}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 px-3 py-3.5 text-center text-xs text-slate-600">
            No está vinculado a ninguna investigación.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3 px-5.5 pt-4.5 pb-5.5" aria-labelledby="account-access-title">
        <h3 id="account-access-title" className="text-sm font-semibold text-slate-900">Acceso a la cuenta</h3>
        {error && <p className={pageLayout.alertError} role="alert">{error}</p>}
        {user.is_active ? (
          confirming ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-red-200 bg-[#fff7f7] p-3.5">
              <p className="text-[13px] font-semibold text-red-900">¿Desactivar la cuenta de {user.name}?</p>
              <p className="text-xs leading-relaxed text-slate-700">
                No podrá iniciar sesión hasta que la reactives y se cerrarán sus sesiones abiertas. Sus investigaciones y documentos se conservan.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button ref={cancelButton} type="button" className={btnClass('outline')} disabled={saving} onClick={() => setConfirming(false)}>
                  Cancelar
                </button>
                <button type="button" className={btnClass('primary')} disabled={saving} onClick={() => void change(false)}>
                  {saving ? 'Desactivando…' : 'Desactivar cuenta'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="flex items-center gap-2 text-[13px] text-emerald-800">
                <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />
                Activa · puede iniciar sesión
              </p>
              {self ? (
                <p className="text-xs text-slate-600">No puedes desactivar tu propia cuenta.</p>
              ) : (
                <>
                  {user.role === 'representative' && user.research.some(item => item.stage === 'consent') && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                      La cuenta debe permanecer activa hasta que termine la revisión de sus anexos.
                    </p>
                  )}
                  {user.role === 'evaluator' && hasOpenCommitteeWork(user) && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                      Tiene investigaciones a cargo. Reasígnalas desde Investigaciones antes de desactivar la cuenta.
                    </p>
                  )}
                  <button type="button" className={btnClass('dangerOutline', 'min-h-[40px]')} onClick={() => { setError(''); setConfirming(true); }}>
                    Desactivar temporalmente
                  </button>
                </>
              )}
            </>
          )
        ) : (
          <>
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
              <p className="text-[13px] font-semibold text-amber-900">Cuenta desactivada</p>
              <p className="mt-0.5 text-xs text-amber-900">No puede iniciar sesión hasta que la reactives.</p>
            </div>
            <button type="button" className={btnClass('outline', 'min-h-[40px] border-slate-900')} disabled={saving} onClick={() => void change(true)}>
              {saving ? 'Reactivando…' : 'Reactivar cuenta'}
            </button>
          </>
        )}
      </section>
    </aside>
  );
}

function CreateCommitteeMember({ onCreated, onCancel }: { onCreated: (user: ManagedUser) => void; onCancel: () => void }) {
  const [membershipType, setMembershipType] = useState<'permanent' | 'temporary'>('permanent');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      const date = String(form.get('expectedEndDate') || '');
      const user = await adminUsersService.createCommitteeMember({
        role: form.get('role') === 'representative' ? 'representative' : 'evaluator',
        name: String(form.get('name')).trim(), email: String(form.get('email')).trim(),
        password: String(form.get('password')), affiliation: String(form.get('affiliation')).trim(),
        membershipType, ...(membershipType === 'temporary' && date ? { expectedEndDate: date } : {}),
      });
      onCreated(user);
    } catch (cause) { setError((cause as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
      <h2 className="text-lg font-semibold sm:col-span-2">Crear miembro CEISH</h2>
      <label className="sm:col-span-2">Función en el comité
        <select className={modalLayout.input} name="role">
          <option value="evaluator">Miembro evaluador externo</option>
          <option value="representative">Representante de la comunidad · Solo Anexo 3</option>
        </select>
      </label>
      {error && <p className={cn(pageLayout.alertError, 'sm:col-span-2')} role="alert">{error}</p>}
      <label>Nombre completo<input className={modalLayout.input} name="name" required minLength={2} maxLength={120} /></label>
      <label>Correo electrónico<input className={modalLayout.input} name="email" type="email" required maxLength={255} /></label>
      <label>Institución<input className={modalLayout.input} name="affiliation" required maxLength={180} /></label>
      <label>Contraseña inicial<input className={modalLayout.input} name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></label>
      <label>Tipo de miembro<select className={modalLayout.input} value={membershipType} onChange={(event) => setMembershipType(event.target.value as typeof membershipType)}><option value="permanent">Permanente</option><option value="temporary">Temporal</option></select></label>
      {membershipType === 'temporary' && <label>Fecha de finalización prevista (opcional)<input className={modalLayout.input} name="expectedEndDate" type="date" /></label>}
      {membershipType === 'temporary' && <p className="text-sm text-slate-600 sm:col-span-2">El administrador desactiva la cuenta cuando termine su participación y no tenga casos pendientes.</p>}
      <div className="flex gap-2 sm:col-span-2"><button className={btnClass('primary')} disabled={saving}>{saving ? 'Creando…' : 'Crear miembro'}</button><button type="button" className={btnClass('outline')} onClick={onCancel} disabled={saving}>Cancelar</button></div>
    </form>
  );
}

export function UserManagementPanel() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [cvFilter, setCvFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'inactive'>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let disposed = false;
    void adminUsersService.list()
      .then((accounts) => { if (!disposed) setUsers(accounts); })
      .catch((cause: Error) => { if (!disposed) setLoadError(cause.message); });
    return () => { disposed = true; };
  }, [loadAttempt]);

  const query = search.trim().toLocaleLowerCase('es');
  const visibleUsers = users?.filter((user) =>
    (!cvFilter || user.curriculum_status === cvFilter) &&
    (!roleFilter || user.role === roleFilter) &&
    (!statusFilter || user.is_active === (statusFilter === 'active')) &&
    (!query || [user.name, user.email, ...user.research.map((item) => item.research_code)]
      .join(' ').toLocaleLowerCase('es').includes(query)));
  const selected = visibleUsers?.find((user) => user.id === selectedId) ?? visibleUsers?.[0] ?? null;
  const inactiveCount = users?.filter((user) => !user.is_active).length ?? 0;

  const handleChanged = (updated: ManagedUser, message: string) => {
    setUsers((accounts) => accounts?.map((item) => item.id === updated.id ? updated : item) ?? null);
    setNotice(message);
  };

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Usuarios</h1>
          <p className={pageLayout.subtitle}>Cuentas de la plataforma y las investigaciones a las que está vinculada cada una.</p>
        </div>
        {users && (
          <dl className="flex gap-5 self-start text-[13px] text-slate-600 sm:self-end">
            <div className="flex items-baseline gap-1.5"><dd className="text-lg font-semibold text-slate-900">{users.length}</dd><dt>cuentas</dt></div>
            <div className="flex items-baseline gap-1.5"><dd className="text-lg font-semibold text-slate-900">{users.length - inactiveCount}</dd><dt>activas</dt></div>
            <div className="flex items-baseline gap-1.5"><dd className="text-lg font-semibold text-amber-700">{inactiveCount}</dd><dt>desactivadas</dt></div>
          </dl>
        )}
      </div>
      <div className={pageLayout.body}>
        {creating ? <CreateCommitteeMember onCancel={() => setCreating(false)} onCreated={(user) => { setUsers((accounts) => accounts ? [...accounts, user].sort((a, b) => a.name.localeCompare(b.name)) : [user]); setSearch(''); setRoleFilter(''); setStatusFilter(''); setCvFilter(''); setSelectedId(user.id); setNotice('Cuenta de miembro CEISH creada.'); setCreating(false); }} /> : <button type="button" className={btnClass('primary', 'self-start')} onClick={() => setCreating(true)}>Crear miembro CEISH</button>}
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Filtrar por rol" className="flex flex-wrap gap-0.5 rounded-xl bg-black/7 p-[3px]">
            {ROLE_FILTERS.map(({ key, label }) => (
              <button key={label} type="button" aria-pressed={roleFilter === key} className={segmentedClass(roleFilter === key)}
                onClick={() => setRoleFilter(key)}>
                {label}
              </button>
            ))}
          </div>
          <label className="min-w-[220px] flex-1">
            <span className="sr-only">Buscar usuarios</span>
            <input className={cn(modalLayout.input, 'h-10 rounded-xl')} type="search" value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre, correo o código de investigación…" />
          </label>
          <label>
            <span className="sr-only">Estado de la hoja de vida</span>
            <select className={cn(modalLayout.input, 'h-10 w-auto rounded-xl')} value={cvFilter}
              onChange={event => setCvFilter(event.target.value)}>
              <option value="">Hoja de vida · Todas</option>
              <option value="empty">Sin registrar</option>
              <option value="draft">Incompleta</option>
              <option value="complete">Completa</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Estado de la cuenta</span>
            <select className={cn(modalLayout.input, 'h-10 w-auto rounded-xl')} value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
              <option value="">Todos los estados</option>
              <option value="active">Activas</option>
              <option value="inactive">Desactivadas</option>
            </select>
          </label>
        </div>

        {notice && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800" role="status">{notice}</p>}
        {loadError && (
          <div className={pageLayout.alertError} role="alert">
            <p>{loadError}</p>
            <button className={btnClass('outline', 'mt-2')} type="button"
              onClick={() => { setLoadError(''); setLoadAttempt((attempt) => attempt + 1); }}>Reintentar</button>
          </div>
        )}
        {!loadError && !visibleUsers && (
          <div role="status" className={pageLayout.loading}>Cargando usuarios…</div>
        )}
        {visibleUsers?.length === 0 && (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>{users?.length ? 'No hay usuarios con esos filtros' : 'Todavía no hay cuentas registradas'}</p>
          </div>
        )}
        {visibleUsers && visibleUsers.length > 0 && selected && (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[740px] border-separate border-spacing-0 text-left">
                <thead>
                  <tr className="text-xs font-medium text-slate-600 [&>th]:border-b [&>th]:border-slate-200 [&>th]:bg-slate-50/60 [&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
                    <th scope="col" className="w-[29%]">Usuario</th>
                    <th scope="col" className="w-[17%]">Rol</th>
                    <th scope="col" className="w-[17%]">Hoja de vida</th>
                    <th scope="col" className="w-[21%]">Investigaciones</th>
                    <th scope="col" className="w-[16%]">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleUsers.map((user) => {
                    const isSelected = user.id === selected.id;
                    return (
                      <tr key={user.id} className={cn(
                        '[&>td]:border-b [&>td]:border-slate-100 [&>td]:px-4 [&>td]:py-3 last:[&>td]:border-b-0',
                        isSelected ? '[&>td]:bg-[#fff7f7] [&>td:first-child]:shadow-[inset_3px_0_0_#ef3e3a]' : 'hover:[&>td]:bg-slate-50',
                      )}>
                        <td>
                          <button type="button" aria-pressed={isSelected} onClick={() => { setSelectedId(user.id); setNotice(''); }}
                            className="flex w-full items-center gap-3 rounded-md text-left text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover">
                            <span aria-hidden="true" className={cn('flex size-8.5 shrink-0 items-center justify-center rounded-full text-xs font-semibold', roleTone(user.role))}>
                              {initials(user.name)}
                            </span>
                            <span className="flex min-w-0 flex-col">
                              <span className="wrap-anywhere text-[13px] font-semibold">{user.name}</span>
                              <span className="wrap-anywhere text-xs text-slate-600">{user.email}</span>
                            </span>
                          </button>
                        </td>
                        <td className="text-xs text-slate-700">{roleLabel(user.role)}</td>
                        <td><CurriculumStatusBadge status={user.curriculum_status} /></td>
                        <td>
                          <span className="flex flex-wrap items-center gap-1">
                            {user.research.slice(0, 2).map((item) => (
                              <span key={item.id} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700">{item.research_code}</span>
                            ))}
                            <span className="text-[11px] text-slate-600">
                              {user.research.length > 2 ? `+${user.research.length - 2} más` : user.research.length === 0 ? 'Ninguna' : ''}
                            </span>
                          </span>
                        </td>
                        <td><StatusBadge active={user.is_active} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <UserDetail key={selected.id} user={selected} users={users ?? []} self={currentUser?.id === selected.id} onChanged={handleChanged} onLinksChanged={async (message) => { setUsers(await adminUsersService.list()); setNotice(message); }} />
          </div>
        )}
      </div>
    </div>
  );
}
