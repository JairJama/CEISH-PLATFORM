import type { Criterion } from '../../features/evaluation/types/evaluation.types';

export type UserRole = 'student' | 'evaluator' | 'representative' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export type SubmissionStatus = 'pending' | 'under-review' | 'reviewed';
export type ResearchType = 'general';
export type ClassificationStatus =
  | 'awaiting-consent'
  | 'awaiting-assignment'
  | 'awaiting-first'
  | 'classified'
  | 'cancelled';
export type RiskLevel = 'no-risk' | 'minimal-risk' | 'greater-than-minimal';
export type QualificationStatus =
  | 'pending-review'
  | 'corrections-required'
  | 'resubmitted'
  | 'approved'
  | 'cancelled'
  | 'expired';

export interface ResearchDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface ConsentVersion {
  id: string;
  version: number;
  documentName: string;
  decision: 'approved' | 'corrections-required' | null;
  observations: string | null;
  decidedAt: string | null;
}

export interface StudentSubmission {
  consent?: ConsentVersion | null;
  id: string;
  studentId: string;
  leaderName: string;
  researchCode: string;
  researchType: ResearchType;
  title: string;
  documentName: string;
  documents: ResearchDocument[];
  /** Investigadores vinculados (cuenta registrada), además del líder. */
  collaborators: Array<{ cedula: string; name: string | null }>;
  annex11Status?: string;
  /** Anexo 11 (carta de exención, sin riesgo) o 13 (aprobación definitiva, con riesgo). */
  approvalAnnexNumber: 11 | 13;
  approvalAnnexId?: string;
  approvalAnnexStatus?: string;
  /** Anexo 13 que comunica la anulación del caso (por decisión o por vencimiento). */
  closureAnnexId?: string;
  closureAnnexDecision?: string;
  comment: string;
  status: SubmissionStatus;
  submittedAt: string;
  reviewedAt?: string;
  grade?: number;
  finalComment?: string; // shown anonymously to student
  classificationStatus: ClassificationStatus;
  riskLevel?: RiskLevel;
  classifiedAt?: string;
  qualificationId?: string;
  qualificationStatus?: QualificationStatus;
  qualificationCycle?: number;
  qualificationObservations?: string;
  correctionDueAt?: string;
}

export type StageStatus = 'pending' | 'in-progress' | 'completed';

export interface ReviewStage {
  id: string;
  name: string;
  order: number;
  criteria: Criterion[];
  status: StageStatus;
}

export interface Review {
  id: string;
  submissionId: string;
  evaluatorId: string;
  studentId: string;
  stages: ReviewStage[];
  currentStageIndex: number;
  finalComment?: string;
  completedAt?: string;
  grade?: number;
}

export interface Assignment {
  id: string;
  evaluatorId: string;
  studentId: string;
  createdAt: string;
}
