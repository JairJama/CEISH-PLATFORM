import { useState } from 'react';
import { btnClass, modalLayout } from '../../../shared/components/common/ui';
import { ResearchUploadFields } from './ResearchUploadFields';

interface Props {
  onConfirm: (files: File[], title: string, comment: string) => void;
  onCancel: () => void;
  initialTitle?: string;
  initialComment?: string;
  mode?: 'create' | 'edit';
}

export function UploadModal({
  onConfirm,
  onCancel,
  initialTitle = '',
  initialComment = '',
  mode = 'create',
}: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState(initialTitle);
  const [comment, setComment] = useState(initialComment);

  const canConfirm = files.length > 0 && title.trim().length > 0;

  return (
    <div className={modalLayout.backdrop} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className={modalLayout.panel} role="dialog" aria-modal="true" aria-labelledby="research-upload-title">
        <div className={modalLayout.header}>
          <h2 className={modalLayout.title} id="research-upload-title">
            {mode === 'edit' ? 'Reemplazar documentos' : 'Subir investigación'}
          </h2>
          <button className={modalLayout.close} onClick={onCancel} aria-label="Cerrar" type="button">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className={modalLayout.body}>
          <ResearchUploadFields
            title={title}
            comment={comment}
            files={files}
            onTitleChange={setTitle}
            onCommentChange={setComment}
            onFilesChange={setFiles}
          />
        </div>

        <div className={modalLayout.footer}>
          <button className={btnClass('outline')} onClick={onCancel} type="button">Cancelar</button>
          <button
            className={btnClass('primary')}
            onClick={() => onConfirm(files, title.trim(), comment.trim())}
            disabled={!canConfirm}
            type="button"
          >
            {mode === 'edit' ? 'Guardar cambios' : 'Continuar al cuestionario'}
          </button>
        </div>
      </div>
    </div>
  );
}
