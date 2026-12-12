export type StageState = 'done' | 'current' | 'todo' | 'blocked';

export interface Stage {
  label: string;
  state: StageState;
}

/**
 * Deriva las tres etapas del expediente (estratificación, calificación, resolución)
 * a partir de los estados que ya entrega la API.
 */
export function stagesFrom(
  classification: string | undefined | null,
  qualification: string | undefined | null,
): Stage[] {
  const cancelled = classification === 'cancelled';
  const closed = qualification === 'cancelled' || qualification === 'expired';
  const classified = classification === 'classified';
  const approved = qualification === 'approved';

  const stratification: StageState = cancelled ? 'blocked' : classified ? 'done' : 'current';
  const grading: StageState = cancelled
    ? 'blocked'
    : closed
      ? 'blocked'
      : approved
        ? 'done'
        : classified
          ? 'current'
          : 'todo';
  const resolution: StageState = approved ? 'done' : closed || cancelled ? 'blocked' : 'todo';

  return [
    { label: 'Estratificación', state: stratification },
    { label: 'Calificación', state: grading },
    { label: 'Resolución', state: resolution },
  ];
}
