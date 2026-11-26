// main.js — boot sequence: wires up the boot screen's buttons and hands
// off to ui_world.js for the ruler-select / dossier / play flow.

document.addEventListener("DOMContentLoaded", () => {

    document.getElementById("newBtn").addEventListener("click", () => {
        showScreen("rulerSelect");
        if (typeof renderRulerSelect === "function") renderRulerSelect();
    });

    document.getElementById("rulerBackBtn").addEventListener("click", () => {
        showScreen("boot");
    });

    document.getElementById("foundOwnLineBtn").addEventListener("click", () => {
        showScreen("realmSelect");
        if (typeof renderRealmSelect === "function") renderRealmSelect();
    });

    const continueBtn = document.getElementById("continueBtn");
    if (hasSavedGame()) {
        continueBtn.disabled = false;
        continueBtn.textContent = "Continue";
    }
    continueBtn.addEventListener("click", () => {
        if (!loadGame()) return;
        showScreen("play");
        renderPlay();
    });

    // Back navigation between the pre-game screens. Each target screen's
    // content is still in the DOM from when it was last rendered forward —
    // showScreen() only toggles which .screen is visible — so no
    // re-render is needed going backward.
    document.getElementById("realmBackBtn").addEventListener("click", () => {
        showScreen("boot");
    });
    document.getElementById("characterBackBtn").addEventListener("click", () => {
        showScreen("realmSelect");
    });

    document.getElementById("mainMenuBtn").addEventListener("click", () => {
        goToMainMenu();
    });

});
