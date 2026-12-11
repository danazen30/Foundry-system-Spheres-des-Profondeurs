import { SdpActor } from "./actor.js";
import { SDP } from "../system/config.js";

const SIGN_LEVEL3_BONUS = 10;

const SIGN_LEVEL3_ATTRIBUTE = {
  bull: "strength",
  unicorn: "willpower",
  bear: "toughness",
  dolphin: "intelligence",
  chimpanzee: "dexterity",
  eagle: "initiative",
  parrot: "charisma",
  leopard: "agility",
  kangaroo: "meleeAbility",
  sagittarius: "rangedAbility"
};

const syncing = new Set();

function signKey(sign) {
  return String(sign?.system?.key ?? "").trim().toLowerCase();
}

export function signLevel3Attribute(sign) {
  const mapped = SIGN_LEVEL3_ATTRIBUTE[signKey(sign)];
  if (mapped) return mapped;

  const raw = sign?.system?.attribute;
  const attribute = typeof raw === "string"
    ? raw.trim()
    : String(raw?.value ?? "").trim();

  return SDP.ATTRIBUTE_ORDER.includes(attribute) ? attribute : null;
}

/**
 * Au niveau 3 et au-dessus, le signe ajoute 10 à l'Initial de sa caractéristique.
 * Changer de signe déplace ce bonus. Descendre sous le niveau 3 le retire.
 */
export async function syncSignAttributeBonus(actor) {
  if (!actor?.system?.attributes || !actor.id) return;
  if (syncing.has(actor.id)) return;
  if (!game.user.isGM && !actor.isOwner) return;

  const level = Number(actor.system.details?.level ?? 0);
  const nextAttribute = level >= 3
    ? signLevel3Attribute(actor.getSign())
    : null;
  const stored = actor.getFlag("sdp", "signAttributeBonus");
  const storedAttribute = stored?.attribute || null;
  const storedAmount = Number(stored?.amount ?? SIGN_LEVEL3_BONUS);

  if (
    storedAttribute === nextAttribute
    && (!nextAttribute || storedAmount === SIGN_LEVEL3_BONUS)
  ) {
    return;
  }

  syncing.add(actor.id);

  try {
    const updates = {};

    if (storedAttribute && storedAttribute !== nextAttribute) {
      const current = SdpActor.getPersistedAttributeInitial(actor, storedAttribute);
      updates[`system.attributes.${storedAttribute}.initial`] = Math.max(
        0,
        current - storedAmount
      );
    }

    if (nextAttribute && nextAttribute !== storedAttribute) {
      const current = updates[`system.attributes.${nextAttribute}.initial`]
        ?? SdpActor.getPersistedAttributeInitial(actor, nextAttribute);
      updates[`system.attributes.${nextAttribute}.initial`] = Number(current) + SIGN_LEVEL3_BONUS;
    }

    if (nextAttribute) {
      updates["flags.sdp.signAttributeBonus"] = {
        attribute: nextAttribute,
        amount: SIGN_LEVEL3_BONUS
      };
    } else if (stored) {
      updates["flags.sdp.-=signAttributeBonus"] = null;
    }

    if (Object.keys(updates).length) {
      await actor.update(updates);
    }
  } finally {
    syncing.delete(actor.id);
  }
}
