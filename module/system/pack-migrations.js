/**
 * Migrations compendiums (suppression d'entrées obsolètes).
 */

import {
  defaultMagicCount,
  storedMagicCount
} from "../items/spell-memorization.js";

export function registerPackMigrationSettings() {

  game.settings.register("sdp", "removedTradeAlchemist", {
    name: "SDP Removed Trade Alchemist",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register("sdp", "renamedIntendCareer", {
    name: "SDP Renamed Intend Career",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register("sdp", "removedLuckyStubbornCareerTalents", {
    name: "SDP Removed Lucky And Stubborn Career Talents",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register("sdp", "filledSpellMagicCounts", {
    name: "SDP Filled Spell Magic Counts",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

}

const CAREER_TALENTS_TO_DROP = new Set(["lucky", "stubborn"]);

function withoutDroppedCareerTalents(raw) {

  const parts = Array.isArray(raw)
    ? raw.map(part => String(part).trim())
    : String(raw ?? "").split(",").map(part => part.trim());

  const next = parts.filter(part =>
    part && !CAREER_TALENTS_TO_DROP.has(part)
  );

  return Array.isArray(raw) ? next : next.join(",");

}

export async function removeTradeAlchemistSkill() {

  if (!game.user.isGM) return;

  if (game.settings.get("sdp", "removedTradeAlchemist")) return;

  const pack = game.packs.get("sdp.skills");

  if (!pack) return;

  const wasLocked = pack.locked;

  if (wasLocked) await pack.configure({ locked: false });

  try {

    const target = (await pack.getDocuments())
      .find(doc => doc.system?.key === "tradealchemist");

    if (target) {
      await target.delete();
      console.log("[sdp] Savoir-faire (Alchimiste) retiré du compendium.");
    }

  }
  finally {
    if (wasLocked) await pack.configure({ locked: true });
  }

  await game.settings.set("sdp", "removedTradeAlchemist", true);

}

export async function renameIntendCareer() {

  if (!game.user.isGM) return;

  if (game.settings.get("sdp", "renamedIntendCareer")) return;

  const pack = game.packs.get("sdp.careers");

  if (!pack) return;

  const wasLocked = pack.locked;

  if (wasLocked) await pack.configure({ locked: false });

  try {

    const target = (await pack.getDocuments()).find(doc =>
      doc.type === "career"
      && (
        doc.system?.key === "intend"
        || String(doc.name || "").toLowerCase() === "intend"
      )
    );

    if (target) {

      const updates = {
        name: "Intendant",
        "system.key": "intendant"
      };

      if (String(target.system?.careerGroup || "").toLowerCase() === "intend") {
        updates["system.careerGroup"] = "intendant";
      }

      await target.update(updates);
      console.log("[sdp] Carrière intend renommée en intendant.");

    }

  } finally {
    if (wasLocked) await pack.configure({ locked: true });
  }

  await game.settings.set("sdp", "renamedIntendCareer", true);

}

export async function removeLuckyAndStubbornCareerTalents() {

  if (!game.user.isGM) return;

  if (game.settings.get("sdp", "removedLuckyStubbornCareerTalents")) return;

  const pack = game.packs.get("sdp.careers");

  if (!pack) return;

  const wasLocked = pack.locked;

  if (wasLocked) await pack.configure({ locked: false });

  try {

    const careers = (await pack.getDocuments())
      .filter(doc => doc.type === "career");

    for (const career of careers) {

      const before = career.system?.talents;
      const after = withoutDroppedCareerTalents(before);

      const unchanged = Array.isArray(before)
        ? Array.isArray(after)
          && before.length === after.length
          && before.every((part, index) => part === after[index])
        : before === after;

      if (unchanged) continue;

      await career.update({ "system.talents": after });
      console.log(
        `[sdp] ${career.name} : Chanceux et Obstiné retirés des talents de carrière.`
      );

    }

  } finally {
    if (wasLocked) await pack.configure({ locked: true });
  }

  await game.settings.set("sdp", "removedLuckyStubbornCareerTalents", true);

}

function magicCountUpdate(doc) {

  if (doc?.type !== "spell") return null;
  if (storedMagicCount(doc._source?.system) != null) return null;

  const magicType = doc._source?.system?.magicType?.value || "minor";

  return {
    _id: doc.id,
    "system.magicCount.value": defaultMagicCount(magicType)
  };

}

async function fillActorSpells(actor) {

  if (!actor?.items) return 0;

  const updates = actor.items
    .map(magicCountUpdate)
    .filter(Boolean);

  if (!updates.length) return 0;

  await actor.updateEmbeddedDocuments("Item", updates);
  return updates.length;

}

export async function fillSpellMagicCounts() {

  if (!game.user.isGM) return;

  if (game.settings.get("sdp", "filledSpellMagicCounts")) return;

  let filled = 0;

  const loose = game.items
    .map(magicCountUpdate)
    .filter(Boolean);

  if (loose.length) {
    await Item.updateDocuments(loose);
    filled += loose.length;
  }

  for (const actor of game.actors) {
    filled += await fillActorSpells(actor);
  }

  for (const scene of game.scenes) {
    for (const token of scene.tokens) {
      if (token.actorLink || !token.actor) continue;
      filled += await fillActorSpells(token.actor);
    }
  }

  for (const pack of game.packs) {

    const kind = pack.documentName || pack.metadata?.type;

    if (kind !== "Item" && kind !== "Actor") continue;

    const wasLocked = pack.locked;
    if (wasLocked) await pack.configure({ locked: false });

    try {

      const documents = await pack.getDocuments();

      if (kind === "Item") {

        const updates = documents
          .map(magicCountUpdate)
          .filter(Boolean);

        if (updates.length) {
          await pack.documentClass.updateDocuments(updates, { pack: pack.collection });
          filled += updates.length;
        }

      } else {

        for (const actor of documents) {
          filled += await fillActorSpells(actor);
        }

      }

    } finally {
      if (wasLocked) await pack.configure({ locked: true });
    }

  }

  await game.settings.set("sdp", "filledSpellMagicCounts", true);

  if (filled) {
    console.log(`[sdp] ${filled} sort(s) : nombre de magies renseigné pour la mémorisation.`);
  }

}
