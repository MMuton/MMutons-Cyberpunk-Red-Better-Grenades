import { MODULE_ID, GRENADE_TYPES, TEMPLATES, SKILL_STATS, FAIL_TEXT } from "./constants.js";
import { resolveTargets, deleteTemplates } from "./targets.js";
import { playDetonation, applyFailEffect, hasCybereyes, hasAntiDazzle, hasLevelDamper, getEMPableItems } from "./effects.js";
import { getFlags, isPlayerOwned, statLabel, skillLabel, delegate } from "./utils.js";
import { setCardState } from "./state.js";
import { detonateEmpty } from "./damage.js";

export function checkBase(actor, skillName) {
    const skill = actor.items.find((i) => i.type === "skill" && i.name === skillName);
    const statKey = skill?.system?.stat || SKILL_STATS[skillName] || "will";
    const stat = Number(actor.system?.stats?.[statKey]?.value ?? 0);
    const level = Number(skill?.system?.level ?? 0);
    return { statKey, stat, level, base: stat + level };
}

export async function rollCPRd10() {
    const first = (await new Roll("1d10").evaluate()).total;
    let crit = 0;
    if (first === 10 || first === 1) crit = (await new Roll("1d10").evaluate()).total;
    const value = first === 10 ? first + crit : first === 1 ? first - crit : first;
    const label = first === 10 ? `10+${crit}` : first === 1 ? `1−${crit}` : `${first}`;
    return { value, label, first };
}

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ResistanceApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        classes: ["mmg-app", "mmg-resistance-app"],
        window: { icon: "fas fa-shield-virus", resizable: true },
        position: { width: 560, height: "auto" }
    };

    static PARTS = {
        dialog: { template: TEMPLATES.resistanceDialog }
    };

    constructor(data, resolve) {
        super({
            id: ResistanceApp.idFor(data),
            window: { title: `${data.grenadeName}: Resistance Checks` }
        });
        this.data = data;
        this._resolve = resolve;
        this.rolls = {};
    }

    static idFor(data) {
        return `mmg-resistance-${data.messageId}`;
    }

    static prompt(data) {
        const open = foundry.applications.instances.get(ResistanceApp.idFor(data));
        if (open) {
            open.bringToFront();
            return Promise.resolve(null);
        }
        return new Promise((resolve) => new ResistanceApp(data, resolve).render({ force: true }));
    }

    async _prepareContext(options) {
        return this.data;
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        const dialog = this.element.querySelector(".mmg-resistance");

        delegate(dialog, "click", ".mmg-sheet-link", (event, link) => {
            canvas.tokens.get(link.dataset.tokenId)?.actor?.sheet?.render(true);
        });
        delegate(dialog, "change", ".mmg-decision", (event, box) => {
            if (box.checked) this._setDecision(box.closest(".mmg-target-row"), box.value);
        });
        delegate(dialog, "click", ".mmg-roll-one", (event, link) => this._rollRow(link.closest(".mmg-target-row")));
        delegate(dialog, "click", ".mmg-roll-all", async () => {
            for (const row of this._rows()) {
                if (!this._decisionFor(row)) await this._rollRow(row);
            }
        });
        delegate(dialog, "click", ".mmg-mark-all", (event, button) => {
            for (const row of this._rows()) this._setDecision(row, button.dataset.mark);
        });
        delegate(dialog, "click", ".mmg-apply", () => this._submit());
        delegate(dialog, "click", ".mmg-cancel", () => this.close());
    }

    _rows() {
        return this.element.querySelectorAll(".mmg-target-row[data-token-id]");
    }

    _decisionFor(row) {
        return row.querySelector(".mmg-decision:checked")?.value ?? null;
    }

    _setDecision(row, which) {
        row.querySelectorAll(".mmg-decision").forEach((b) => { b.checked = b.value === which; });
        row.classList.remove("mmg-undecided");
    }

    async _rollRow(row) {
        const target = this.data.targets.find((t) => t.tokenId === row.dataset.tokenId);
        if (!target) return;
        const d10 = await rollCPRd10();
        const total = target.base + d10.value;
        const passed = total > this.data.dv;
        this.rolls[target.tokenId] = { total, detail: `${target.base} + ${d10.label}` };
        const out = row.querySelector(".mmg-roll-result");
        out.textContent = `${total}`;
        out.title = `${target.baseLabel} + d10 (${d10.label}) = ${total} vs DV ${this.data.dv}`;
        out.classList.toggle("roll-success", passed);
        out.classList.toggle("roll-failure", !passed);
        this._setDecision(row, passed ? "pass" : "fail");
    }

    async _submit() {
        const decisions = {};
        let undecided = 0;
        for (const row of this._rows()) {
            const d = this._decisionFor(row);
            decisions[row.dataset.tokenId] = d;
            if (!d) { undecided++; row.classList.add("mmg-undecided"); }
        }
        if (undecided) {
            const ok = await DialogV2.confirm({
                window: { title: "Unmarked targets" },
                content: `<p>${undecided} target(s) have neither Pass nor Fail ticked. They will be skipped. Continue?</p>`,
                rejectClose: false
            });
            if (!ok) return;
        }
        this._resolve?.({ decisions, rolls: this.rolls });
        this._resolve = null;
        await this.close();
    }

    _onClose(options) {
        super._onClose(options);
        this._resolve?.(null);
        this._resolve = null;
    }
}

function targetNote(actor, onFail, variety) {
    if (variety === "teargas" && hasCybereyes(actor)) return { note: "Cybereyes: immune", preset: "pass" };
    if (variety === "teargas" && hasAntiDazzle(actor)) return { note: "Has Anti-Dazzle", preset: null };
    if (onFail === "flashbang") {
        const notes = [];
        if (hasAntiDazzle(actor)) notes.push("Anti-Dazzle");
        if (hasLevelDamper(actor)) notes.push("Level Damper");
        return { note: notes.length ? `Has ${notes.join(" + ")}` : "", preset: null };
    }
    if (onFail === "emp") {
        const n = getEMPableItems(actor).length;
        return { note: n ? `${n} EMP-able item(s)` : "No EMP-able electronics", preset: null };
    }
    return { note: "", preset: null };
}

export async function resolveResistance(message) {
    if (!game.user.isGM) return ui.notifications.error("Only GMs can resolve resistance checks");
    const f = getFlags(message);
    const sourceId = f.sourceMessageId ?? message.id;
    const sourceFlags = getFlags(game.messages.get(sourceId));
    const variety = f.variety ?? sourceFlags.variety;
    const grenadeName = f.grenadeName ?? sourceFlags.grenadeName;
    const cfg = GRENADE_TYPES[variety];
    if (!cfg?.resist) return;

    const { templates, tokens, fallback } = resolveTargets(sourceId);
    if (fallback) ui.notifications.warn("No blast template found, using your selected tokens.");
    if (!tokens.length && fallback) return ui.notifications.warn("No blast template and no tokens selected.");
    if (!tokens.length) return detonateEmpty(message, templates, cfg.effects, grenadeName);

    const damage = f.damage ?? 0;
    const targets = tokens.map((token) => {
        const actor = token.actor;
        const b = checkBase(actor, cfg.resist.skill);
        const { note, preset } = targetNote(actor, cfg.onFail, variety);
        const isPC = isPlayerOwned(actor);
        return {
            tokenId: token.id,
            name: token.name,
            img: token.document.texture?.src || actor.img,
            isPC,
            typeLabel: isPC ? "PC" : "NPC",
            base: b.base,
            baseLabel: `${statLabel(b.statKey)} ${b.stat} + ${skillLabel(cfg.resist.skill)} ${b.level}`,
            note,
            preset
        };
    });

    const result = await ResistanceApp.prompt({
        messageId: message.id,
        grenadeName,
        dv: cfg.resist.dv,
        skill: skillLabel(cfg.resist.skill),
        failText: cfg.onFail === "damage" ? `${damage} direct damage (ignores armor)` : FAIL_TEXT[cfg.onFail],
        targets
    });
    if (!result) return;

    await playDetonation(templates, cfg.effects);

    const rows = [];
    for (const t of targets) {
        const token = canvas.tokens.get(t.tokenId);
        const decision = result.decisions[t.tokenId];
        const roll = result.rolls[t.tokenId];
        let effect = "";
        if (decision === "fail" && token?.actor) {
            effect = await applyFailEffect(token.actor, token, cfg.onFail, { damage });
        } else if (decision === "pass") {
            effect = "No effect";
        } else {
            effect = "Skipped";
        }
        rows.push({ ...t, decision, roll: roll?.total ?? "", rollDetail: roll?.detail ?? "", effect });
    }

    const content = await foundry.applications.handlebars.renderTemplate(TEMPLATES.resistanceSummary, {
        grenadeName,
        subtitle: `DV ${cfg.resist.dv} ${skillLabel(cfg.resist.skill)}`,
        rows
    });
    await ChatMessage.create({ speaker: { alias: skillLabel(cfg.resist.skill) }, content, flags: { [MODULE_ID]: { kind: "summary" } } });

    await deleteTemplates(templates);
    await setCardState(message, { applied: true, detonated: true });
}
