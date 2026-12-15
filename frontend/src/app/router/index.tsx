import { CurriculumPage } from '../../features/profile/CurriculumPage';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuthStore } from '../../store/authStore';
import AuthLayout from '../../features/auth/AuthLayout';
import { LoginPage } from '../../features/auth/LoginPage';
import { RegistrationPage } from '../../features/auth/RegistrationPage';
import { AppShell } from '../../shared/components/AppShell';
import { ConsentDashboard } from '../../features/representative/ConsentDashboard';
import type { UserRole } from '../../shared/types/platform.types';
import { SubmissionPage } from '../../features/student/SubmissionPage';
import { EvaluatorDashboard } from '../../features/evaluator/EvaluatorDashboard';
import { ReviewPage } from '../../features/evaluator/components/ReviewPage';
import { AdminDashboard } from '../../features/admin/AdminDashboard';
import { RegistrationRequestsPanel } from '../../features/admin/components/RegistrationRequestsPanel';
import { UserManagementPanel } from '../../features/admin/components/UserManagementPanel';
import { ResearchManagementPanel } from '../../features/admin/components/ResearchManagementPanel';
import { ResearchDetailPage } from '../../features/admin/components/ResearchDetailPage';
import { StratificationDashboard } from '../../features/evaluator/StratificationDashboard';
import { QualificationDashboard } from '../../features/evaluator/QualificationDashboard';
import { QuestionnairePage } from '../../shared/components/QuestionnairePage';

function RootRedirect() {
  const currentUser = useAuthStore((s) => s.currentUser);
  const isRestored = useAuthStore((s) => s.isRestored);
  if (!isRestored) return null;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (currentUser.role === 'representative') return <Navigate to="/representante" replace />;
  if (currentUser.role === 'student') return <Navigate to="/investigador" replace />;
  if (currentUser.role === 'evaluator') return <Navigate to="/evaluador/estratificacion" replace />;
  return <Navigate to="/admin" replace />;
}

function RequireRole({ role, children }: { role: UserRole; children: ReactNode }) {
  const currentUser = useAuthStore((s) => s.currentUser);
  const isRestored = useAuthStore((s) => s.isRestored);
  if (!isRestored) return null;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (currentUser.role !== role) return <RootRedirect />;
  return children;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Auth */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registro" element={<RegistrationPage />} />
        </Route>

        {/* Full-screen evaluation route */}
        <Route path="/evaluador/revision/:submissionId" element={<RequireRole role="evaluator"><ReviewPage /></RequireRole>} />

        {/* Dashboard routes wrapped in AppShell */}
        <Route element={<AppShell />}>
          <Route path="/representante" element={<RequireRole role="representative"><ConsentDashboard /></RequireRole>} />
          <Route path="/investigador/hoja-de-vida" element={<RequireRole role="student"><CurriculumPage /></RequireRole>} />
          <Route path="/evaluador/hoja-de-vida" element={<RequireRole role="evaluator"><CurriculumPage /></RequireRole>} />
          <Route path="/investigador" element={<RequireRole role="student"><SubmissionPage /></RequireRole>} />
          <Route path="/evaluador" element={<RequireRole role="evaluator"><EvaluatorDashboard /></RequireRole>} />
          <Route path="/evaluador/estratificacion" element={<RequireRole role="evaluator"><StratificationDashboard /></RequireRole>} />
          <Route path="/evaluador/estratificacion/:submissionId/cuestionario" element={<RequireRole role="evaluator"><QuestionnairePage /></RequireRole>} />
          <Route path="/evaluador/calificacion" element={<RequireRole role="evaluator"><QualificationDashboard /></RequireRole>} />
          <Route path="/evaluador/calificacion/:submissionId/cuestionario" element={<RequireRole role="evaluator"><QuestionnairePage /></RequireRole>} />
          <Route path="/admin" element={<RequireRole role="admin"><AdminDashboard /></RequireRole>} />
          <Route path="/admin/solicitudes" element={<RequireRole role="admin"><RegistrationRequestsPanel /></RequireRole>} />
          <Route path="/admin/usuarios" element={<RequireRole role="admin"><UserManagementPanel /></RequireRole>} />
          <Route path="/admin/investigaciones" element={<RequireRole role="admin"><ResearchManagementPanel /></RequireRole>} />
          <Route path="/admin/investigaciones/:submissionId" element={<RequireRole role="admin"><ResearchDetailPage /></RequireRole>} />
          <Route path="/admin/investigaciones/:submissionId/cuestionario" element={<RequireRole role="admin"><QuestionnairePage /></RequireRole>} />
        </Route>

        {/* Root redirect */}
        <Route path="/estudiante" element={<Navigate to="/investigador" replace />} />
        <Route path="/" element={<RootRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}
