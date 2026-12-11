import { presentRollToMessage } from "../system/dice-utils.js";
import {
  CREATURE_TRAIT_KEYS,
  getTraitIndexTotal
} from "../system/creature-trait-utils.js";
import { getActorItemDisplayName, getLocalizedItemName } from "../system/item-localization.js";
import { syncSignAttributeBonus } from "./sign-attribute-bonus.js";

const { ApplicationV2 } = foundry.applications.api;
const { HandlebarsApplicationMixin } = foundry.applications.api;

function levelData(sign, level) {
  const levels = sign?.system?.levels ?? {};
  return levels[level] ?? levels[String(level)] ?? null;
}

function hpFormula(sign, level) {
  const formula = String(levelData(sign, level)?.hp ?? "").trim();
  if (!formula || formula === "0") return "";
  return formula;
}

function sameFormula(left, right) {
  const normalize = (value) => String(value).replace(/\s+/g, "").toLowerCase();
  return normalize(left) === normalize(right);
}

function diceAverage(formula) {
  const text = String(formula).replace(/\s+/g, "");
  let total = 0;
  let matched = false;

  for (const part of text.split("+")) {
    const dice = part.match(/^(\d*)d(\d+)$/i);
    if (dice) {
      matched = true;
      const count = Number(dice[1] || 1);
      const faces = Number(dice[2]);
      total += Math.floor((count * (faces + 1)) / 2);
      continue;
    }

    const flat = Number(part);
    if (part !== "" && Number.isFinite(flat)) {
      matched = true;
      total += flat;
    }
  }

  return matched ? total : 0;
}

function knownSignHp(entry, formula) {
  if (!formula) return { hp: 0, known: true };

  if (entry?.signHP != null && entry.signHP !== "") {
    const stored = Number(entry.signHP);
    if (Number.isFinite(stored)) return { hp: Math.max(0, stored), known: true };
  }

  if (
    entry?.hpRoll != null && entry.hpRoll !== ""
    && entry?.hp != null && entry.hp !== ""
  ) {
    const total = Number(entry.hp);
    const base = Number(entry.hpRoll);
    if (Number.isFinite(total) && Number.isFinite(base)) {
      return { hp: Math.max(0, total - base), known: true };
    }
  }

  return { hp: 0, known: false };
}

function signKey(sign) {
  return typeof sign?.system?.key === "string"
    ? sign.system.key.trim()
    : "";
}

export async function getSignChoices(actor) {
  if (!game.user.isGM) return { choices: [], current: "" };

  const pack = game.packs.get("sdp.sign");
  const choices = [];

  if (pack) {
    const index = await pack.getIndex({ fields: ["name", "system.key"] });
    for (const entry of index) {
      const rawKey = entry.system?.key;
      const key = typeof rawKey === "string"
        ? rawKey.trim()
        : String(rawKey?.value ?? "").trim();
      choices.push({
        uuid: entry.uuid,
        key,
        name: getLocalizedItemName("sign", key, entry.name),
        selected: false
      });
    }
  }

  choices.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));

  const current = actor.getSign();
  let currentValue = "";

  if (current) {
    const sourceId = current.flags?.core?.sourceId ?? "";
    const key = signKey(current);
    const match = choices.find(choice =>
      (sourceId && choice.uuid === sourceId)
      || (key && choice.key === key)
    );

    if (match) {
      match.selected = true;
      currentValue = match.uuid;
    } else {
      choices.unshift({
        uuid: "current",
        key,
        name: getActorItemDisplayName(current),
        selected: true
      });
      currentValue = "current";
    }
  }

  return { choices, current: currentValue };
}

class SignHpDialog extends HandlebarsApplicationMixin(ApplicationV2) {

  static DEFAULT_OPTIONS = {
    id: "sdp-sign-hp",
    window: {
      title: "SDP.SignHP",
      resizable: true
    },
    position: {
      width: 420
    }
  };

  static PARTS = {
    main: {
      template: "systems/sdp/templates/dialogs/sign-change.hbs"
    }
  };

  constructor(actor, levels, resolve) {
    super();
    this.actor = actor;
    this.levels = levels;
    this.results = {};
    this._resolve = resolve;
    this._settled = false;
    this.options.window.title = game.i18n.localize("SDP.SignHP");
  }

  async _prepareContext() {
    return {
      levels: this.levels.map(level => ({
        ...level,
        average: diceAverage(level.formula)
      }))
    };
  }

  _finish(result) {
    if (this._settled) return;
    this._settled = true;
    this._resolve(result);
    this.close();
  }

  async close(options) {
    const closed = await super.close(options);
    if (!this._settled) {
      this._settled = true;
      this._resolve(null);
    }
    return closed;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;

    root.querySelectorAll('[data-action="roll"]').forEach(button => {
      button.addEventListener("click", async () => {
        const level = button.dataset.level;
        const formula = button.dataset.formula;
        const roll = new Roll(formula);
        await roll.evaluate();
        this.results[level] = roll.total;
        root.querySelector(`[data-result="${level}"]`).textContent = roll.total;
        await presentRollToMessage(roll, {
          speaker: ChatMessage.getSpeaker({ actor: this.actor }),
          flavor: `${game.i18n.localize("SDP.SignHP")} (${formula})`
        });
      });
    });

    root.querySelectorAll('[data-action="average"]').forEach(button => {
      button.addEventListener("click", () => {
        const level = button.dataset.level;
        const total = diceAverage(button.dataset.formula);
        this.results[level] = total;
        root.querySelector(`[data-result="${level}"]`).textContent = total;
      });
    });

    root.querySelector('[data-action="confirm"]')?.addEventListener("click", () => {
      const missing = this.levels.some(level => this.results[level.level] == null);
      if (missing) {
        ui.notifications.warn(game.i18n.localize("SDP.ChooseSignHPFirst"));
        return;
      }
      this._finish({ ...this.results });
    });

    root.querySelector('[data-action="cancel"]')?.addEventListener("click", () => {
      this._finish(null);
    });
  }

}

function requestSignHpRolls(actor, levels) {
  if (document.getElementById("sdp-sign-hp")) return Promise.resolve(null);

  return new Promise(resolve => {
    const app = new SignHpDialog(actor, levels, resolve);
    app.render(true);
  });
}

export async function changeActorSign(actor, uuid) {
  if (!game.user.isGM) return false;
  if (document.getElementById("sdp-sign-hp")) return false;

  const oldSign = actor.getSign();
  let newSign = null;

  if (uuid === "current") return true;

  if (uuid) {
    newSign = await fromUuid(uuid);
    if (!newSign || newSign.type !== "sign") {
      ui.notifications.warn(game.i18n.localize("SDP.NoSign"));
      return false;
    }
  }

  if (oldSign && newSign && signKey(oldSign) && signKey(oldSign) === signKey(newSign)) {
    return true;
  }

  const progression = foundry.utils.deepClone(
    actor.system.details?.levelProgression ?? []
  );
  const rollsNeeded = [];
  let hpDelta = 0;
  let unknown = false;

  for (const entry of progression) {
    const level = Number(entry.level);
    const oldFormula = hpFormula(oldSign, level);
    const newFormula = hpFormula(newSign, level);
    const previous = knownSignHp(entry, oldFormula);
    const data = levelData(newSign, level);

    entry.damageBonus = data?.damageBonus || 0;
    entry.inspirationDice = data?.inspirationDice || null;
    entry.signDice = newFormula || null;

    if (sameFormula(oldFormula, newFormula)) {
      entry.signHP = previous.hp;
      continue;
    }

    if (!previous.known) unknown = true;

    const removed = previous.known ? previous.hp : 0;
    hpDelta -= removed;
    entry.hp = Math.max(0, (Number(entry.hp) || 0) - removed);
    entry.signHP = 0;

    if (newFormula) {
      rollsNeeded.push({
        level,
        formula: newFormula
      });
    }
  }

  let rolled = null;
  if (rollsNeeded.length) {
    rolled = await requestSignHpRolls(actor, rollsNeeded);
    if (!rolled) return false;

    for (const level of rollsNeeded) {
      const entry = progression.find(item => Number(item.level) === Number(level.level));
      const gained = Number(rolled[level.level]) || 0;
      if (!entry) continue;
      entry.signHP = gained;
      entry.hp = (Number(entry.hp) || 0) + gained;
      hpDelta += gained;
    }
  }

  const signIds = actor.items
    .filter(item => item.type === "sign")
    .map(item => item.id);

  if (signIds.length) {
    await actor.deleteEmbeddedDocuments("Item", signIds);
  }

  if (newSign) {
    const source = newSign.toObject();
    delete source._id;
    delete source.folder;
    delete source.sort;
    delete source.ownership;
    await actor.createEmbeddedDocuments("Item", [source]);
  }

  const levelBonus = Math.max(
    0,
    (Number(actor.system.health?.levelBonus) || 0) + hpDelta
  );
  const updates = {
    "system.details.levelProgression": progression,
    "system.health.levelBonus": levelBonus
  };

  if (hpDelta < 0) {
    const anatomy = getTraitIndexTotal(
      actor,
      CREATURE_TRAIT_KEYS.particularAnatomy
    );
    if (anatomy <= 0) {
      const newMax = Math.max(0, (Number(actor.system.health?.max) || 0) + hpDelta);
      updates["system.health.value"] = Math.min(
        Number(actor.system.health?.value) || 0,
        newMax
      );
    }
  }

  await actor.update(updates);
  await syncSignAttributeBonus(actor);

  if (unknown) {
    ui.notifications.warn(game.i18n.localize("SDP.SignHpUnknown"));
  }

  return true;
}
