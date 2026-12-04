export const MEMORIZATION_XP_PER_MAGIC = 50;

export function defaultMagicCount(magicType) {

  if (magicType === "advanced") return 1;
  if (magicType === "superior") return 2;
  return 0;

}

export function storedMagicCount(system) {

  const raw = system?.magicCount;
  if (raw == null) return null;

  const value = typeof raw === "object" ? raw.value : raw;
  if (value == null || value === "") return null;

  const number = Number(value);
  if (!Number.isFinite(number)) return null;

  return Math.max(0, Math.floor(number));

}

export function resolveMagicCount(doc) {

  const stored = storedMagicCount(doc._source?.system);
  if (stored != null) return stored;

  const magicType =
    doc._source?.system?.magicType?.value
    ?? doc.system?.magicType?.value
    ?? "minor";

  return defaultMagicCount(magicType);

}

export function memorizationXpCost(magicCount) {

  return Math.max(0, Number(magicCount) || 0) * MEMORIZATION_XP_PER_MAGIC;

}
