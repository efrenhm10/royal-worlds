// plague.js — the realm-wide disaster the rest of the court can't
// out-politick: an epidemic, striking on its own schedule, that costs
// something real whichever way it's handled. Separate from the
// player's own personal illness events (events.js) — this one hits the
// whole realm, its lords, and its people.

if (typeof DECISION_EVENTS !== "undefined") {
    DECISION_EVENTS.push({
        id: "plague_reaches_realm",
        chance: 0.035,
        condition: gameState => !gameState.plague || !gameState.plague.active,
        title: "Plague reaches the realm",
        text: gameState => {
            const realm = getRealm(gameState.realmKey);
            return `Word reaches court of fever and black swellings in the port towns — plague, the physicians agree, and it is already moving inland through ${realm.name}. The great lords look to ${gameState.player.name} for an answer before it reaches their own lands.`;
        },
        options: [
            {
                label: "Impose a strict quarantine — closed roads, burned goods (50 gold)",
                apply(gameState) {
                    const player = gameState.player;
                    if ((player.gold || 0) < 50) return "There isn't enough gold on hand to close the roads properly, and the plague spreads unchecked regardless.";
                    player.gold -= 50;
                    gameState.plague = { active: true, year: gameState.year, severity: randInt(2, 4) };
                    getVassals(gameState).forEach(v => { v.levies = Math.max(10, Math.round(v.levies * (0.92 + Math.random() * 0.04))); });
                    gameState.crownAuthority = gameState.crownAuthority || {};
                    gameState.crownAuthority[gameState.realmKey] = (gameState.crownAuthority[gameState.realmKey] || 0) + 3;
                    return `${player.name} shuts the roads and burns suspect goods at the border — ruinously disruptive, loudly resented by the merchants, but it holds the worst of the dying to a handful of towns (-50 gold; levies lightly thinned; real authority shown).`;
                },
            },
            {
                label: "Open the churches, trust to prayer and physicians",
                apply(gameState) {
                    const player = gameState.player;
                    player.piety = (player.piety || 0) + 10;
                    gameState.plague = { active: true, year: gameState.year, severity: randInt(4, 7) };
                    getVassals(gameState).forEach(v => { v.levies = Math.max(10, Math.round(v.levies * (0.82 + Math.random() * 0.08))); });
                    if (Math.random() < 0.3) {
                        player.health = Math.max(10, player.health - randInt(10, 25));
                        return `${player.name} is seen among the sick, praying with them rather than fleeing — the people love it, the Church approves, and the sickness does not spare royalty for the gesture (+10 piety; levies thinned badly; your own health shaken).`;
                    }
                    return `${player.name} is seen among the sick, praying with them rather than fleeing — piety well spent, but the plague burns through the realm regardless (+10 piety; levies thinned badly).`;
                },
            },
            {
                label: "Do nothing — let it pass on its own",
                apply(gameState) {
                    const player = gameState.player;
                    gameState.plague = { active: true, year: gameState.year, severity: randInt(6, 10) };
                    getVassals(gameState).forEach(v => {
                        v.levies = Math.max(10, Math.round(v.levies * (0.75 + Math.random() * 0.1)));
                        if (Math.random() < 0.25) adjustOpinion(v, -8);
                    });
                    gameState.crownAuthority = gameState.crownAuthority || {};
                    gameState.crownAuthority[gameState.realmKey] = (gameState.crownAuthority[gameState.realmKey] || 0) - 5;
                    return `${player.name} spends nothing and orders nothing — the plague burns through unchecked, levies gutted in the worst-hit lands, and more than one vassal will remember a crown that did nothing while their own people died.`;
                },
            },
        ],
    });
}

// Yearly hook: the plague recedes on its own after a year or two,
// regardless of which option was chosen — it was never something any
// single decision could simply end.
function tickPlague(gameState) {
    if (!gameState.plague || !gameState.plague.active) return;
    // The realm's actual people pay for this, not just an abstract levy
    // thinning — severity (set when the plague first struck, per the
    // option chosen) is a real death toll, applied once per year it burns.
    if (typeof setupPopulation === "function") {
        setupPopulation(gameState);
        const before = gameState.population;
        const lossRate = gameState.plague.severity * 0.01;
        gameState.population = Math.max(10, Math.round(gameState.population * (1 - lossRate)));
        if (gameState.population < before) {
            logEvent(`The plague has cost ${getRealm(gameState.realmKey).name} roughly ${formatPopulation(before - gameState.population)} people this year.`);
        }
    }
    const yearsActive = gameState.year - gameState.plague.year;
    if (yearsActive >= 1 && Math.random() < 0.6) {
        gameState.plague.active = false;
        logEvent(`The plague has finally burned itself out across ${getRealm(gameState.realmKey).name} — the dying has stopped, though the lands it touched will be years recovering.`);
    }
}
