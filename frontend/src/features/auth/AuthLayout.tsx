import type { ReactNode } from 'react';

interface AuthLayoutProps {
  children: ReactNode;
}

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

const AuthLayout = ({ children }: AuthLayoutProps) => (
  <main className="grid h-[100dvh] overflow-y-auto grid-cols-1 lg:grid-cols-[minmax(360px,46%)_1fr] bg-white text-slate-900">
    <section
      className="grain hidden lg:flex relative min-h-[100dvh] flex-col justify-between overflow-hidden py-12 px-[clamp(38px,6vw,96px)] border-r border-black/10"
      aria-label="Información institucional"
    >
      <Brand />
      <div className="max-w-[530px] my-auto">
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
      <div className="flex items-center gap-2.5 text-slate-500 text-[12px]">
        <b className="grid w-7 h-7 place-items-center border border-black/18 rounded-full text-slate-800 font-medium">
          ✓
        </b>
        <span>
          <strong className="block text-slate-800 text-[12px] font-medium">Acceso seguro</strong>
          Datos institucionales protegidos
        </span>
      </div>
    </section>

    <section className="flex min-w-0 min-h-[100dvh] flex-col items-center justify-center px-5 py-7 sm:p-10 bg-white">
      <div className="lg:hidden mb-7">
        <Brand compact />
      </div>
      <div className="animate-rise w-full max-w-[420px]">{children}</div>
      <footer className="mt-8 text-slate-500 text-[12px]">© 2026 Uleam · Plataforma CEISH</footer>
    </section>
  </main>
);

export default AuthLayout;
