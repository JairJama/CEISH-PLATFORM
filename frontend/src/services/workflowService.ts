import { apiGet, apiRequest } from './http';
import { storageService } from './storage';
import type { Annex12ChecklistItem } from '../shared/annex12';

export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type ResearcherType = 'internal' | 'external';
export type RiskLevel = 'no-risk' | 'minimal-risk' | 'greater-than-minimal';

export interface WorkflowDocument {
  id: string;
  document_name: string;
  mime_type: string;
  size_bytes: number | string;
  uploaded_at: string;
}

export interface NoRiskCriterion {
  indicator: string;
  answer: 'yes' | 'no';
  observations: string;
}

export interface Annex27Payload {
  riskCategory: RiskLevel;
  criteria: NoRiskCriterion[];
}

// Lo que queda guardado en el Anexo 27: lo que envía el evaluador más los
// datos que el backend completa automáticamente (cuestionario/usuario).
export interface Annex27StoredData extends Annex27Payload {
  researchType?: string;
  location?: string;
  responsibleInstitutions?: string;
  principalInvestigatorId?: string;
  finalRiskLevel?: string;
}

export const RISK_CATEGORY_LABELS: Record<RiskLevel, string> = {
  'no-risk': 'Investigación sin riesgo',
  'minimal-risk': 'Investigación con riesgo mínimo',
  'greater-than-minimal': 'Investigación con riesgo mayor al mínimo',
};

// Mismos textos (fragmentos únicos) que RISK_CATEGORY_TEMPLATE_INDICATORS en
// backend/src/common/annexes/annex-document.service.ts — el orden importa,
// ya que el backend empareja cada criterio con su fila del Word por posición.
export const RISK_CATEGORY_INDICATORS: Record<RiskLevel, string[]> = {
  'no-risk': [
    'No se realiza sobre seres humanos, sus datos o muestras biológicas.',
    'Utiliza únicamente datos abiertos o públicos.',
    'Analiza datos consolidados o bases anonimizadas obtenidas de registros existentes.',
    'Revisa políticas públicas o reglamentación.',
    'Utiliza fuentes secundarias de literatura científica.',
    'Evalúa anónimamente sabor, calidad de alimentos o aceptación del consumidor.',
    'Evalúa anónimamente programas públicos o prácticas educativas.',
    'Recopila información anónima sin datos identificativos, sensibles ni población vulnerable.',
  ],
  'minimal-risk': [
    'Usa datos de salud o muestras biológicas anonimizadas que no permiten identificar a los titulares.',
    'Recopila información identificativa de seres humanos.',
    'Usa muestras biológicas anonimizadas almacenadas en colecciones o biobancos, con consentimiento amplio.',
    'Usa medicamentos de amplio margen terapéutico registrados por la ARCSA (incluye Ensayos Fase IV).',
    'Usa mediciones o procedimientos aprobados en la práctica habitual.',
    'Usa intervenciones ya probadas y eficaces.',
    'Interroga, observa o mide a los participantes en un tema no sensible, de forma anonimizada.',
  ],
  'greater-than-minimal': [
    'Usa información privada, datos personales, datos sensibles o muestras biológicas identificables, y/o población vulnerable.',
    'Es un estudio de farmacología clínica Fases I a III.',
    'Es un ensayo clínico con medicamentos, vacunas, dispositivos médicos, innovación quirúrgica o productos biológicos/naturales sujetos a registro sanitario.',
    'Es un estudio experimental con nuevos dispositivos o métodos diagnósticos/preventivos/quirúrgicos invasivos.',
    'Es un estudio psicológico que implica manipulación de la conducta.',
    'Es un estudio realizado por primera vez en seres humanos.',
    'Usa fármacos con margen de seguridad estrecho.',
    'Es un estudio con intervención social.',
    'Usa procedimientos invasivos fuera de la indicación o frecuencia estándar.',
    'Requiere el abandono o retiro de la medicación habitual.',
    'Es una investigación en situación de emergencia sanitaria.',
  ],
};

export interface RegistrationRequestItem {
  id: string;
  name: string;
  email: string;
  cedula: string | null;
  researcher_type: ResearcherType;
  affiliation: string;
  status: RegistrationStatus;
  created_at: string;
  reviewed_at: string | null;
}

/** Etapa que decide el servidor; el cliente solo dibuja la pantalla. */
export type StratificationStage =
  | 'cancelled'
  | 'conflict'
  | 'conflicted'
  | 'stratify'
  | 'done';

export interface Annex23HistoryItem {
  id: string;
  member_name: string;
  has_conflict: boolean;
  created_at: string;
}

export interface Annex27HistoryItem {
  id: string;
  status: string;
  risk_category: RiskLevel | null;
  created_at: string;
  completed_at: string | null;
}

export interface StratificationTask {
  id: string;
  submission_id: string;
  stratifier_id: string;
  risk_level: RiskLevel | null;
  assigned_at: string;
  decided_at: string | null;
  stage: StratificationStage;
  research_code: string;
  research_type: string;
  title: string;
  document_name: string;
  researcher_name: string;
  researcher_email: string;
  researcher_cedula: string | null;
  questionnaire: Record<string, string | string[]> | null;
  classification_status: string;
  final_risk_level: RiskLevel | null;
  proposed_risk_level: RiskLevel | null;
  documents: WorkflowDocument[];
  annex_11_id: string | null;
  annex_11_status: string | null;
  annex_11_data: Record<string, unknown> | null;
  annex_23_id: string | null;
  has_conflict: boolean | null;
  conflict_data: Record<string, unknown> | null;
  annex_23_history: Annex23HistoryItem[];
  annex_27_id: string | null;
  annex_27_status: string | null;
  annex_27_data: Partial<Annex27StoredData> | null;
  annex_27_history: Annex27HistoryItem[];
}

export type QualificationStatus =
  | 'pending-review'
  | 'corrections-required'
  | 'resubmitted'
  | 'approved'
  | 'cancelled'
  | 'expired';

export interface QualificationCycleItem {
  id: string;
  cycle_number: number;
  status: string;
  observations: string;
  correction_due_at: string | null;
  correction_document_name: string | null;
  correction_submitted_at: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface QualificationTask {
  id: string;
  submission_id: string;
  qualifier_id: string;
  qualifier_name: string;
  status: QualificationStatus;
  current_cycle: number;
  research_code: string;
  title: string;
  document_name: string;
  risk_level: RiskLevel | null;
  questionnaire: Record<string, string | string[]> | null;
  researcher_name: string;
  researcher_email: string;
  documents: WorkflowDocument[];
  cycle_id: string;
  cycle_status: string;
  observations: string;
  correction_due_at: string | null;
  correction_document_name: string | null;
  correction_submitted_at: string | null;
  updated_at: string;
  cycles: QualificationCycleItem[];
  annexes: QualificationAnnex[];
}

export interface QualificationAnnex {
  id: string;
  annexNumber: 11 | 12 | 13;
  cycleNumber: number | null;
  revisionNumber: number | null;
  decision: string | null;
  issuedBy: string | null;
  createdAt: string;
  documentName: string;
  documentReady: boolean;
}

export interface CommitteeResearch {
  id: string;
  researchCode: string;
  title: string;
  researcherId: string;
  researcherName: string;
  assignedAt: string | null;
  cycleNumber: number | null;
  qualificationStatus: QualificationStatus | null;
  correctionDueAt: string | null;
}

/** Etapa del trámite calculada en el servidor. */
export type ResearchStage = 'consent' | 'unassigned' | 'stratification' | 'evaluation' | 'approved' | 'cancelled' | 'expired';

export interface ResearchCycleSummary {
  number: number;
  status: string;
  correction_due_at: string | null;
  correction_submitted_at: string | null;
}

export interface CommitteeDistribution {
  consents: number;
  representatives: Array<{
    id: string;
    name: string;
    consentTasks: Array<{ id: string; researchCode: string; title: string }>;
  }>;
  members: Array<{
    id: string;
    name: string;
    email: string;
    committeeProfile: { membershipType: string } | null;
    committeeIdentity: { researcherUserId: string } | null;
    stratification: CommitteeResearch[];
    evaluation: CommitteeResearch[];
  }>;
  active: number;
  evaluating: number;
}

export interface AdminResearchItem {
  submission_id: string;
  stage: ResearchStage;
  representative_name: string | null;
  consent_versions: import('../shared/types/platform.types').ConsentVersion[];
  researcher_count: number;
  current_cycle: ResearchCycleSummary | null;
  research_code: string;
  title: string;
  document_name: string;
  submitted_at: string;
  researcher_name: string;
  researcher_email: string;
  researcher_cedula: string | null;
  questionnaire: Record<string, string | string[]> | null;
  classification_status: string;
  risk_level: RiskLevel | null;
  stratifier_id: string | null;
  stratifier_name: string | null;
  stratifier_email: string | null;
  stratification_decided_at: string | null;
  qualification_status: QualificationStatus | null;
  qualifier_id: string | null;
  qualifier_name: string | null;
  qualifier_email: string | null;
  annexes: Array<{
    id: string;
    annexNumber: 11 | 12 | 13 | 23 | 27;
    status?: string;
    cycleNumber?: number | null;
    revisionNumber?: number | null;
    decision?: string | null;
    issuedBy?: string | null;
    createdAt?: string;
    documentName: string;
    documentReady: boolean;
  }>;
}

export interface ResearchHistoryEvent {
  kind: 'registered' | 'assigned' | 'annex' | 'correction' | 'closed';
  title: string;
  description: string;
  occurredAt: string;
  annexId?: string;
  annexNumber?: number;
  documentName?: string;
  documentReady?: boolean;
  correctionId?: string;
}

export interface AdminResearchDetail {
  submission_id: string;
  research_code: string;
  title: string;
  submitted_at: string;
  questionnaire: Record<string, string | string[]> | null;
  classification_status: string;
  risk_level: RiskLevel | null;
  stage: ResearchStage;
  representative_name: string | null;
  consent_versions: import('../shared/types/platform.types').ConsentVersion[];
  researcher: { id: string; name: string; email: string; cedula: string | null };
  collaborators: Array<{ user_id: string | null; cedula: string; name: string | null; email: string | null }>;
  stratifier: { id: string; name: string; email: string; assigned_at: string; decided_at: string | null } | null;
  qualifier: { id: string; name: string; email: string; status: QualificationStatus } | null;
  current_cycle: ResearchCycleSummary | null;
  documents: Array<{ id: string; name: string; mime_type: string; size_bytes: number; uploaded_at: string }>;
  corrections: Array<{ id: string; cycle_number: number; name: string; submitted_at: string | null }>;
  history: ResearchHistoryEvent[];
}

async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const workflowService = {
  getRegistrationRequests(): Promise<RegistrationRequestItem[]> {
    return apiGet('/api/registration-requests');
  },

  getCommitteeDistribution(): Promise<CommitteeDistribution> {
    return apiGet('/api/admin/committee-distribution');
  },

  getAdminResearch(): Promise<AdminResearchItem[]> {
    return apiGet('/api/admin/research');
  },

  getAdminResearchDetail(submissionId: string): Promise<AdminResearchDetail> {
    return apiGet(`/api/admin/research/${submissionId}`);
  },

  reassignStratifier(submissionId: string, stratifierId: string): Promise<{ message: string }> {
    return apiPatch(`/api/admin/research/${submissionId}/reassign`, { stratifierId });
  },

  reassignQualifier(submissionId: string, qualifierId: string): Promise<{ message: string }> {
    return apiPatch(`/api/admin/research/${submissionId}/qualifier`, { qualifierId });
  },

  cancelResearch(submissionId: string): Promise<{ message: string }> {
    return apiPatch(`/api/admin/research/${submissionId}/cancel`, {});
  },

  reviewRegistration(id: string, decision: 'approved' | 'rejected'): Promise<RegistrationRequestItem> {
    return apiPatch(`/api/registration-requests/${id}`, { decision });
  },

  getStratificationTasks(): Promise<StratificationTask[]> {
    return apiGet('/api/stratifications');
  },

  declareConflict(
    id: string,
    declaration: { hasConflict: boolean },
  ): Promise<{ result: string; message: string }> {
    return apiPost(`/api/stratifications/${id}/conflict`, declaration);
  },

  getAnnexDocumentUrl(id: string): Promise<{ url: string; documentName: string }> {
    return apiGet(`/api/annexes/${id}/document`);
  },

  getAnnexDocumentRawUrl(id: string, download = false): string {
    return `/api/annexes/${id}/document/raw${download ? '?download=1' : ''}`;
  },

  saveStratificationDecision(
    id: string,
    annex27: Annex27Payload,
  ): Promise<{ result: string; message: string }> {
    return apiPatch(`/api/stratifications/${id}`, { annex27 });
  },

  getQualificationTasks(): Promise<QualificationTask[]> {
    return apiGet('/api/qualifications');
  },

  reviewQualification(
    id: string,
    decision: 'approved' | 'corrections-required' | 'cancelled',
    observations: string,
    checklist: Annex12ChecklistItem[],
  ): Promise<{ result: string; message: string }> {
    return apiPatch(`/api/qualifications/${id}/review`, { decision, observations, checklist });
  },

  async submitCorrection(id: string, file: File): Promise<{ message: string }> {
    const uploaded = await storageService.uploadDocument(file);
    return apiPost(`/api/qualifications/${id}/corrections`, {
      documentName: uploaded.documentName,
      documentPath: uploaded.documentPath,
    });
  },

  async getCorrectionDocumentUrl(cycleId: string): Promise<string> {
    const response = await apiGet<{ url: string }>(`/api/qualification-corrections/${cycleId}`);
    return response.url;
  },

  getCorrectionDocumentRawUrl(cycleId: string, download = false): string {
    return `/api/qualification-corrections/${cycleId}/raw${download ? '?download=1' : ''}`;
  },
};
