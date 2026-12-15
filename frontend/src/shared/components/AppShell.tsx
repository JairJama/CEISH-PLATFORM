import { useLoadCurriculum } from '../../features/profile/useCurriculum';
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { logout as logoutSession } from '../../services/authService';
import { useAuthStore } from '../../store/authStore';
import { cn } from '../../utils/cn';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const STUDENT_NAV: NavItem[] = [
  {
    to: '/investigador',
    label: 'Investigaciones',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d="M4 2h10a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V4a2 2 0 012-2z" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6 7h6M6 10h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
];

const EVALUATOR_NAV: NavItem[] = [
  {
    to: '/evaluador/estratificacion',
    label: 'Estratificación',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d="M9 2l6 3v4c0 3.7-2.5 6-6 7-3.5-1-6-3.3-6-7V5l6-3z" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6.5 9l1.6 1.6 3.4-3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    to: '/evaluador/calificacion',
    label: 'Calificación',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d="M4 2h10v14H4V2z" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6.5 6h5M6.5 9h5M6.5 12h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/evaluador',
    label: 'Investigadores',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <circle cx="9" cy="6" r="3" stroke="currentColor" strokeWidth="1.5" />
        <path d="M3 15c0-3.314 2.686-6 6-6s6 2.686 6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
];

const ADMIN_NAV: NavItem[] = [
  {
    to: '/admin',
    label: 'Panel de control',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <rect x="2" y="2" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="10" y="2" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="2" y="10" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <rect x="10" y="10" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    to: '/admin/solicitudes',
    label: 'Solicitudes de registro',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <path d="M4 2h7l3 3v11H4V2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M11 2v3h3M6.5 9h5M6.5 12h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/usuarios',
    label: 'Usuarios',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="7" cy="5.5" r="2.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2 15v-1a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1M12 3.2a2.5 2.5 0 0 1 0 4.6M13.5 10.4A4 4 0 0 1 16 14v1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/investigaciones',
    label: 'Investigaciones',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
        <rect x="3" y="2" width="12" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6 6h6M6 9h6M6 12h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
];

const REPRESENTATIVE_NAV: NavItem[] = [
  { to: '/representante', label: 'Consentimientos', icon: STUDENT_NAV[0].icon },
];

const curriculumNav = (prefix: string): NavItem => ({
  to: prefix + '/hoja-de-vida',
  label: 'Hoja de vida',
  icon: (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="2" y="3" width="16" height="14" rx="2" />
      <circle cx="7" cy="8" r="1.8" />
      <path d="M4 14a3 3 0 0 1 6 0M12 8h4m-4 4h4" />
    </svg>
  ),
});

const ROLE_NAV = {
  representative: REPRESENTATIVE_NAV,
  student: [...STUDENT_NAV, curriculumNav('/investigador')],
  evaluator: [...EVALUATOR_NAV, curriculumNav('/evaluador')],
  admin: ADMIN_NAV,
};
const ROLE_LABEL = { representative: 'Representante de la comunidad', student: 'Investigador', evaluator: 'Miembro CEISH', admin: 'Administrador' };

export function AppShell() {
  const { currentUser, isRestored, logout } = useAuthStore();
  const curriculum = useLoadCurriculum(
    currentUser?.role === 'student' || currentUser?.role === 'evaluator' ? currentUser.id : undefined,
  );
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logoutSession();
    logout();
    navigate('/login', { replace: true });
  };

  if (!isRestored) return null;
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }

  const navItems = ROLE_NAV[currentUser.role];
  const activeItem = [...navItems]
    .reverse()
    .find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))
    ?? navItems[0];
  const onQuestionnaire = location.pathname.includes('/cuestionario');

  return (
    <div className="flex flex-col md:flex-row h-[100dvh] overflow-hidden bg-white text-slate-900">
      <aside className="grain w-full md:w-[252px] shrink-0 border-b md:border-b-0 md:border-r border-black/10 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between md:justify-start gap-2.5 px-4 py-3 md:min-h-[88px] md:px-6 md:py-6">
          <div className="flex items-center gap-3">
            <svg
              className="text-[#ef3e3a] shrink-0"
              width="34"
              height="34"
              viewBox="0 0 34 34"
              fill="none"
              aria-hidden="true"
            >
              <rect width="34" height="34" rx="10" fill="currentColor" />
              <path d="M17 7.5l8 3.8v5.1c0 5.1-3.4 8.6-8 10.1-4.6-1.5-8-5-8-10.1v-5.1l8-3.8z" stroke="white" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M13.4 17l2.3 2.3 4.9-5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="flex flex-col">
              <span className="text-slate-900 text-[16px] font-semibold tracking-[-0.01em] leading-none">CEISH</span>
              <span className="mt-1.5 text-slate-500 text-[11px] font-normal leading-none">Platform</span>
            </span>
          </div>

          <button
            className="md:hidden flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            onClick={handleLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            type="button"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M10 2h2a2 2 0 012 2v8a2 2 0 01-2 2h-2M7 11l3-3-3-3M10 8H4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <div className="hidden md:block mx-6 mb-6">
          <small className="block text-slate-500 text-[11px] leading-snug">Espacio de trabajo</small>
          <strong className="block mt-0.5 text-slate-900 text-[13px] font-medium leading-snug truncate">
            {ROLE_LABEL[currentUser.role]}
          </strong>
        </div>

        <nav className="flex-1 flex flex-row md:flex-col gap-1 px-3 pb-2.5 md:px-4 md:pb-4 overflow-x-auto md:overflow-x-visible md:overflow-y-auto">
          <p className="hidden md:block mx-3 mb-2 text-slate-500 text-[11px] font-normal">
            Menú principal
          </p>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/admin' || item.to === '/evaluador' || item.to === '/investigador'}
              className={({ isActive }) =>
                cn(
                  'shrink-0 flex items-center gap-2.5 md:gap-3 min-h-[38px] md:min-h-[40px] px-3 py-2 rounded-lg text-[13px] font-medium no-underline transition-colors duration-150',
                  isActive
                    ? 'bg-black/7 text-slate-900 [&_svg]:text-[#ef3e3a]'
                    : 'text-slate-600 hover:bg-black/5 hover:text-slate-900',
                )
              }
            >
              {item.icon}
              <span>{item.label}</span>
              {item.to.endsWith('/hoja-de-vida') && curriculum.profile && curriculum.profile.status !== 'complete' && (
                <span className="ml-auto size-2 rounded-full bg-[#ef3e3a]" title="Hoja de vida pendiente">
                  <span className="sr-only">Pendiente</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2.5 mx-4 py-4 px-2 border-t border-black/10">
          <div className="w-[30px] h-[30px] rounded-full bg-black/7 text-slate-800 flex items-center justify-center text-[12px] font-medium shrink-0">
            {currentUser.name.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[12px] font-semibold text-slate-900 truncate">{currentUser.name}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{ROLE_LABEL[currentUser.role]}</p>
          </div>
          <button
            className="flex items-center justify-center w-7 h-7 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors shrink-0"
            onClick={handleLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            type="button"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M10 2h2a2 2 0 012 2v8a2 2 0 01-2 2h-2M7 11l3-3-3-3M10 8H4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </aside>

      <section className="flex flex-1 min-w-0 flex-col overflow-hidden">
        <header className="flex items-center justify-between h-[49px] px-4 sm:px-6 lg:px-[39px] bg-white/90 backdrop-blur border-b border-black/10 shrink-0">
          <div className="flex items-center gap-3 text-slate-500 text-[12px]">
            {onQuestionnaire ? (
              <>
                <span className="text-slate-600">{activeItem.label}</span>
                <b className="text-slate-300 text-[17px] font-normal">›</b>
                <strong className="text-slate-800 font-semibold">Cuestionario</strong>
              </>
            ) : (
              <strong className="text-slate-800 font-semibold">{activeItem.label}</strong>
            )}
          </div>
          <div className="flex items-center">
            <span className="grid w-[29px] h-[29px] place-items-center rounded-full bg-black/7 text-slate-800 text-[11px] font-medium">
              {currentUser.name.charAt(0)}
            </span>
          </div>
        </header>
        <main key={location.pathname} className="grain relative flex-1 min-w-0 min-h-0 overflow-y-auto animate-fade">
          <Outlet context={curriculum} />
        </main>
      </section>
    </div>
  );
}
