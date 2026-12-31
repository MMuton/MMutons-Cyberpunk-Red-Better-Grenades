import { GRENADE_TYPES, NUMBER_EFFECT_KEYS, TEMPLATES } from "../constants.js";
import { getColors, getEffects, setSetting } from "../settings.js";
import { typeLabel, delegate } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class DefaultGrenadeConfigApplication extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "default-grenade-config",
        classes: ["mmg-app", "default-grenade-config"],
        tag: "form",
        window: { title: "Customize Default Grenades", icon: "fas fa-sliders", resizable: true },
        position: { width: 560, height: "auto" },
        form: { handler: DefaultGrenadeConfigApplication.#onSubmit, closeOnSubmit: true }
    };

    static PARTS = {
        config: { template: TEMPLATES.defaultConfig }
    };

    #tabs = new foundry.applications.ux.Tabs({
        navSelector: "nav.mmg-config-tabs",
        contentSelector: "section.mmg-config-content",
        initial: "colors",
        callback: () => this.setPosition({ height: "auto" })
    });

    async _prepareContext(options) {
        const colors = getColors();
        return {
            colorList: Object.keys(GRENADE_TYPES).map((key) => ({ key, label: typeLabel(key), value: colors[key] })),
            effects: getEffects()
        };
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        this.#tabs.bind(this.element);
        delegate(this.element.querySelector(".mmg-config"), "click", "button.file-picker", (event, button) => this.#browse(button));
    }

    #browse(button) {
        const input = this.element.querySelector(`[name="${button.dataset.target}"]`);
        const FilePicker = foundry.applications.apps.FilePicker.implementation;
        new FilePicker({
            type: button.dataset.type,
            current: input.value,
            callback: (path) => { input.value = path; }
        }).render({ force: true });
    }

    static async #onSubmit(event, form, formData) {
        const data = foundry.utils.expandObject(formData.object);
        const effects = getEffects();
        for (const [key, value] of Object.entries(data.effects ?? {})) {
            effects[key] = NUMBER_EFFECT_KEYS.has(key) ? (parseFloat(value) || 0) : (value ?? "");
        }
        await setSetting("templateColors", { ...getColors(), ...(data.colors ?? {}) });
        await setSetting("effects", effects);
    }
}
