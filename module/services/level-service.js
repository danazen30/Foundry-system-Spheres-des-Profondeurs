export class SdpLevelService {

  static LEVELS = [
    { level: 0, xp: 0 },
    { level: 1, xp: 500 },
    { level: 2, xp: 1500 },
    { level: 3, xp: 3000 },
    { level: 4, xp: 5000 },
    { level: 5, xp: 8000 }
  ];

  static getLevelFromXP(xp) {
    let currentLevel = 0;

    for (const entry of this.LEVELS) {
      if (xp >= entry.xp) {
        currentLevel = entry.level;
      }
    }

    return currentLevel;
  }

  static getNextLevelXP(level) {
    const next = this.LEVELS.find(l => l.level === level + 1);
    return next ? next.xp : null;
  }

  static canLevelUp(actor) {

  const xp = actor.system.details?.experience?.total ?? 0;

  const currentLevel =
    actor.system.details?.level?.value ??
    actor.system.details?.level ??
    0;

  const computedLevel = this.getLevelFromXP(xp);

  return computedLevel > currentLevel;
}

  static getAvailableLevel(actor) {

  const xp = actor.system.details?.experience?.total ?? 0;

  return this.getLevelFromXP(xp);
}

  /**
   * Premier niveau encore non validé, dans l'ordre.
   * L'XP peut autoriser plusieurs paliers : ils se prennent un par un.
   */
  static getNextPendingLevel(actor) {

    const available = this.getAvailableLevel(actor);
    const progression = actor.system.details?.levelProgression ?? [];
    const done = new Set(progression.map(entry => Number(entry.level)));

    if (!done.has(0)) return 0;

    for (let level = 1; level <= available; level++) {
      if (!done.has(level)) return level;
    }

    return null;

  }

  /**
   * Premier palier absent de la progression, de 0 jusqu'à maxLevel inclus.
   * Utilisé quand le niveau est choisi à la main (PNJ).
   */
  static getNextMissingLevel(actor, maxLevel) {

    const cap = Math.floor(Number(maxLevel));
    if (!Number.isFinite(cap) || cap < 0) return null;

    const progression = actor.system.details?.levelProgression ?? [];
    const done = new Set(progression.map(entry => Number(entry.level)));
    const limit = Math.min(5, cap);

    for (let level = 0; level <= limit; level++) {
      if (!done.has(level)) return level;
    }

    return null;

  }

}