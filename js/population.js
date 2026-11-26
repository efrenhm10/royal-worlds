// population.js — a real number of people, not an abstract "wealth"
// score standing in for one: every realm's actual population (in
// thousands), growing or shrinking year to year with stability, plague,
// and war. This is the tax base Economy draws on, and what "your own
// Crown Lands are a small part of a much larger country" actually means
// in practice — the realm's population dwarfs anything the ruler
// personally manages.

// Rough, real historical estimates (in thousands) for the 1461 world —
// a flavor-accurate order of magnitude, not a census. Kept as a fallback
// table rather than edited into realms.js's own 22 entries directly, so
// that carefully-tested file never has to be touched for this.
const REALM_POPULATION_1461 = {
    england: 2700, france: 15000, burgundy: 3000, brittany: 1200, castile: 4500,
    aragon: 1000, portugal: 1000, austria: 900, milan: 900, venice: 1500,
    naples: 2000, florence: 400, rome: 1700, hungary: 3500, poland: 3000,
    bohemia: 2000, wallachia: 500, ottoman: 10000, teutonic: 500, muscovy: 3000,
    kalmar: 2000, scotland: 1000,
};

// Same idea for every Legendary-Lives-only realm realms_legendary.js adds —
// again kept here rather than edited into that file, for the same reason.
const REALM_POPULATION_LEGENDARY = {
    england_1509: 2300, france_1509: 15000, spain_1509: 7500,
    england_1558: 2900, spain_1558: 8000, france_1558: 16000, scotland_1558: 700,
    scotland_1561: 700, england_1561: 2900, france_1561: 16000,
    france_1560: 16000, england_1560: 2900, spain_1560: 8000, austria_1560: 1000,
    austria_1740: 18000, prussia_1740: 2400, france_1740: 21000,
    russia_1762: 20000, prussia_1762: 4500, ottoman_1762: 25000, poland_1762: 11000,
    hawaii_1874: 55, usa_1874: 43000, britain_1874: 33000,
    ndongo_1624: 100, portuguese_angola_1624: 10, matamba_1624: 80,
    china_690: 50000, tufan_690: 3000, silla_690: 3000,
    japan_1318: 6000, kamakura_shogunate_1318: 1500,
};

function realmPopulation(realmKey) {
    const realm = getRealm(realmKey);
    if (realm && realm.population != null) return realm.population;
    if (REALM_POPULATION_1461[realmKey] != null) return REALM_POPULATION_1461[realmKey];
    if (REALM_POPULATION_LEGENDARY[realmKey] != null) return REALM_POPULATION_LEGENDARY[realmKey];
    return 500;
}

function setupPopulation(gameState) {
    if (gameState.population == null) gameState.population = realmPopulation(gameState.realmKey);
}

// A plain, real-feeling growth rate: a well-run, stable realm grows
// slowly; an unstable one barely holds its own; an active plague or war
// are the two things that can actually shrink it.
function populationGrowthRate(gameState) {
    const stability = typeof effectiveStability === "function"
        ? effectiveStability(gameState, gameState.realmKey)
        : getRealm(gameState.realmKey).attributes.stability;
    let rate = 0.002 + (stability - 50) * 0.00015;
    if (gameState.war) rate -= 0.004;
    return rate;
}

function tickPopulation(gameState) {
    setupPopulation(gameState);
    const rate = populationGrowthRate(gameState);
    gameState.population = Math.max(10, Math.round(gameState.population * (1 + rate)));
}

function formatPopulation(thousands) {
    if (thousands >= 1000) return `${(thousands / 1000).toFixed(1)}M`;
    return `${Math.round(thousands)}k`;
}
