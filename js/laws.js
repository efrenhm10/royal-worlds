// laws.js — a handful of real medieval policy choices the crown can
// proclaim: taxation, whose courts actually run, how the realm treats
// those outside its own church, who profits from trade, and how soldiers
// are actually raised. Proclaiming one is a real, one-time moment the
// realm's own pillars (vassals, guilds, the Church) react to, same as any
// other decree; standing laws then carry a modest ongoing effect for as
// long as they hold. The more centralizing options need real Crown
// Authority first — the same crownAuthorityInfo gate titles.js already
// uses everywhere else a ruler tries to reach past chartered rights.

const LAW_CATEGORIES = [
    {
        key: "taxation", name: "Taxation",
        desc: "How hard the crown leans on its own lands and towns for coin.",
        options: [
            {
                key: "light", name: "Light Taxation", minCrownAuthority: 0,
                desc: "Lower revenue, a contented realm.",
                onEnact(gs) { getVassals(gs).forEach(v => adjustOpinion(v, 3)); if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 3); },
            },
            {
                key: "moderate", name: "Moderate Taxation", minCrownAuthority: 0,
                desc: "The working balance most realms keep.",
                onEnact() {},
            },
            {
                key: "heavy", name: "Heavy Taxation", minCrownAuthority: 1,
                desc: "More gold for the crown, real resentment at every rank (scales with your own rank, per year).",
                onEnact(gs) { getVassals(gs).forEach(v => adjustOpinion(v, -5)); if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, -5); },
                yearlyGold: gs => 20 + gs.player.tier * 25,
            },
        ],
    },
    {
        key: "justice", name: "Justice",
        desc: "Whose law actually runs in your own lands.",
        options: [
            {
                key: "customary", name: "Customary Law", minCrownAuthority: 0,
                desc: "Vassals keep their own courts and local custom.",
                onEnact() {},
            },
            {
                key: "royal_law", name: "Royal Law", minCrownAuthority: 1,
                desc: "The crown's own courts and statutes override local custom (+1 prestige/year).",
                onEnact(gs) { getVassals(gs).forEach(v => adjustOpinion(v, -8)); gs.player.prestige = (gs.player.prestige || 0) + 15; },
                yearlyPrestige: 1,
            },
        ],
    },
    {
        key: "religion", name: "Religious Policy",
        desc: "How the crown treats those outside its own church.",
        options: [
            {
                key: "orthodox", name: "Enforce Orthodoxy", minCrownAuthority: 0,
                desc: "One church, no rivals tolerated.",
                onEnact(gs) { if (typeof adjustStanding === "function") adjustStanding(gs, gs.realmKey, 5); },
            },
            {
                key: "tolerant", name: "Tolerate Minorities", minCrownAuthority: 0,
                desc: "Jews, heretics, and foreign merchants left in peace — Rome notices, the markets thrive.",
                onEnact(gs) { if (typeof adjustStanding === "function") adjustStanding(gs, gs.realmKey, -8); if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 8); },
            },
        ],
    },
    {
        key: "trade", name: "Trade",
        desc: "Who actually profits from what moves through your markets.",
        options: [
            {
                key: "guild_monopoly", name: "Guild Monopolies", minCrownAuthority: 0,
                desc: "Chartered guilds control trade, and pay well for the privilege.",
                onEnact(gs) { if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 6); },
            },
            {
                key: "free_trade", name: "Free Trade", minCrownAuthority: 1,
                desc: "Open markets — more coin moves, but the guilds lose their grip (scales with your own rank, per year).",
                onEnact(gs) { if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, -6); },
                yearlyGold: gs => 15 + gs.player.tier * 15,
            },
        ],
    },
    {
        key: "levy", name: "Military Levy",
        desc: "How the crown actually raises soldiers.",
        options: [
            {
                key: "feudal_levy", name: "Feudal Levy", minCrownAuthority: 0,
                desc: "Vassals owe their service and nothing more.",
                onEnact() {},
            },
            {
                key: "conscription", name: "Royal Conscription", minCrownAuthority: 2,
                desc: "The crown presses its own subjects directly — real manpower, real resentment (+150 personal levies/year).",
                onEnact(gs) { getVassals(gs).forEach(v => adjustOpinion(v, -10)); },
                yearlyPersonalLevies: 150,
            },
        ],
    },
];

const LAW_DEFAULTS = {
    taxation: "moderate",
    justice: "customary",
    religion: "orthodox",
    trade: "guild_monopoly",
    levy: "feudal_levy",
};

function setupLaws(gameState) {
    if (!gameState.laws) gameState.laws = Object.assign({}, LAW_DEFAULTS);
}

function currentLawLevel(gameState) {
    return (gameState.crownAuthority && gameState.crownAuthority[gameState.realmKey]) || 0;
}

function lawOption(categoryKey, optionKey) {
    const cat = LAW_CATEGORIES.find(c => c.key === categoryKey);
    return cat && cat.options.find(o => o.key === optionKey);
}

function currentLawOption(gameState, categoryKey) {
    setupLaws(gameState);
    return lawOption(categoryKey, gameState.laws[categoryKey]);
}

function canEnactLaw(gameState, categoryKey, optionKey) {
    setupLaws(gameState);
    const option = lawOption(categoryKey, optionKey);
    if (!option) return false;
    if (gameState.laws[categoryKey] === optionKey) return false;
    return currentLawLevel(gameState) >= option.minCrownAuthority;
}

function enactLaw(gameState, categoryKey, optionKey) {
    if (!canEnactLaw(gameState, categoryKey, optionKey)) return false;
    const cat = LAW_CATEGORIES.find(c => c.key === categoryKey);
    const option = lawOption(categoryKey, optionKey);
    gameState.laws[categoryKey] = optionKey;
    if (typeof option.onEnact === "function") option.onEnact(gameState);
    logEvent(`${gameState.player.name} proclaims ${option.name} as the realm's new law on ${cat.name.toLowerCase()}.`);
    return true;
}

// Yearly hook: each standing law's modest ongoing effect, if it has one —
// a flat resource change, not a new baseline grafted into every other
// system's own tick logic. Runs after tickDomain so a flat personal-levy
// bonus from conscription isn't immediately overwritten by that year's
// recompute from in-hand holdings.
function tickLaws(gameState) {
    setupLaws(gameState);
    const player = gameState.player;
    LAW_CATEGORIES.forEach(cat => {
        const option = currentLawOption(gameState, cat.key);
        if (!option) return;
        if (option.yearlyGold) player.gold = (player.gold || 0) + (typeof option.yearlyGold === "function" ? option.yearlyGold(gameState) : option.yearlyGold);
        if (option.yearlyPrestige) player.prestige = (player.prestige || 0) + option.yearlyPrestige;
        if (option.yearlyPersonalLevies) player.personalLevies = (player.personalLevies || 0) + option.yearlyPersonalLevies;
    });
}
