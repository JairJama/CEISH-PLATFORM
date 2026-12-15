import type { CurriculumStatus } from './curriculum';
import type { User } from '../shared/types/platform.types';
import type { ResearcherType } from './authService';
import type { ResearchStage } from './workflowService';
import { apiGet, apiRequest } from './http';

/** Papel de la cuenta dentro de una investigación. */
export type ResearchParticipation = 'representative' | 'principal' | 'collaborator' | 'stratifier' | 'evaluator';

export interface LinkedResearch {
  id: string;
  research_code: string;
  title: string;
  participation: ResearchParticipation;
  stage: ResearchStage;
}

export interface ManagedUser extends Omit<User, 'role'> {
  role: string;
  curriculum_status: CurriculumStatus | null;
  is_active: boolean;
  created_at: string;
  status: 'active' | 'deleted';
  researcher_type?: ResearcherType;
  affiliation?: string;
  committee_profile?: { membershipType: 'permanent' | 'temporary'; affiliation: string; expectedEndDate: string | null } | null;
  cedula?: string | null;
  linked_account?: { id: string; name: string; email: string } | null;
  research: LinkedResearch[];
}

const path = '/api/admin/users';

export const adminUsersService = {
  createCommitteeMember: (data: { role: 'representative' | 'evaluator'; name: string; email: string; password: string; affiliation: string; membershipType: 'permanent' | 'temporary'; expectedEndDate?: string }) => apiRequest<ManagedUser>(`${path}/committee-members`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }),
  linkAccounts: (committeeId: string, researcherId: string) => apiRequest<{ message: string }>(`${path}/${committeeId}/identity-link`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ researcherId }),
  }),
  unlinkAccounts: (committeeId: string) => apiRequest<{ message: string }>(`${path}/${committeeId}/identity-link`, { method: 'DELETE' }),
  list: () => apiGet<ManagedUser[]>(path),
  /** Desactiva o reactiva el acceso; las investigaciones y documentos se conservan. */
  setActive: (id: string, active: boolean) => apiRequest<ManagedUser>(`${path}/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
  }),
};
