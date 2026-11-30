import { useRef, useState } from 'react';
import { MAX_MB, validateResearchDocument } from '../../../services/storage';
import { modalLayout } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';

interface Props {
  title: string;
  comment: string;
  files: File[];
  onTitleChange: (value: string) => void;
  onCommentChange: (value: string) => void;
  onFilesChange: (files: File[]) => void;
  titleError?: boolean;
  filesError?: boolean;
  disabled?: boolean;
  idPrefix?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function ResearchUploadFields({
  title,
  comment,
  files,
  onTitleChange,
  onCommentChange,
  onFilesChange,
  titleError = false,
  filesError = false,
  disabled = false,
  idPrefix = 'research',
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectFiles = (selected: File[]) => {
    const combined = [...files, ...selected]
      .filter((file, index, all) => all.findIndex((candidate) => fileKey(candidate) === fileKey(file)) === index);
    const invalid = combined.find((file) => validateResearchDocument(file));
    if (invalid) {
      setError(`${invalid.name}: ${validateResearchDocument(invalid)}`);
      return;
    }
    setError(null);
    onFilesChange(combined);
  };

  const handleFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    selectFiles(Array.from(event.target.files ?? []));
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    if (disabled) return;
    selectFiles(Array.from(event.dataTransfer.files));
  };

  const removeFile = (key: string) => {
    onFilesChange(files.filter((file) => fileKey(file) !== key));
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={modalLayout.field}>
        <label className={modalLayout.label} htmlFor={`${idPrefix}-title`}>
          Título de la investigación <span className="text-[#d92f2c]">*</span>
        </label>
        <input
          className={cn(
            modalLayout.input,
            titleError && 'border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-red-100',
          )}
          id={`${idPrefix}-title`}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="Escribe el título completo"
          maxLength={300}
          disabled={disabled}
          aria-invalid={titleError}
        />
        {titleError && <p className="text-[11px] font-medium text-[#d92f2c]">El título es obligatorio.</p>}
      </div>

      <div className={modalLayout.field}>
        <span className={modalLayout.label}>
          Documentos <span className="text-[#d92f2c]">*</span>
        </span>
        <button
          className={cn(
            'w-full min-h-[100px] p-5 border-2 border-dashed rounded-lg cursor-pointer flex items-center justify-center transition-colors disabled:cursor-not-allowed disabled:opacity-60',
            files.length
              ? 'border-[#ef3e3a] bg-red-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-[#ef3e3a] hover:bg-red-50/50',
            filesError && 'border-red-400 bg-red-50/40',
          )}
          onDrop={handleDrop}
          onDragOver={(event) => event.preventDefault()}
          onClick={() => fileRef.current?.click()}
          type="button"
          disabled={disabled}
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
              <rect width="40" height="40" rx="10" fill="#fee2e2" />
              <path d="M20 12v16M12 20h16" stroke="#ef3e3a" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <p className="text-[13px] font-medium text-slate-800">Adjunta los documentos Word o PDF de tu investigación</p>
            <p className="text-[12px] text-slate-500">
              .DOC, .DOCX o .PDF · sin límite de archivos · máx. {MAX_MB} MB cada uno
            </p>
          </div>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".doc,.docx,.pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
          multiple
          onChange={handleFiles}
          hidden
        />
        {error && <p className="mt-1 text-[12px] text-red-600" role="alert">{error}</p>}
        {filesError && <p className="text-[11px] font-medium text-[#d92f2c]">Adjunta al menos un documento.</p>}
      </div>

      {files.length > 0 && (
        <ul className="flex flex-col gap-1.5 list-none m-0 p-0" aria-label="Documentos seleccionados">
          {files.map((file) => (
            <li
              key={fileKey(file)}
              className="flex items-center justify-between gap-3 px-3 py-2 border border-slate-200 rounded-md bg-slate-50"
            >
              <div className="min-w-0 flex flex-col gap-0.5">
                <strong className="truncate text-slate-900 text-[12px]">{file.name}</strong>
                <span className="text-slate-500 text-[10px]">{formatBytes(file.size)}</span>
              </div>
              <button
                type="button"
                className="border-0 text-[#d92f2c] bg-transparent text-[11px] font-bold cursor-pointer hover:underline disabled:opacity-50"
                onClick={() => removeFile(fileKey(file))}
                aria-label={`Quitar ${file.name}`}
                disabled={disabled}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-slate-500 text-[12px] text-right" aria-live="polite">
        {files.length} {files.length === 1 ? 'documento seleccionado' : 'documentos seleccionados'}
      </p>

      <div className={modalLayout.field}>
        <label className={modalLayout.label} htmlFor={`${idPrefix}-comment`}>Comentario (opcional)</label>
        <textarea
          className={modalLayout.textarea}
          id={`${idPrefix}-comment`}
          placeholder="Información adicional para el CEISH"
          value={comment}
          onChange={(event) => onCommentChange(event.target.value)}
          rows={3}
          disabled={disabled}
        />
      </div>
    </div>
  );
}
