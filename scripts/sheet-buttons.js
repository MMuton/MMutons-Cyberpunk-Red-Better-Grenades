import { throwGrenade, fireFromLauncher, isLauncher } from "./throw.js";

const isGrenade = (item) => item?.type === "ammo" && item.system.variety === "grenade";

function makeButton(itemId, title, onClick, extraClass = "") {
    const button = document.createElement("a");
    button.className = `item-action grenade-throw-button ${extraClass}`.trim();
    button.dataset.itemId = itemId;
    button.title = title;
    button.innerHTML = `<i class="fas fa-bomb"></i>`;
    button.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        await onClick();
    });
    return button;
}

function findRows(container, itemId, prefix = "") {
    const selector = `[data-item-id="${CSS.escape(itemId)}"]`;
    return [...container.querySelectorAll(`${prefix}${selector}`)]
        .filter((el) => !el.classList.contains("grenade-throw-button") && !el.parentElement.closest(selector));
}

const hasButton = (el) => !!el.querySelector(".grenade-throw-button");
const iconLink = (row, icon) => row.querySelector(`.${icon}`)?.closest("a, button") ?? null;

function addLauncherButtons(app, root) {
    for (const weapon of app.actor.items.filter(isLauncher)) {
        let rows = findRows(root, weapon.id, ".weapon-grid");
        const fightTab = root.querySelector('.tab[data-tab="fight"]');
        if (!rows.length && fightTab) rows = findRows(fightTab, weapon.id);
        for (const row of rows) {
            if (hasButton(row)) continue;
            const button = makeButton(weapon.id, `Fire ${weapon.name}`, () => fireFromLauncher(app.actor, weapon.id), "mmg-launcher-button");
            (row.querySelector(".weapon-name") ?? row.querySelector(".item-name") ?? row).append(button);
        }
    }
}

function addGearButtons(app, gearTab) {
    for (const item of app.actor.items.filter(isGrenade)) {
        for (const row of findRows(gearTab, item.id)) {
            if (hasButton(row)) continue;
            const button = makeButton(item.id, `Throw ${item.name}`, () => throwGrenade(app.actor, item.id));
            const split = iconLink(row, "fa-scissors");
            const actions = row.querySelector(".gear-actions");
            const trash = iconLink(row, "fa-trash-can") ?? iconLink(row, "fa-trash");
            if (split) split.after(button);
            else if (actions) actions.prepend(button);
            else if (trash) trash.before(button);
            else row.append(button);
        }
    }
}

function addMookButtons(app, list) {
    for (const item of app.actor.items.filter(isGrenade)) {
        if (list.querySelector(`.grenade-throw-button[data-item-id="${CSS.escape(item.id)}"]`)) continue;
        const [link] = findRows(list, item.id);
        link?.after(makeButton(item.id, `Throw ${item.name}`, () => throwGrenade(app.actor, item.id), "mmg-mook-button"));
    }
}

export function onRenderActorSheet(app, html) {
    if (!app.actor?.isOwner) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    const mookList = root.querySelector(".mook-special-list");
    const gearTab = root.querySelector('.tab[data-tab="gear"]');
    if (mookList) addMookButtons(app, mookList);
    else if (app.actor.type === "mook") addMookButtons(app, root);
    else if (gearTab) addGearButtons(app, gearTab);
    addLauncherButtons(app, root);
}
