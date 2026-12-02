export function isValidCedula(value: string): boolean {
  return /^\d{10}$/.test(value);
}

export function parseCollaboratorCedulas(
  raw: unknown,
  ownCedula?: string | null,
): string[] {
  const value = typeof raw === "string" ? raw : "";
  const unique = new Set(
    value
      .split(";")
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );
  if (ownCedula) unique.delete(ownCedula);
  return Array.from(unique);
}
