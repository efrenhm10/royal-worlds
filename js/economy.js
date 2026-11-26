// economy.js — the realm's actual productive base, not just "your own
// lands" (domain.js) or "the guilds' trade tax" (guilds.js): five broad
// medieval sectors the crown can invest real gold in developing, each
// paying out more per year as it grows AND as the realm's own population
// (population.js) grows — the same "develop industries, build real
// infrastructure" lever World Leader's own economy is built on, scaled
// down to what a medieval crown could actually direct.

const ECONOMY_SECTORS = [
    { key: "agriculture", name: "Agriculture", icon: "🌾", desc: "Grain, livestock, and the rents a good harvest brings in." },
    { key: "textiles", name: "Textiles & Wool", icon: "🧵", desc: "Cloth, dye, and the trade routes built on them." },
    { key: "mining", name: "Mining & Metalworking", icon: "⛏️", desc: "Ore, coin, and the arms it's forged into." },
    { key: "trade", name: "Maritime & Overland Trade", icon: "⚓", desc: "Ships, caravans, and the tolls and customs they pay." },
    { key: "finance", name: "Banking & Credit", icon: "💹", desc: "Bills of exchange and the interest the crown itself increasingly relies on." },
];

const ECONOMY_MAX_LEVEL = 5;

function setupEconomy(gameState) {
    if (!gameState.economy) {
        gameState.economy = {};
        ECONOMY_SECTORS.forEach(s => { gameState.economy[s.key] = 0; });
    }
}

function sectorLevel(gameState, key) {
    setupEconomy(gameState);
    return gameState.economy[key] || 0;
}

// Development gets steadily more expensive, and scales with the ruler's
// own rank — a baron developing a wool trade is a modest outlay; a king
// doing the same is a real undertaking, in real proportion to what's
// actually at stake.
function sectorDevelopCost(gameState, key) {
    const level = sectorLevel(gameState, key);
    return Math.round(80 + level * 120 * (1 + gameState.player.tier * 0.3));
}

function canDevelopSector(gameState, key) {
    setupEconomy(gameState);
    const level = sectorLevel(gameState, key);
    return level < ECONOMY_MAX_LEVEL && (gameState.player.gold || 0) >= sectorDevelopCost(gameState, key);
}

function developSector(gameState, key) {
    if (!canDevelopSector(gameState, key)) return false;
    const cost = sectorDevelopCost(gameState, key);
    const sector = ECONOMY_SECTORS.find(s => s.key === key);
    gameState.player.gold -= cost;
    gameState.economy[key] += 1;
    logEvent(`${gameState.player.name} invests in the realm's ${sector.name.toLowerCase()} — now developed to level ${gameState.economy[key]} (${cost} gold).`);
    return true;
}

// A developed sector's real yearly output — scaled by its own level AND
// by how many people actually live in the realm, with diminishing
// returns on raw population size so a vast empire doesn't dwarf
// everything else in the game by this one number alone.
function sectorYield(gameState, key) {
    setupEconomy(gameState);
    const level = sectorLevel(gameState, key);
    if (level <= 0) return 0;
    const population = (gameState.population != null ? gameState.population : (typeof realmPopulation === "function" ? realmPopulation(gameState.realmKey) : 1000));
    const populationFactor = Math.sqrt(Math.max(1, population) / 1000);
    return Math.round(level * 15 * populationFactor);
}

function totalEconomyYield(gameState) {
    const base = ECONOMY_SECTORS.reduce((sum, s) => sum + sectorYield(gameState, s.key), 0);
    // Bound serfdom (laws.js) is cheap, guaranteed labor for the great
    // lords — a real economic edge, at the commons' own expense, already
    // felt in guild standing wherever that law is in force.
    const laborOption = typeof currentLawOption === "function" ? currentLawOption(gameState, "labor") : null;
    const multiplier = (laborOption && laborOption.yearlyEconomyMultiplier) || 1;
    return Math.round(base * multiplier);
}

function tickEconomy(gameState) {
    setupEconomy(gameState);
    const total = totalEconomyYield(gameState);
    if (total > 0) gameState.player.gold = (gameState.player.gold || 0) + total;
}
