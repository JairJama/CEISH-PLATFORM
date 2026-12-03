// Servicio de almacenamiento — el frontend sube y obtiene documentos PDF.
// El archivo viaja como multipart/form-data al middleware, que lo guarda en
// MinIO. El navegador nunca habla directamente con el object storage.
import { apiErrorMessage, apiFetch } from './http';

export interface UploadResult {
  documentPath: string;
  documentName: string;
  mimeType: string;
  size: number;
}

// Validaciones del lado del cliente (el servidor las revalida)
export const ACCEPTED_TYPE = 'application/pdf';
export const ACCEPTED_RESEARCH_EXTENSIONS = ['.doc', '.docx', '.pdf'] as const;
export const MAX_MB = 15;

export function validatePdf(file: File): string | null {
  const isPdf = file.type === ACCEPTED_TYPE || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return 'Solo se permiten archivos PDF.';
  if (file.size > MAX_MB * 1024 * 1024) return `El archivo supera el límite de ${MAX_MB} MB.`;
  return null;
}

export function validateResearchDocument(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  if (!ACCEPTED_RESEARCH_EXTENSIONS.some((extension) => lowerName.endsWith(extension))) {
    return 'Solo se permiten documentos Word (.doc o .docx) o PDF (.pdf).';
  }
  if (file.size > MAX_MB * 1024 * 1024) return `El archivo supera el límite de ${MAX_MB} MB.`;
  return null;
}

async function unwrapError(res: Response): Promise<never> {
  throw new Error(await apiErrorMessage(res));
}

export const storageService = {
  /** Sube un PDF a MinIO y devuelve la referencia del objeto. */
  async uploadDocument(file: File): Promise<UploadResult> {
    const form = new FormData();
    form.append('file', file);
    // El campo de texto de multipart conserva el nombre UTF-8 completo.
    form.append('documentName', file.name);
    const res = await apiFetch('/api/upload', { method: 'POST', body: form });
    if (!res.ok) await unwrapError(res);
    return res.json() as Promise<UploadResult>;
  },

  /** Obtiene una URL temporal firmada para visualizar el documento de una entrega. */
  async getDocumentUrl(submissionId: string): Promise<string> {
    const res = await apiFetch(`/api/documents/${submissionId}`);
    if (!res.ok) await unwrapError(res);
    const data = (await res.json()) as { url: string };
    return data.url;
  },

  async getResearchDocumentUrl(documentId: string): Promise<string> {
    const res = await apiFetch(`/api/submission-documents/${documentId}`);
    if (!res.ok) await unwrapError(res);
    const data = (await res.json()) as { url: string };
    return data.url;
  },

  /** Ruta del mismo origen para previsualizar o descargar un archivo de entrega. */
  getResearchDocumentRawUrl(documentId: string, download = false): string {
    return `/api/submission-documents/${documentId}/raw${download ? '?download=1' : ''}`;
  },

  /** Ruta (mismo origen) que transmite el documento principal; apta para incrustar o descargar. */
  getRawUrl(submissionId: string, download = false): string {
    return `/api/documents/${submissionId}/raw${download ? '?download=1' : ''}`;
  },

  /** Descarga un archivo protegido por sesión mediante fetch + blob para conservar nombre y errores legibles. */
  async downloadFromApi(url: string, filename: string): Promise<void> {
    const res = await apiFetch(url);
    if (!res.ok) await unwrapError(res);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  },
};
