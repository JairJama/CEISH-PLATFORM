import type { User, UserRole } from '../shared/types/platform.types';
import type { ResearcherType } from './authService';
import { apiGet, apiRequest } from './http';

export interface ManagedUser extends Omit<User, 'role'> {
  role: string;
  is_active: boolean;
  /** 'active' o 'deleted': las cuentas eliminadas se conservan en el registro. */
  status: 'active' | 'deleted';
  researcher_type?: ResearcherType;
  affiliation?: string;
}

export interface UserEdits {
  name?: string;
  email?: string;
  role?: UserRole;
  researcherType?: ResearcherType;
  affiliation?: string;
}

const path = '/api/admin/users';

function update(id: string, body: UserEdits | { isActive: true }) {
  return apiRequest<ManagedUser>(`${path}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const adminUsersService = {
  list: () => apiGet<ManagedUser[]>(path),
  update,
  deactivate: (id: string) => apiRequest<ManagedUser>(`${path}/${id}`, { method: 'DELETE' }),
  reactivate: (id: string) => update(id, { isActive: true }),
};
