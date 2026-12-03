export function isValidCedula(value: string): boolean {
  return /^\d{10}$/.test(value);
}

export function parseCollaboratorCedulas(
  raw: unknown,
  ownCedula?: string | null,
): string[] {
  // La pregunta 8 es una lista de tarjetas (una cédula por tarjeta). Se
  // mantiene compatibilidad con el formato anterior ("cédula; cédula")
  // por si quedan cuestionarios guardados antes de este cambio.
  const rawItems = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(";")
      : [];
  const unique = new Set(
    rawItems
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );
  if (ownCedula) unique.delete(ownCedula);
  return Array.from(unique);
}
