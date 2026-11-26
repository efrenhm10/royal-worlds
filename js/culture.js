// culture.js — the crown as a patron, not just an administrator: real
// one-time commissions (an academy, a cathedral, a library), a standing
// choice of how the court actually dresses and presents itself, and a
// royal tournament the crown can host whenever it wants a real, visible
// show of magnificence. Modeled on World Leader/American Leader's own
// culture systems (venues, creative patronage, a fashion/image choice),
// scaled to what a medieval or early-modern court could actually do.

const CULTURE_COMMISSIONS = [
    { key: "art_academy", name: "A Royal Academy of Art", icon: "🎨", cost: 150, desc: "Painters and sculptors trained and patronized at the crown's own expense.", prestige: 10 },
    { key: "grand_temple", name: "A Grand Temple or Cathedral", icon: "⛪", cost: 300, desc: "A monument to the faith, and to the crown that built it.", piety: 15, standing: 10 },
    { key: "royal_library", name: "A Royal Library", icon: "📚", cost: 120, desc: "Manuscripts, scholars, and a court that reads as well as it rules.", prestige: 8 },
    { key: "pleasure_garden", name: "A Pleasure Garden", icon: "🌷", cost: 100, desc: "Fountains and follies — a court that knows how to be seen enjoying itself.", prestige: 6 },
    { key: "court_composers", name: "A Chapel of Court Composers", icon: "🎻", cost: 90, desc: "Music worthy of the throne, at every feast and every mass.", prestige: 6, piety: 4 },
];

const COURT_FASHIONS = [
    {
        key: "modest", name: "Modest, Traditional Dress",
        desc: "Plain, dignified, inexpensive. The clergy and the old nobility approve.",
        onEnact(gs) { if (typeof adjustStanding === "function") adjustStanding(gs, gs.realmKey, 5); },
    },
    {
        key: "lavish", name: "Lavish Display",
        desc: "Silk, fur, and jewels at every appearance — prestige bought with real gold, every year, and resented by the common people who pay for it.",
        onEnact(gs) { gs.player.prestige = (gs.player.prestige || 0) + 10; },
        yearlyGold: gs => -(10 + gs.player.tier * 8),
        yearlyPrestige: 2,
    },
    {
        key: "foreign", name: "Foreign Fashions",
        desc: "The latest styles from abroad — modern and cosmopolitan, and quietly resented by anyone who thinks the old ways were good enough.",
        onEnact(gs) { if (typeof adjustGuildStanding === "function") adjustGuildStanding(gs, 8); getVassals(gs).forEach(v => adjustOpinion(v, -3)); },
    },
];

const CULTURE_DEFAULTS = { fashion: "modest", built: {} };

function setupCulture(gameState) {
    if (!gameState.culture) gameState.culture = { fashion: CULTURE_DEFAULTS.fashion, built: {} };
}

function cultureBuilt(gameState, key) {
    setupCulture(gameState);
    return !!gameState.culture.built[key];
}

function canCommission(gameState, key) {
    setupCulture(gameState);
    const commission = CULTURE_COMMISSIONS.find(c => c.key === key);
    if (!commission || gameState.culture.built[key]) return false;
    return (gameState.player.gold || 0) >= commission.cost;
}

function commission(gameState, key) {
    if (!canCommission(gameState, key)) return false;
    const c = CULTURE_COMMISSIONS.find(x => x.key === key);
    gameState.player.gold -= c.cost;
    gameState.culture.built[key] = true;
    if (c.prestige) gameState.player.prestige = (gameState.player.prestige || 0) + c.prestige;
    if (c.piety) gameState.player.piety = (gameState.player.piety || 0) + c.piety;
    if (c.standing && typeof adjustStanding === "function") adjustStanding(gameState, gameState.realmKey, c.standing);
    logEvent(`${gameState.player.name} commissions ${c.name.toLowerCase()} — ${c.cost} gold well spent on how the realm is remembered.`);
    return true;
}

function currentFashion(gameState) {
    setupCulture(gameState);
    return COURT_FASHIONS.find(f => f.key === gameState.culture.fashion) || COURT_FASHIONS[0];
}

function canSetFashion(gameState, key) {
    setupCulture(gameState);
    return COURT_FASHIONS.some(f => f.key === key) && gameState.culture.fashion !== key;
}

function setFashion(gameState, key) {
    if (!canSetFashion(gameState, key)) return false;
    const f = COURT_FASHIONS.find(x => x.key === key);
    gameState.culture.fashion = key;
    if (typeof f.onEnact === "function") f.onEnact(gameState);
    logEvent(`${gameState.player.name}'s court adopts ${f.name.toLowerCase()}.`);
    return true;
}

const TOURNAMENT_COOLDOWN = 3;
const TOURNAMENT_COST = 60;

function canHostTournament(gameState) {
    return (gameState.player.gold || 0) >= TOURNAMENT_COST
        && (gameState.lastTournamentYear == null || gameState.year - gameState.lastTournamentYear >= TOURNAMENT_COOLDOWN);
}

function hostTournament(gameState) {
    if (!canHostTournament(gameState)) return false;
    gameState.player.gold -= TOURNAMENT_COST;
    gameState.lastTournamentYear = gameState.year;
    gameState.player.prestige = (gameState.player.prestige || 0) + 8;
    getVassals(gameState).forEach(v => adjustOpinion(v, randInt(2, 6)));
    logEvent(`${gameState.player.name} hosts a royal tournament — a real, visible show of magnificence the whole court turns out for (-${TOURNAMENT_COST} gold, +8 prestige, vassal opinion up).`);
    return true;
}

function tickCulture(gameState) {
    setupCulture(gameState);
    const fashion = currentFashion(gameState);
    const player = gameState.player;
    if (fashion.yearlyGold) player.gold = Math.max(0, (player.gold || 0) + (typeof fashion.yearlyGold === "function" ? fashion.yearlyGold(gameState) : fashion.yearlyGold));
    if (fashion.yearlyPrestige) player.prestige = (player.prestige || 0) + fashion.yearlyPrestige;
}
