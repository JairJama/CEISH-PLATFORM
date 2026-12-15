import type { ConsentVersion } from '../shared/types/platform.types';
import { apiGet, apiRequest } from './http';

export interface ConsentTask {
  researchCode: string;
  title: string;
  consentVersions: ConsentVersion[];
}

export const consentService = {
  list: () => apiGet<ConsentTask[]>('/api/consents'),

  document(version: ConsentVersion) {
    const url = '/api/consents/' + version.id + '/document';
    return { url, downloadUrl: url + '?download=1', name: version.documentName, subtitle: 'Anexo 3 · Versión ' + version.version };
  },

  decide(id: string, decision: NonNullable<ConsentVersion['decision']>, observations?: string) {
    return apiRequest('/api/consents/' + id + '/decision', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, observations }),
    });
  },

  correct(id: string, file: File) {
    const body = new FormData();
    body.append('annex3', file);
    return apiRequest<ConsentVersion>('/api/consents/' + id + '/corrections', { method: 'POST', body });
  },
};
