import { useId } from 'react';
import { cn } from '../../../utils/cn';

type FileKind = 'pdf' | 'word' | 'excel' | 'other';

function fileKindOf(name: string, mimeType = ''): FileKind {
  const lower = name.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (lower.endsWith('.pdf') || mime.includes('pdf')) return 'pdf';
  if (/\.docx?$/.test(lower) || mime.includes('word')) return 'word';
  if (/\.xlsx?$/.test(lower) || mime.includes('spreadsheet') || mime.includes('excel')) return 'excel';
  return 'other';
}

const KIND_META: Record<FileKind, { from: string; to: string; back: string; glyph: string; label: string }> = {
  pdf: { from: '#ff7a6e', to: '#d4222c', back: '#ffc9c4', glyph: 'PDF', label: 'Documento PDF' },
  word: { from: '#4c9bff', to: '#1c46c4', back: '#bcd8ff', glyph: 'W', label: 'Documento de Word' },
  excel: { from: '#45cf7a', to: '#0f7a43', back: '#b9efcf', glyph: 'X', label: 'Hoja de Excel' },
  other: { from: '#94a3b8', to: '#475569', back: '#dbe2ea', glyph: '', label: 'Documento' },
};

interface Props {
  name: string;
  mimeType?: string;
  className?: string;
}

/** Icono moderno por tipo de archivo (PDF, Word, Excel): baldosa con degradado, hoja detrás y letra. */
export function FileTypeIcon({ name, mimeType, className }: Props) {
  const id = useId();
  const kind = fileKindOf(name, mimeType);
  const { from, to, back, glyph, label } = KIND_META[kind];
  return (
    <svg role="img" aria-label={label} viewBox="0 0 40 40" className={cn('h-9 w-auto shrink-0', className)}>
      <title>{label}</title>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="12" y="3" width="25" height="30" rx="5" fill={back} />
      <rect x="3" y="7" width="29" height="30" rx="8" fill={`url(#${id}-g)`} />
      <rect x="3" y="7" width="29" height="15" rx="8" fill={`url(#${id}-s)`} />
      {glyph ? (
        <text
          x="17.5"
          y={glyph.length > 1 ? 27.5 : 29.5}
          textAnchor="middle"
          fill="#fff"
          fontSize={glyph.length > 1 ? 11 : 18}
          fontWeight={800}
          fontFamily="Inter, system-ui, sans-serif"
        >
          {glyph}
        </text>
      ) : (
        <path d="M10 18h15M10 23h15M10 28h9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      )}
    </svg>
  );
}
