import { apiGet, apiRequest } from './http';

export type CurriculumStatus = 'empty' | 'draft' | 'complete';
export interface Education {
  level: string;
  degree: string;
  institution: string;
  city: string;
  country: string;
  studyStatus: '' | 'studying' | 'graduated';
  graduationYear: number | null;
  senescyt: string;
}

export interface Curriculum {
  name: string;
  email: string;
  cedulaLocked: boolean;
  shared: boolean;
  hasPhoto: boolean;
  updatedAt: string | null;
  revision: string;
  status: CurriculumStatus;
  cedula: string;
  phone: string;
  address: string;
  city: string;
  affiliation: string;
  education: Education[];
}

const endpoint = (id?: string) => id ? '/api/admin/users/' + encodeURIComponent(id) + '/curriculum' : '/api/curriculum';

export const curriculumService = {
  read: (id?: string) => apiGet<Curriculum>(endpoint(id)),
  photo: (cv: Curriculum, id?: string) => endpoint(id) + '/photo?v=' + encodeURIComponent(cv.revision),
  save(cv: Curriculum, draft: boolean, photo: File | null, removePhoto: boolean) {
    const { revision, cedula, phone, address, city, affiliation, education } = cv;
    const body = new FormData();
    body.set('profile', JSON.stringify({
      revision, cedula, phone, address, city, affiliation, education, draft, removePhoto,
    }));
    if (photo) body.set('photo', photo);
    return apiRequest<Curriculum>(endpoint(), { method: 'PUT', body });
  },
};
