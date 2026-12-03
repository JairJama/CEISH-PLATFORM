// Servicio de entregas que orquesta el almacenamiento del PDF (MinIO) y la
// persistencia de la referencia (PostgreSQL).
//
// El mapeo de tipos BD↔UI sigue centralizado en platformService; aquí solo se
// combina la subida del archivo con la creación/edición de la entrega.

import { storageService } from './storage';
import { platformService } from '../shared/services/platformService';
import type { ResearchType, StudentSubmission } from '../shared/types/platform.types';
import type { QuestionnaireAnswers } from '../shared/questionnaire';

export const submissionsService = {
  /** Entrega del estudiante (o null). */
  getForStudent(studentId: string): Promise<StudentSubmission | null> {
    return platformService.getSubmissionForStudent(studentId);
  },

  /** Investigaciones del investigador, desde la más reciente. */
  getAllForStudent(): Promise<StudentSubmission[]> {
    return platformService.getSubmissionsForStudent();
  },

  /** Cédulas de la pregunta 8 que todavía no corresponden a ningún usuario registrado. */
  checkCedulas(cedulas: string[]): Promise<string[]> {
    return platformService.checkCedulas(cedulas);
  },

  /** Sube el conjunto documental y crea la investigación. */
  async createWithDocuments(
    studentId: string,
    researchType: ResearchType,
    title: string,
    files: File[],
    comment: string,
    questionnaire: QuestionnaireAnswers,
  ): Promise<StudentSubmission> {
    const uploaded = await Promise.all(files.map((file) => storageService.uploadDocument(file)));
    const documents = uploaded.map((document) => ({
      documentName: document.documentName,
      documentPath: document.documentPath,
      mimeType: document.mimeType,
      sizeBytes: document.size,
    }));
    return platformService.createSubmission(studentId, researchType, title, comment, documents, questionnaire);
  },

  /** Actualiza el título y el comentario de una investigación aún no revisada. */
  updateDetails(id: string, title: string, comment: string): Promise<StudentSubmission> {
    return platformService.updateSubmission(id, { title, comment });
  },

  /** Sube y agrega un nuevo documento a una investigación aún no revisada. */
  async addDocument(submissionId: string, file: File): Promise<StudentSubmission> {
    const uploaded = await storageService.uploadDocument(file);
    return platformService.addSubmissionDocument(submissionId, {
      documentName: uploaded.documentName,
      documentPath: uploaded.documentPath,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.size,
    });
  },

  /** Elimina un documento de una investigación aún no revisada (debe quedar al menos uno). */
  removeDocument(submissionId: string, documentId: string): Promise<StudentSubmission> {
    return platformService.removeSubmissionDocument(submissionId, documentId);
  },

  /** Solo actualiza el comentario, sin tocar el documento. */
  updateComment(id: string, comment: string): Promise<StudentSubmission> {
    return platformService.updateSubmission(id, { comment });
  },

  remove(id: string): Promise<void> {
    return platformService.deleteSubmission(id);
  },

  /** URL temporal para visualizar el documento. */
  getDocumentUrl(id: string): Promise<string> {
    return storageService.getDocumentUrl(id);
  },

  getResearchDocumentUrl(documentId: string): Promise<string> {
    return storageService.getResearchDocumentUrl(documentId);
  },

  getResearchDocumentRawUrl(documentId: string, download = false): string {
    return storageService.getResearchDocumentRawUrl(documentId, download);
  },
};
