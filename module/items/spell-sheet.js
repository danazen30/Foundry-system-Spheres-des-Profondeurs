import { SdpItemSheet } from "./item-sheet.js";
import {
  MEMORIZATION_XP_PER_MAGIC,
  defaultMagicCount,
  memorizationXpCost,
  resolveMagicCount
} from "./spell-memorization.js";

function normalizeOvercastEffects(raw) {
  if (Array.isArray(raw)) {
    return foundry.utils.duplicate(raw).map(normalizeOvercastEffectEntry);
  }

  if (raw && typeof raw === "object") {
    return Object.keys(raw)
      .sort((a, b) => Number(a) - Number(b))
      .map((key) => raw[key])
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => normalizeOvercastEffectEntry(foundry.utils.duplicate(entry)));
  }

  return [];
}

function normalizeOvercastEffectEntry(entry = {}) {
  return {
    label: entry.label ?? "",
    start:
      entry.start !== undefined && entry.start !== null && entry.start !== ""
        ? String(entry.start)
        : "0",
    value:
      entry.value !== undefined && entry.value !== null
        ? String(entry.value)
        : "1"
  };
}

export class SdpSpellSheet extends SdpItemSheet {

  constructor(...args) {

    super(...args);

    this.activeTab = "details";

  }

  static PARTS = {
    sheet: {
      template:
        "systems/sdp/templates/items/spell-sheet.hbs"
    }
  };

  async _prepareContext() {

    const context =
      await super._prepareContext();

    context.durationOptions = [
  {
    value: "round",
    label:
      game.i18n.localize(
        "SDP.DurationRound"
      )
  },
  {
    value: "minute",
    label:
      game.i18n.localize(
        "SDP.DurationMinute"
      )
  },
  {
    value: "hour",
    label:
      game.i18n.localize(
        "SDP.DurationHour"
      )
  },
  {
    value: "instant",
    label:
      game.i18n.localize(
        "SDP.DurationInstant"
      )
  }
];

    context.overcastSpecialEffects =
      normalizeOvercastEffects(
        this.document.system.overcastSpecialEffects?.value
      );

    const magicCount = resolveMagicCount(this.document);
    context.system.magicCount = { value: magicCount };
    context.memorizationCost = memorizationXpCost(magicCount);
    context.memorizationXpPerMagic = MEMORIZATION_XP_PER_MAGIC;

    context.system.ignoreArmor =
      !!this.document.system.ignoreArmor;

    const allowedDamageTypes = Object.keys(
      CONFIG.SDP?.damageTypes || {
        slashing: true,
        piercing: true,
        bludgeoning: true,
        ethereal: true,
        special: true
      }
    );
    const currentDamageType =
      this.document.system.damageType || "special";
    context.system.damageType = allowedDamageTypes.includes(currentDamageType)
      ? currentDamageType
      : "special";

    context.damageTypeOptions = allowedDamageTypes.map((value) => ({
      value,
      label: game.i18n.localize(
        CONFIG.SDP?.damageTypes?.[value] || `SDP.DamageType${value}`
      )
    }));

    const mode =
      this.document.system.hitLocationMode?.value || "random";
    context.system.hitLocationMode = { value: mode };

    const fixed =
      this.document.system.fixedHitLocation?.value || "body";
    context.system.fixedHitLocation = { value: fixed };

    const humanoid =
      CONFIG.SDP.hitLocationProfiles?.humanoid?.locations || {};

    const logicalZones = [
      { value: "arm", label: "SDP.InjuryLocationArm" },
      { value: "leg", label: "SDP.InjuryLocationLeg" }
    ];

    const precise = Object.entries(humanoid).map(
      ([value, data]) => ({
        value,
        label: data.label || value
      })
    );

    // head, body, then arm/leg (50/50 side), then precise L/R if wanted
    const headBody = precise.filter(o =>
      o.value === "head" || o.value === "body"
    );
    const limbs = precise.filter(o =>
      o.value !== "head" && o.value !== "body"
    );

    context.hitLocationOptions = [
      ...headBody,
      ...logicalZones,
      ...limbs
    ];

    return context;

  }

  /**
   * Foundry expandObject turns array fields into {0:..., 1:...}.
   * Keep overcast special effects as a real array so they stay visible.
   */
  _processFormData(event, form, formData) {

    const data =
      foundry.utils.expandObject(
        formData.object
      );

    data.system ??= {};

    data.system.overcastSpecialEffects ??= {};
    data.system.overcastSpecialEffects.value =
      normalizeOvercastEffects(
        data.system.overcastSpecialEffects.value
      );

    data.system.concentration ??= {};
    data.system.concentration.value =
      !!data.system.concentration?.value;

    data.system.movable ??= {};
    data.system.movable.value =
      data.system.movable?.value != null
        ? String(data.system.movable.value)
        : "";

    data.system.projectile ??= {};
    data.system.projectile.value =
      !!data.system.projectile?.value;

    data.system.aoe ??= {};
    data.system.aoe.value =
      !!data.system.aoe?.value;

    data.system.lockRange ??= {};
    data.system.lockRange.value =
      !!data.system.lockRange?.value;

    data.system.lockTargets ??= {};
    data.system.lockTargets.value =
      !!data.system.lockTargets?.value;

    data.system.ignoreArmor =
      !!data.system.ignoreArmor;

    data.system.resolveMacro =
      !!data.system.resolveMacro;

    const allowedDamageTypes = Object.keys(
      CONFIG.SDP?.damageTypes || {
        special: true
      }
    );
    data.system.damageType = allowedDamageTypes.includes(
      data.system.damageType
    )
      ? data.system.damageType
      : "special";

    data.system.hitLocationMode ??= {};
    data.system.hitLocationMode.value =
      data.system.hitLocationMode?.value === "fixed"
        ? "fixed"
        : "random";

    data.system.fixedHitLocation ??= {};
    data.system.fixedHitLocation.value =
      data.system.fixedHitLocation?.value
        ? String(data.system.fixedHitLocation.value)
        : "body";

    data.system.overcast ??= {};
    data.system.overcast.value =
      !!data.system.overcast?.value;

    data.system.memorized ??= {};
    data.system.memorized.value =
      !!data.system.memorized?.value;

    data.system.magicCount ??= {};
    const rawCount = Number(data.system.magicCount.value);
    data.system.magicCount.value = Number.isFinite(rawCount)
      ? Math.max(0, Math.floor(rawCount))
      : 0;

    const previousType = this.document.system.magicType?.value || "minor";
    const nextType = data.system.magicType?.value || previousType;
    if (
      nextType !== previousType
      && data.system.magicCount.value === defaultMagicCount(previousType)
    ) {
      data.system.magicCount.value = defaultMagicCount(nextType);
    }

    return data;

  }

  _onRender(context, options) {

    super._onRender(
      context,
      options
    );

    const root =
      this.getRoot();

    const modeSelect =
      root.querySelector("[data-spell-hit-location-mode]");
    const fixedGroup =
      root.querySelector(".spell-fixed-hit-location");

    modeSelect?.addEventListener("change", () => {
      if (!fixedGroup) return;
      fixedGroup.style.display =
        modeSelect.value === "fixed" ? "" : "none";
    });

    const magicCountInput =
      root.querySelector("[data-memorization-magics]");
    const costInput =
      root.querySelector("[data-memorization-cost]");

    magicCountInput?.addEventListener("input", () => {
      if (!costInput) return;
      const xp = Number(costInput.dataset.xpPerMagic) || MEMORIZATION_XP_PER_MAGIC;
      const count = Math.max(0, Math.floor(Number(magicCountInput.value) || 0));
      costInput.value = `${count * xp} XP`;
    });

    // =========================
    // ADD OVERCAST
    // =========================

    const addBtn =
      root.querySelector(
        ".add-overcast-special"
      );

    if (addBtn) {

      addBtn.addEventListener(
        "click",
        async () => {

          const effects =
            normalizeOvercastEffects(
              this.document.system
                .overcastSpecialEffects
                ?.value
            );

          effects.push({
            label:
  game.i18n.localize(
    "SDP.NewEffect"
  ),
            start: "0",
            value: "1"
          });

          await this.document.update({
            "system.overcastSpecialEffects.value":
              effects
          });

        }
      );

    }

    // =========================
    // REMOVE OVERCAST
    // =========================

    root.querySelectorAll(
      ".remove-overcast-special"
    ).forEach(btn => {

      btn.addEventListener(
        "click",
        async (event) => {

          const index =
            Number(
              event.currentTarget
                .closest(
                  ".overcast-special-item"
                )
                .dataset.index
            );

          const effects =
            normalizeOvercastEffects(
              this.document.system
                .overcastSpecialEffects
                ?.value
            );

          effects.splice(index, 1);

          await this.document.update({
            "system.overcastSpecialEffects.value":
              effects
          });

        }
      );

    });

  }

}
