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
    {
        key: "labor", name: "Labor",
        desc: "Whether the common people who work the land are bound to it.",
        options: [
            {
                key: "free_tenancy", name: "Free Tenancy", minCrownAuthority: 0,
                desc: "Peasants pay rent and can leave — a smaller, freer labor force that moves where wages are better.",
                onEnact(gs) { if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 6); },
            },
            {
                key: "serfdom", name: "Bound Serfdom", minCrownAuthority: 1,
                desc: "Peasants are bound to the land they work — cheap, guaranteed labor for the Great Feudal Lords, at the commons' own real expense.",
                onEnact(gs) { getVassals(gs).forEach(v => adjustOpinion(v, 6)); if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, -8); },
                yearlyEconomyMultiplier: 1.15,
            },
        ],
    },
    {
        key: "coinage", name: "Coinage",
        desc: "How honest the crown's own money actually is.",
        options: [
            {
                key: "stable_coin", name: "Stable Coinage", minCrownAuthority: 0,
                desc: "The crown's coin holds its true weight in silver — trusted everywhere, slower to profit from.",
                onEnact(gs) { if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 5); },
            },
            {
                key: "debased_coin", name: "Debase the Currency", minCrownAuthority: 1,
                desc: "Mint coin with less real silver than it claims — a one-time windfall, and a currency the market trusts less from here on.",
                onEnact(gs) {
                    const windfall = Math.round(100 + gs.player.tier * 60);
                    gs.player.gold = (gs.player.gold || 0) + windfall;
                    if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, -15);
                    gs.player.prestige = Math.max(0, (gs.player.prestige || 0) - 5);
                    logEvent(`The new coin is lighter than it claims — a one-time windfall of ${windfall} gold, and every merchant's scale will know it soon enough (guild standing and prestige both take a real hit).`);
                },
            },
        ],
    },
    {
        key: "poor_relief", name: "Poor Relief",
        desc: "What the crown owes its own people when the harvest is thin.",
        options: [
            {
                key: "no_relief", name: "No Standing Relief", minCrownAuthority: 0,
                desc: "Charity is the Church's business, not the crown's — cheaper, and colder.",
                onEnact() {},
            },
            {
                key: "almshouses", name: "Royal Almshouses", minCrownAuthority: 0,
                desc: "Grain stores and shelters kept against famine and hard winters — real goodwill, at a real standing cost every year.",
                onEnact(gs) { gs.player.piety = (gs.player.piety || 0) + 5; if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 8); },
                yearlyGold: gs => -(10 + gs.player.tier * 6),
                yearlyPrestige: 1,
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
    labor: "free_tenancy",
    coinage: "stable_coin",
    poor_relief: "no_relief",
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
