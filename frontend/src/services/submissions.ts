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
    annex3?: File,
  ): Promise<StudentSubmission> {
    const uploaded = await Promise.all(files.map((file) => storageService.uploadDocument(file)));
    const documents = uploaded.map((document) => ({
      documentName: document.documentName,
      documentPath: document.documentPath,
      mimeType: document.mimeType,
      sizeBytes: document.size,
    }));
    return platformService.createSubmission(studentId, researchType, title, comment, documents, questionnaire, annex3);
  },

  /** El líder agrega a un investigador con cuenta registrada. */
  addCollaborator(submissionId: string, cedula: string): Promise<StudentSubmission> {
    return platformService.addSubmissionCollaborator(submissionId, cedula);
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
