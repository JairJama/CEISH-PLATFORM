import { useState } from 'react';
import { submissionsService } from '../../../services/submissions';
import { validateResearchDocument, MAX_MB } from '../../../services/storage';
import type { StudentSubmission } from '../../../shared/types/platform.types';
import { btnClass, modalLayout } from '../../../shared/components/common/ui';

interface Props {
  submission: StudentSubmission;
  onCancel: () => void;
  onChanged: (updated: StudentSubmission) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadModal({ submission, onCancel, onChanged }: Props) {
  const [title, setTitle] = useState(submission.title);
  const [comment, setComment] = useState(submission.comment);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [addingFile, setAddingFile] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [documentsError, setDocumentsError] = useState<string | null>(null);

  const canSaveDetails = title.trim().length > 0;
  const onlyOneDocument = submission.documents.length <= 1;

  const handleSaveDetails = async () => {
    setSavingDetails(true);
    setDetailsError(null);
    try {
      const updated = await submissionsService.updateDetails(submission.id, title.trim(), comment.trim());
      onChanged(updated);
    } catch (cause) {
      setDetailsError((cause as Error).message);
    } finally {
      setSavingDetails(false);
    }
  };

  const handleAddFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    if (files.length === 0) return;
    setDocumentsError(null);
    for (const file of files) {
      const invalid = validateResearchDocument(file);
      if (invalid) {
        setDocumentsError(`${file.name}: ${invalid}`);
        continue;
      }
      setAddingFile(true);
      try {
        const updated = await submissionsService.addDocument(submission.id, file);
        onChanged(updated);
      } catch (cause) {
        setDocumentsError((cause as Error).message);
      } finally {
        setAddingFile(false);
      }
    }
  };

  const handleRemove = async (documentId: string) => {
    if (!window.confirm('¿Eliminar este documento?')) return;
    setRemovingId(documentId);
    setDocumentsError(null);
    try {
      const updated = await submissionsService.removeDocument(submission.id, documentId);
      onChanged(updated);
    } catch (cause) {
      setDocumentsError((cause as Error).message);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className={modalLayout.backdrop} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className={modalLayout.panel} role="dialog" aria-modal="true" aria-labelledby="manage-documents-title">
        <div className={modalLayout.header}>
          <h2 className={modalLayout.title} id="manage-documents-title">Gestionar documentos</h2>
          <button className={modalLayout.close} onClick={onCancel} aria-label="Cerrar" type="button">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className={modalLayout.body}>
          <div className={modalLayout.field}>
            <label className={modalLayout.label} htmlFor="manage-documents-title-input">Título</label>
            <input
              id="manage-documents-title-input"
              className={modalLayout.input}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className={modalLayout.field}>
            <label className={modalLayout.label} htmlFor="manage-documents-comment-input">Comentario</label>
            <textarea
              id="manage-documents-comment-input"
              className={modalLayout.textarea}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={2}
            />
          </div>
          {detailsError && <p className="text-[12px] text-red-600">{detailsError}</p>}
          <button
            className={btnClass('outline', 'self-start')}
            type="button"
            onClick={() => void handleSaveDetails()}
            disabled={!canSaveDetails || savingDetails}
          >
            {savingDetails ? 'Guardando...' : 'Guardar cambios'}
          </button>

          <div className="pt-3 border-t border-slate-200 flex flex-col gap-2.5">
            <h3 className={modalLayout.label}>Documentos</h3>
            {documentsError && <p className="text-[12px] text-red-600">{documentsError}</p>}
            <ul className="flex flex-col gap-2 list-none m-0 p-0">
              {submission.documents.map((document) => (
                <li
                  key={document.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 border border-slate-200 rounded-[7px] bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-slate-900 truncate">{document.name}</p>
                    <p className="text-[11px] text-slate-500">{formatBytes(document.sizeBytes)}</p>
                  </div>
                  <button
                    className={btnClass('dangerOutline', 'min-h-[30px] px-2.5 py-1 shrink-0')}
                    type="button"
                    onClick={() => void handleRemove(document.id)}
                    disabled={removingId === document.id || onlyOneDocument}
                    title={onlyOneDocument ? 'Debes mantener al menos un documento' : undefined}
                  >
                    {removingId === document.id ? 'Eliminando...' : 'Eliminar'}
                  </button>
                </li>
              ))}
            </ul>

            <label className={btnClass('outline', 'self-start cursor-pointer')}>
              {addingFile ? 'Subiendo...' : 'Agregar documento'}
              <input
                type="file"
                className="hidden"
                multiple
                accept=".doc,.docx,.pdf"
                disabled={addingFile}
                onChange={(event) => {
                  void handleAddFiles(event.target.files);
                  event.target.value = '';
                }}
              />
            </label>
            <p className="text-[11px] text-slate-500">Documentos Word (.doc, .docx) o PDF, máx. {MAX_MB} MB cada uno.</p>
          </div>
        </div>

        <div className={modalLayout.footer}>
          <button className={btnClass('outline')} onClick={onCancel} type="button">Cerrar</button>
        </div>
      </div>
    </div>
  );
}
