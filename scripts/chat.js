import { GRENADE_TYPES } from "./constants.js";
import { getFlags, delegate } from "./utils.js";
import { placeTemplateForMessage } from "./placement.js";
import { rollDamage, announceEffect, applyDamageFromMessage, applyAcid } from "./damage.js";
import { resolveResistance } from "./resistance.js";
import { runAsGM } from "./socket.js";

const GM_ACTIONS = new Set(["gm-apply"]);

function setButton(html, action, { disabled, label } = {}) {
    for (const btn of html.querySelectorAll(`[data-mmg-action="${action}"]`)) {
        if (disabled !== undefined) {
            btn.disabled = disabled;
            btn.classList.toggle("disabled", disabled);
        }
        const text = btn.querySelector(".mmg-label");
        if (label && text) text.textContent = label;
    }
}

function applyState(html, flags) {
    const state = flags.state ?? {};
    const cfg = GRENADE_TYPES[flags.variety];

    if (flags.kind === "gm" && state.applied) {
        setButton(html, "gm-apply", { disabled: true, label: "✓ Applied" });
    }
    if (flags.kind === "throw") {
        if (state.detonated) setButton(html, "activate-special", { disabled: true, label: "✓ Effect Activated" });
        if (cfg?.mode === "smoke" && state.smokeActive) setButton(html, "activate-smoke", { disabled: true, label: "✓ Smoke Active" });
        const showClear = (cfg?.mode === "smoke" && state.smokeActive) || (cfg?.mode === "special" && state.detonated && !state.smokeCleared);
        html.querySelectorAll(".mmg-when-active").forEach((el) => el.classList.toggle("mmg-hide", !showClear));
    }
}

function handleLegacyCard(html, flags) {
    if (flags.gmOnlyCard && !game.user.isGM) html.classList.add("mmg-hide");
    for (const btn of html.querySelectorAll("button[data-action], .grenade-apply-damage-btn, .grenade-apply-resistance-btn")) {
        btn.disabled = true;
        btn.classList.add("disabled");
        btn.title = "Created by an older version of Better Grenades. Throw again to use the new card.";
    }
}

export function onRenderChatMessage(message, html) {
    const flags = getFlags(message);
    if (!flags.kind) {
        if (flags.isGrenadeCard || flags.isGMDamageCard || flags.isGMResistanceCard || flags.gmOnlyCard) handleLegacyCard(html, flags);
        return;
    }

    if (flags.gmOnlyCard && !game.user.isGM) {
        html.classList.add("mmg-hide");
        return;
    }
    if (!game.user.isGM) html.querySelectorAll(".mmg-gm-only").forEach((el) => el.remove());

    applyState(html, flags);

    delegate(html, "click", ".grenade-dv-toggle", (event, button) => {
        event.preventDefault();
        const table = button.parentElement.querySelector(".grenade-dv-table");
        const hidden = table.classList.toggle("mmg-hide");
        const icon = button.querySelector("i");
        icon.classList.toggle("fa-chevron-down", hidden);
        icon.classList.toggle("fa-chevron-up", !hidden);
    });

    delegate(html, "click", "[data-mmg-toggle]", (event, toggle) => {
        event.preventDefault();
        html.querySelectorAll(`.${toggle.dataset.mmgToggle}`).forEach((el) => el.classList.toggle("hide"));
    });

    delegate(html, "click", "[data-mmg-action]", (event, button) => onAction(event, button, message));
}

async function onAction(event, button, message) {
    event.preventDefault();
    if (button.disabled || button.classList.contains("mmg-busy")) return;
    const action = button.dataset.mmgAction;
    if (GM_ACTIONS.has(action) && !game.user.isGM) return ui.notifications.error("Only the GM can do that.");

    const flags = getFlags(message);

    button.classList.add("mmg-busy");
    try {
        switch (action) {
            case "place-template":
                return await placeTemplateForMessage(message, event);
            case "roll-damage":
                return await rollDamage(message);
            case "announce-effect":
                return await announceEffect(message);
            case "gm-apply":
                if (flags.action === "acid") return await applyAcid(message);
                if (flags.action === "resist") return await resolveResistance(message);
                return await applyDamageFromMessage(message);
            case "activate-smoke":
                return await runAsGM("activateSmoke", message.id);
            case "clear-effects":
                return await runAsGM("clearEffects", message.id);
            case "activate-special":
                return await runAsGM("activateSpecial", message.id);
        }
    } catch (err) {
        console.error(`Better Grenades | "${action}" failed`, err);
        ui.notifications.error(`Grenade action failed: ${err.message}`);
    } finally {
        button.classList.remove("mmg-busy");
    }
}
