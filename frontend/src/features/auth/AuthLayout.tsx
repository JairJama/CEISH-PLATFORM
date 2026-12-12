import { useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import TechMountains from './TechMountains';

const Brand = ({ compact = false }: { compact?: boolean }) => (
  <div className="flex items-center gap-3 text-[#ef3e3a]">
    <svg width={compact ? 34 : 46} height={compact ? 34 : 46} viewBox="0 0 46 46" fill="none" aria-hidden="true">
      <rect width="46" height="46" rx="13" fill="currentColor" />
      <path d="M23 10l10 4.7V21c0 6.3-4.2 10.5-10 12.4C17.2 31.5 13 27.3 13 21v-6.3L23 10z" stroke="white" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M18.5 22.5l3 3 6.2-6.4" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className="grid gap-1">
      <strong className="text-slate-900 text-[18px] font-semibold tracking-[-0.01em] leading-none">CEISH</strong>
      <small className="text-slate-500 text-[12px] font-normal leading-none">Platform</small>
    </span>
  </div>
);

/**
 * Layout de las rutas públicas: el panel institucional se monta una sola vez y solo
 * cambia (con animación) el formulario de la derecha al alternar login/registro.
 */
const AuthLayout = () => {
  const { pathname } = useLocation();
  const wide = pathname.startsWith('/registro');
  const introRef = useRef<HTMLDivElement>(null);
  return (
  <main className="grid min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden grid-cols-1 lg:grid-cols-[minmax(360px,46%)_1fr] bg-white text-slate-900">
    <section
      className="grain hidden lg:flex relative lg:h-[100dvh] flex-col overflow-hidden py-12 px-[clamp(38px,6vw,96px)] border-r border-black/10"
      aria-label="Información institucional"
    >
      <TechMountains className="absolute inset-0" clearanceRef={introRef} />
      <div className="relative flex items-center justify-between gap-6">
        <Brand />
        <div className="flex items-center gap-2.5 text-slate-500 text-[12px]">
          <b className="grid w-7 h-7 place-items-center border border-black/18 rounded-full text-slate-800 font-medium">
            ✓
          </b>
          <span>
            <strong className="block text-slate-800 text-[12px] font-medium">Acceso seguro</strong>
            Datos institucionales protegidos
          </span>
        </div>
      </div>
      {/* El padding inferior reserva el "suelo" donde viven las montañas: el texto se centra arriba de él. */}
      <div ref={introRef} className="relative max-w-[530px] my-auto pb-[clamp(72px,20vh,200px)]">
        <p className="rise mb-5 text-slate-500 text-[13px]">
          Comité de Ética de Investigación en Seres Humanos
        </p>
        <h1 className="rise [--i:1] max-w-[490px] m-0 text-slate-900 text-[clamp(36px,4.1vw,56px)] font-semibold tracking-[-0.045em] leading-[1.03]">
          La investigación ética empieza aquí.
        </h1>
        <span className="rise [--i:2] block max-w-[440px] mt-5 text-slate-600 text-[16px] leading-[1.6]">
          Gestiona tus investigaciones y acompaña cada proceso de revisión de forma segura, trazable y transparente.
        </span>
      </div>
    </section>

    <section className="flex min-w-0 min-h-[100dvh] lg:h-[100dvh] flex-col items-center lg:overflow-y-auto px-5 py-7 sm:p-10 bg-white">
      <div className="my-auto flex w-full flex-col items-center">
        <div className="lg:hidden mb-7">
          <Brand compact />
        </div>
        <div key={pathname} className={`animate-rise w-full ${wide ? 'max-w-[560px]' : 'max-w-[420px]'}`}>
          <Outlet />
        </div>
        <footer className="mt-8 text-slate-500 text-[12px]">© 2026 Uleam · Plataforma CEISH</footer>
      </div>
    </section>
  </main>
  );
};

export default AuthLayout;
