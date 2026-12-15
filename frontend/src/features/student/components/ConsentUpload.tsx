import { useState } from 'react';
import { validateResearchDocument } from '../../../services/storage';
import { consentService } from '../../../services/consents';
import type { ConsentVersion } from '../../../shared/types/platform.types';
import { btnClass, pageLayout } from '../../../shared/components/common/ui';

interface UploadProps {
  file?: File;
  disabled: boolean;
  invalid?: boolean;
  onChange: (file?: File) => void;
}

export function ConsentUpload({ file, disabled, invalid, onChange }: UploadProps) {
  const [error, setError] = useState('');
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
      <label className="block font-medium text-slate-900">
        Anexo 3 · Consentimiento informado (obligatorio)
        <span className="mt-1 block text-xs font-normal text-slate-600">Reúne los instrumentos seleccionados en un solo archivo PDF o Word de hasta 15 MB.</span>
        <input type="file" required accept=".doc,.docx,.pdf" disabled={disabled} aria-invalid={!!error || invalid}
          className="mt-3 block w-full min-w-0 text-xs file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-slate-900"
          onChange={event => {
            const selected = event.target.files?.[0];
            const message = selected && (!selected.size ? 'El archivo está vacío.' : validateResearchDocument(selected));
            setError(message || '');
            onChange(message ? undefined : selected);
            if (message) event.target.value = '';
          }} />
      </label>
      {(error || (invalid && !file)) && <p role="alert" className="mt-2 text-xs text-red-800">{error || 'Adjunta el Anexo 3 para continuar.'}</p>}
    </div>
  );
}

export function ConsentCorrection({ version, onSaved }: { version: ConsentVersion; onSaved: (next: ConsentVersion) => void }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      onSaved(await consentService.correct(version.id, file));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4">
      <h3 className="font-medium text-amber-900">Corrige únicamente el Anexo 3</h3>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{version.observations}</p>
      <ConsentUpload file={file} disabled={busy} onChange={setFile} />
      {error && <p role="alert" className={pageLayout.alertError}>{error}</p>}
      <button className={btnClass('primary', 'mt-3')} disabled={!file || busy} onClick={() => void submit()} type="button">
        {busy ? 'Enviando…' : 'Enviar Anexo 3 corregido'}
      </button>
    </div>
  );
}
