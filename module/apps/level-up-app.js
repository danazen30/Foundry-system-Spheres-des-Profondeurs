import {
  presentRollToMessage
} from "../system/dice-utils.js";
import { syncSignAttributeBonus } from "../actors/sign-attribute-bonus.js";

const { ApplicationV2 } = foundry.applications.api;
const { HandlebarsApplicationMixin } = foundry.applications.api;

export class LevelUpApp extends HandlebarsApplicationMixin(ApplicationV2) {


  constructor(actor, level, options = {}) {
  super();
  this.options.window.title =
  game.i18n.localize("SDP.LevelUp");
  this.actor = actor;
  this.level = level;
  this.throughLevel = options.throughLevel ?? null;
  this.baseHP = 0;
  this.hasRolledBase = false;
  this.baseRolling = false;
  this.signHP = 0;
  this.hasChosenSign = false;
  this.signRolling = false;
  this._claimingBase = false;
  this._claimingSign = false;

const sign = actor.getSign();
const levelData = sign?.system.levels?.[level];

this.signDice = levelData?.hp || null;
this._restorePending();

this._actorHook = Hooks.on("updateActor", (doc, update) => {
  if (doc.id !== this.actor.id) return;
  if (!update.flags?.sdp?.pendingLevelUp) return;
  this._restorePending();
  if (this.rendered) this.render();
});
}

async close(options) {
  if (this._actorHook != null) {
    Hooks.off("updateActor", this._actorHook);
    this._actorHook = null;
  }
  return super.close(options);
}

_readPending() {
  const pending = this.actor.getFlag("sdp", "pendingLevelUp");
  if (!pending || Number(pending.level) !== Number(this.level)) return null;
  return pending;
}

_restorePending() {
  const pending = this._readPending();
  if (!pending) return;

  if (pending.baseChosen) {
    this.baseHP = Number(pending.baseHP) || 0;
    this.hasRolledBase = true;
    this.baseRolling = false;
  } else {
    this.baseRolling = !!pending.baseRolling;
  }

  if (pending.signChosen) {
    this.signHP = Number(pending.signHP) || 0;
    this.hasChosenSign = true;
    this.signRolling = false;
  } else {
    this.signRolling = !!pending.signRolling;
  }
}

async _writePending(patch) {
  const pending = this._readPending() ?? {};
  await this.actor.setFlag("sdp", "pendingLevelUp", {
    ...pending,
    ...patch,
    level: Number(this.level)
  });
}

async _claim(part) {
  const isBase = part === "base";
  const chosen = isBase ? this.hasRolledBase : this.hasChosenSign;
  const rolling = isBase ? this.baseRolling : this.signRolling;
  const claimKey = isBase ? "_claimingBase" : "_claimingSign";
  if (this[claimKey] || chosen || rolling) return false;

  const pending = this._readPending();
  const chosenKey = isBase ? "baseChosen" : "signChosen";
  const rollingKey = isBase ? "baseRolling" : "signRolling";
  if (pending?.[chosenKey] || pending?.[rollingKey]) return false;

  this[claimKey] = true;
  if (isBase) this.baseRolling = true;
  else this.signRolling = true;
  this._lockPart(part);

  try {
    await this._writePending({ [rollingKey]: true });
  } catch (error) {
    this[claimKey] = false;
    if (isBase) this.baseRolling = false;
    else this.signRolling = false;
    if (this.rendered) this.render();
    throw error;
  }

  return true;
}

async _release(part) {
  const isBase = part === "base";
  if (isBase) {
    this._claimingBase = false;
    this.baseRolling = false;
  } else {
    this._claimingSign = false;
    this.signRolling = false;
  }
  await this._writePending({
    [isBase ? "baseRolling" : "signRolling"]: false
  });
  if (this.rendered) this.render();
}

async _commit(part, value) {
  const total = Math.max(0, Number(value) || 0);
  if (part === "base") {
    this.baseHP = total;
    this.hasRolledBase = true;
    this.baseRolling = false;
    this._claimingBase = false;
    await this._writePending({
      baseChosen: true,
      baseHP: total,
      baseRolling: false
    });
  } else {
    this.signHP = total;
    this.hasChosenSign = true;
    this.signRolling = false;
    this._claimingSign = false;
    await this._writePending({
      signChosen: true,
      signHP: total,
      signRolling: false
    });
  }
  if (this.rendered) this.render();
}

  static DEFAULT_OPTIONS = {
    id: "level-up-app",
    window: {
      title: "Level Up",
      resizable: true
    },
    position: {
      width: 400,
      height: 480
    }
  };

  static PARTS = {
    main: {
      template: "systems/sdp/templates/dialogs/level-up.hbs"
    }
  };

  static LAYOUT = {
    template: "templates/applications/window.hbs",
    parts: ["main"]
  };

  async _prepareContext() {

    const dice = this._getHealthDice(this.level);
const average = Math.floor(this._getDiceMax(dice) / 2);

// 🔥 SIGN
const sign = this.actor.getSign();

console.log("SIGN DEBUG:", sign);
console.log("LEVEL:", this.level);
console.log("LEVELS RAW:", sign?.system.levels);

const levelData = sign?.system.levels?.[this.level];

console.log("LEVEL DATA:", levelData);

let signDice = this.signDice;
let signAverage = null;

if (signDice) {
  const max = Number(signDice.split("d")[1]);
  signAverage = Math.floor(max / 2);
}
console.log("SIGN DICE TEMPLATE:", signDice);
return {
  level: this.level,
  dice,
  average,
  signDice,
  signAverage,
  isGM: game.user.isGM,
  baseLocked: this.hasRolledBase,
  baseRolling: this.baseRolling,
  baseHP: this.baseHP,
  signLocked: this.hasChosenSign,
  signRolling: this.signRolling,
  signHP: this.signHP
};
  }

  _lockPart(part) {
    this.element
      ?.querySelectorAll(`[data-level-part="${part}"] button, [data-level-part="${part}"] input`)
      .forEach(el => { el.disabled = true; });
  }

  _readManual(part) {
    const input = this.element?.querySelector(`[data-manual="${part}"]`);
    const value = Math.floor(Number(input?.value));
    if (!Number.isFinite(value) || value < 0) {
      ui.notifications.warn(game.i18n.localize("SDP.ManualResultInvalid"));
      return null;
    }
    return value;
  }

  _onRender(context, options) {
  super._onRender(context, options);

  const root = this.element;

  root.querySelector('[data-action="roll"]')?.addEventListener("click", async () => {

  if (!(await this._claim("base"))) return;

  try {
    const dice = this._getHealthDice(this.level);
    const roll = new Roll(dice);
    await roll.evaluate();

    await presentRollToMessage(roll, {
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: `${game.i18n.localize("SDP.LevelHP")} (${dice})`
    });

    await this._commit("base", roll.total);
  } catch (error) {
    console.error(error);
    await this._release("base");
  }

});

  root.querySelector('[data-action="average"]')?.addEventListener("click", async () => {

  if (!(await this._claim("base"))) return;
  const dice = this._getHealthDice(this.level);
  await this._commit("base", Math.floor(this._getDiceMax(dice) / 2));

});

  root.querySelector('[data-action="manual-base"]')?.addEventListener("click", async () => {

  if (!game.user.isGM) return;
  const value = this._readManual("base");
  if (value === null) return;
  if (!(await this._claim("base"))) return;
  await this._commit("base", value);

});

root.querySelector('[data-action="sign-roll"]')?.addEventListener("click", async () => {

  if (!(await this._claim("sign"))) return;

  try {
    const roll = new Roll(this.signDice);
    await roll.evaluate();

    await presentRollToMessage(roll, {
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: `${game.i18n.localize("SDP.SignHP")} (${this.signDice})`
    });

    await this._commit("sign", roll.total);
  } catch (error) {
    console.error(error);
    await this._release("sign");
  }

});

root.querySelector('[data-action="sign-average"]')?.addEventListener("click", async () => {

  if (!(await this._claim("sign"))) return;
  const max = Number(this.signDice.split("d")[1]);
  await this._commit("sign", Math.floor(max / 2));

});

root.querySelector('[data-action="manual-sign"]')?.addEventListener("click", async () => {

  if (!game.user.isGM) return;
  const value = this._readManual("sign");
  if (value === null) return;
  if (!(await this._claim("sign"))) return;
  await this._commit("sign", value);

});

root.querySelector('[data-action="confirm"]').addEventListener("click", async () => {
  await this._applyLevel("confirm");
});

}

  _getHealthDice(level) {
    if (level === 0) return "1d4";
    if (level === 1) return "1d4";
    if (level === 2) return "1d6";
    if (level === 3) return "1d8";
    if (level === 4) return "2d4";
    if (level === 5) return "2d6";
    return "1d4";
  }

  _getDiceMax(dice) {
    return Number(dice.split("d")[1]);
  }

async _applyLevel(choice) {

  const actor = this.actor;
  const level = this.level;

  if (choice !== "confirm") return;

  if (!this.hasRolledBase) {
    ui.notifications.warn(
  game.i18n.localize("SDP.ChooseBaseHPFirst")
);
    return;
  }

  if (this.signDice && !this.hasChosenSign) {
    ui.notifications.warn(
  game.i18n.localize("SDP.ChooseSignHPFirst")
);
    return;
  }

  const baseHP = this.baseHP;
  const signHP = this.signHP || 0;

  console.log("BASE HP:", baseHP);
  console.log("SIGN HP:", signHP);

  const hpGain = baseHP + signHP;

  const updates = {};

  updates["system.health.levelBonus"] =
    (actor.system.health?.levelBonus ?? 0) + hpGain;

  const currentLevel = Number(actor.system.details?.level ?? 0);
  updates["system.details.level"] = Math.max(currentLevel, level);

  const progression = foundry.utils.deepClone(
    actor.system.details?.levelProgression ?? []
  );

const sign = this.actor.getSign();
const levelData = sign?.system.levels?.[level];

progression.push({
  level,

  hp: hpGain,

  hitDice: this._getHealthDice(level),
  hpRoll: baseHP,
  signHP,
  signDice: this.signDice || null,

  damageBonus: levelData?.damageBonus || 0,
  inspirationDice: levelData?.inspirationDice || null

});

  updates["system.details.levelProgression"] = progression;
  updates["flags.sdp.-=pendingLevelUp"] = null;

  console.log("UPDATES:", updates);

  await actor.update(updates);
  await syncSignAttributeBonus(actor);

  console.log("LEVEL APPLIED:", level);

  this.close();

  const nextLevel = this.throughLevel == null
    ? game.sdp.level.getNextPendingLevel(actor)
    : game.sdp.level.getNextMissingLevel(actor, this.throughLevel);

  if (nextLevel === null) return;

  const next = new LevelUpApp(actor, nextLevel, {
    throughLevel: this.throughLevel
  });
  next.render(true);
}

}