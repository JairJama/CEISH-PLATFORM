import { useEffect, useRef, useState, type FormEvent } from 'react';
import { adminUsersService, type ManagedUser, type UserEdits } from '../../../services/adminUsersService';
import type { ResearcherType } from '../../../services/authService';
import { badgeClass, btnClass, modalLayout, pageLayout } from '../../../shared/components/common/ui';
import type { UserRole } from '../../../shared/types/platform.types';
import { useAuthStore } from '../../../store/authStore';

const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Investigador',
  evaluator: 'Miembro CEISH',
  admin: 'Administrador',
};
const ROLES = Object.keys(ROLE_LABELS) as UserRole[];

function isRole(value: string): value is UserRole {
  return ROLES.some((role) => role === value);
}

function AccountEditor({ user, onSave, onClose, saving, self }: {
  user: ManagedUser;
  onSave: (edits: UserEdits) => void;
  onClose: () => void;
  saving: boolean;
  self: boolean;
}) {
  const [role, setRole] = useState<UserRole | ''>(isRole(user.role) ? user.role : '');
  const [researcherType, setResearcherType] = useState(user.researcher_type ?? 'internal');
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => nameInput.current?.focus(), []);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const email = String(form.get('email')).trim().toLowerCase();
    const affiliation = researcherType === 'external' ? String(form.get('affiliation')).trim() : '';
    const edits: UserEdits = {};
    if (name !== user.name) edits.name = name;
    if (email !== user.email) edits.email = email;
    if (role && role !== user.role) edits.role = role;
    if (role === 'student' && (edits.role || researcherType !== (user.researcher_type ?? 'internal') ||
      affiliation !== (user.affiliation ?? ''))) {
      edits.researcherType = researcherType;
      edits.affiliation = affiliation;
    }
    if (Object.keys(edits).length) onSave(edits);
    else onClose();
  };

  return (
    <form onSubmit={submit} aria-label={`Editar a ${user.name}`}>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={saving}>
        <label className={modalLayout.field}>
          <span className={modalLayout.label}>Nombre</span>
          <input className={modalLayout.input} ref={nameInput} name="name" defaultValue={user.name} required minLength={2} maxLength={120} />
        </label>
        <label className={modalLayout.field}>
          <span className={modalLayout.label}>Correo de acceso</span>
          <input className={modalLayout.input} name="email" type="email" defaultValue={user.email} required maxLength={255}
            aria-describedby={self ? 'own-email-help' : undefined} />
          {self && <span id="own-email-help" className="text-xs text-slate-600">Si cambias tu correo, tendrás que volver a iniciar sesión.</span>}
        </label>
        <label className={modalLayout.field}>
          <span id="account-role-label" className={modalLayout.label}>Rol</span>
          <select className={modalLayout.input} aria-labelledby="account-role-label" value={role} disabled={self}
            onChange={(event) => setRole(event.target.value as UserRole)}>
            {!role && <option value="">Selecciona un rol</option>}
            {ROLES.map((item) => <option key={item} value={item}>{ROLE_LABELS[item]}</option>)}
          </select>
        </label>
        {role === 'student' && (
          <label className={modalLayout.field}>
            <span id="researcher-type-label" className={modalLayout.label}>Tipo de investigador</span>
            <select className={modalLayout.input} aria-labelledby="researcher-type-label" value={researcherType}
              onChange={(event) => setResearcherType(event.target.value as ResearcherType)}>
              <option value="internal">Interno</option>
              <option value="external">Externo</option>
            </select>
          </label>
        )}
        {role === 'student' && researcherType === 'external' && (
          <label className={`${modalLayout.field} sm:col-span-2`}>
            <span className={modalLayout.label}>Afiliación</span>
            <input className={modalLayout.input} name="affiliation" defaultValue={user.affiliation}
              required maxLength={180} />
          </label>
        )}
      </fieldset>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button className={btnClass()} type="button" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className={btnClass('primary')} type="submit" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

export function UserManagementPanel() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [action, setAction] = useState<{ id: string; mode: 'edit' | 'status' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const actionTrigger = useRef<HTMLButtonElement>(null);
  const confirmationCancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let disposed = false;
    void adminUsersService.list()
      .then((accounts) => { if (!disposed) setUsers(accounts); })
      .catch((cause: Error) => { if (!disposed) setLoadError(cause.message); });
    return () => { disposed = true; };
  }, [loadAttempt]);

  useEffect(() => {
    if (action?.mode === 'status') confirmationCancel.current?.focus();
  }, [action]);

  const matches = (user: ManagedUser) =>
    (!roleFilter || user.role === roleFilter) &&
    (!statusFilter || user.status === (statusFilter === 'active' ? 'active' : 'deleted')) &&
    `${user.name} ${user.email}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'));
  const visibleUsers = users?.filter(matches);

  const resetAction = () => {
    setError('');
    setAction(null);
  };

  const closeAction = () => {
    resetAction();
    // Move focus back after React removes the expanded controls.
    requestAnimationFrame(() => actionTrigger.current?.focus());
  };

  const openAction = (id: string, mode: 'edit' | 'status', trigger: HTMLButtonElement) => {
    actionTrigger.current = trigger;
    setError('');
    setNotice('');
    setAction({ id, mode });
  };

  const runAction = async (request: () => Promise<ManagedUser>, message: string) => {
    setError('');
    setSaving(true);
    try {
      const updated = await request();
      setUsers((accounts) => accounts?.map((item) => item.id === updated.id ? updated : item)
        .sort((first, second) => first.name.localeCompare(second.name, 'es')) ?? null);
      setNotice(message);
      closeAction();
      if (currentUser?.id === updated.id) {
        const auth = useAuthStore.getState();
        if (auth.currentUser?.id !== updated.id) return;
        if (currentUser.email !== updated.email) auth.logout();
        else auth.setUser({ ...currentUser, name: updated.name });
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <h1 className={pageLayout.title}>Usuarios</h1>
          <p className={pageLayout.subtitle}>Edita los datos, los roles y el acceso de las cuentas de la plataforma.</p>
        </div>
      </div>
      <div className={pageLayout.body}>
        <div className="grid items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className={modalLayout.field}>
            <span className={modalLayout.label}>Buscar usuarios</span>
            <input className={modalLayout.input} type="search" value={search}
              onChange={(event) => { resetAction(); setSearch(event.target.value); }}
              placeholder="Nombre o correo" disabled={saving} />
          </label>
          <label className={modalLayout.field}>
            <span id="role-filter-label" className={modalLayout.label}>Rol</span>
            <select className={modalLayout.input} aria-labelledby="role-filter-label" value={roleFilter}
              onChange={(event) => { resetAction(); setRoleFilter(event.target.value); }} disabled={saving}>
              <option value="">Todos los roles</option>
              {ROLES.map((item) => <option key={item} value={item}>{ROLE_LABELS[item]}</option>)}
            </select>
          </label>
          <label className={modalLayout.field}>
            <span id="status-filter-label" className={modalLayout.label}>Estado</span>
            <select className={modalLayout.input} aria-labelledby="status-filter-label" value={statusFilter}
              onChange={(event) => { resetAction(); setStatusFilter(event.target.value); }} disabled={saving}>
              <option value="">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="inactive">Eliminados</option>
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
          <div role="status" className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-sm text-slate-600">Cargando usuarios…</div>
        )}
        {visibleUsers?.length === 0 && (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>{users?.length ? 'No hay usuarios con esos filtros' : 'Todavía no hay cuentas registradas'}</p>
          </div>
        )}
        {visibleUsers && visibleUsers.length > 0 && (
          <ul className="overflow-hidden divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white" aria-label="Cuentas de usuario">
            {visibleUsers.map((user) => {
              const self = currentUser?.id === user.id;
              const expanded = action?.id === user.id ? action.mode : null;
              return (
                <li key={user.id}>
                  <div className="grid gap-x-3 gap-y-2.5 px-4 py-3.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 wrap-break-word">{user.name}{self && <span className="ml-2 text-xs font-normal text-slate-500">(Tú)</span>}</h2>
                      <p className="text-[13px] text-slate-600 wrap-break-word">{user.email}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-700">
                      <span className="inline-block w-[104px] shrink-0">{isRole(user.role) ? ROLE_LABELS[user.role] : user.role}</span>
                      <span className={badgeClass(user.status === 'active' ? 'success' : 'neutral')}>{user.status === 'active' ? 'Activo' : 'Eliminado'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      <button className={btnClass()} type="button" aria-expanded={expanded === 'edit'}
                        aria-label={`Editar a ${user.name}`} disabled={saving}
                        onClick={(event) => openAction(user.id, 'edit', event.currentTarget)}>Editar</button>
                      {!self && <button className={btnClass(user.is_active ? 'dangerOutline' : 'outline')} type="button"
                        aria-expanded={expanded === 'status'} aria-label={`${user.is_active ? 'Eliminar a' : 'Reactivar a'} ${user.name}`}
                        disabled={saving} onClick={(event) => openAction(user.id, 'status', event.currentTarget)}>
                        {user.is_active ? 'Eliminar' : 'Reactivar'}
                      </button>}
                    </div>
                  </div>
                  {expanded && (
                    <div className="border-t border-slate-200 bg-slate-50 px-4 py-4">
                      {error && <p className={`${pageLayout.alertError} mb-3`} role="alert">{error}</p>}
                      {expanded === 'edit' ? (
                        <AccountEditor user={user} self={self} saving={saving} onClose={closeAction}
                          onSave={(edits) => void runAction(() => adminUsersService.update(user.id, edits), 'Cambios guardados.')} />
                      ) : (
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">{user.is_active ? 'Eliminar cuenta' : 'Reactivar cuenta'}</h3>
                          <p className="mt-1 text-[13px] text-slate-600">
                            {user.is_active
                              ? `${user.name} perderá el acceso y se cerrarán sus sesiones. Se conservará el historial de la cuenta.`
                              : `${user.name} podrá volver a iniciar sesión con su rol actual.`}
                          </p>
                          <div className="mt-3 flex flex-wrap justify-end gap-2">
                            <button className={btnClass()} type="button" ref={confirmationCancel} onClick={closeAction} disabled={saving}>Cancelar</button>
                            <button className={btnClass(user.is_active ? 'dangerOutline' : 'primary')} type="button" disabled={saving}
                              onClick={() => void (user.is_active
                                ? runAction(() => adminUsersService.deactivate(user.id), 'Cuenta eliminada.')
                                : runAction(() => adminUsersService.reactivate(user.id), 'Cuenta reactivada.'))}>
                              {saving ? 'Procesando…' : user.is_active ? 'Confirmar eliminación' : 'Confirmar reactivación'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
