import { TEMPLATES } from "../constants.js";
import { getSpecialConfigs, setSetting } from "../settings.js";
import { delegate } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const BLANK = { name: "New Grenade", color: "#FF69B4", deleteTemplate: true, tileScale: 1, code: "" };

export class SpecialGrenadeCodeApplication extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: "special-grenade-config",
        classes: ["mmg-app", "special-grenade-config"],
        window: { title: "Special Grenade Configuration", icon: "fas fa-code", resizable: true },
        position: { width: 640, height: "auto" }
    };

    static PARTS = {
        config: { template: TEMPLATES.specialConfig }
    };

    async _prepareContext(options) {
        const grenades = Object.entries(getSpecialConfigs()).map(([name, c]) => ({
            name,
            color: c.color || BLANK.color,
            deleteTemplate: c.deleteTemplate !== false,
            tileScale: c.tileScale || 1,
            code: c.code || ""
        }));
        return {
            grenades,
            blank: BLANK,
            builtInGrenades: [
                { name: "Shuriken Grenade", description: "Rolls 3d6 damage separately for each target (any special grenade with \"Shuriken\" in its name)." },
                { name: "EMP and Flashbang", description: "Special grenades named EMP or Flashbang use the standard EMP / Flashbang rules, including the resistance check." }
            ]
        };
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        const config = this.element.querySelector(".special-grenade-config-form");
        const list = config.querySelector(".grenade-list");

        delegate(config, "click", ".add-grenade-btn", () => {
            const template = config.querySelector("template.grenade-entry-template");
            const entry = template.content.firstElementChild.cloneNode(true);
            list.append(entry);
            entry.querySelector(".grenade-name").select();
            this.setPosition({ height: "auto" });
        });
        delegate(config, "click", ".expand-btn", (event, button) => {
            const section = button.closest(".grenade-entry").querySelector(".grenade-code-section");
            section.style.display = section.style.display === "none" ? "" : "none";
            this.setPosition({ height: "auto" });
        });
        delegate(config, "click", ".delete-grenade-btn", (event, button) => {
            button.closest(".grenade-entry").remove();
            this.setPosition({ height: "auto" });
        });
        delegate(config, "click", ".save-config-btn", () => this._saveConfigs());
        delegate(config, "click", ".save-close-btn", async () => {
            await this._saveConfigs();
            await this.close();
        });
    }

    async _saveConfigs() {
        const configs = {};
        for (const entry of this.element.querySelectorAll(".grenade-list .grenade-entry")) {
            const name = entry.querySelector(".grenade-name").value.trim();
            if (!name) continue;
            configs[name] = {
                color: entry.querySelector(".grenade-color").value,
                deleteTemplate: entry.querySelector(".delete-template").checked,
                tileScale: parseFloat(entry.querySelector(".tile-scale").value) || 1,
                code: entry.querySelector(".grenade-code").value
            };
        }
        await setSetting("specialGrenadeConfigs", configs);
        ui.notifications.info("Special grenade configuration saved.");
    }
}
