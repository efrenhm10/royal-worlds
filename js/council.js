// council.js — a ruler's council of officers, appointed from the realm's
// own real vassals rather than invented courtiers, the same "appoint your
// staff" lever World Leader's Cabinet is built on. A "Great House" here is
// simply whichever vassals already share a surname — no parallel dataset,
// just a grouping of the family ties this world already tracks. Appoint
// from a house and it's pleased; leave every great house off the council,
// year after year, and it resents being passed over.

const COUNCIL_OFFICES = [
    { key: "chancellor", name: "Chancellor", icon: "📜", effect: "Steadies the realm's administration — a little prestige every year." },
    { key: "treasurer", name: "Treasurer", icon: "💰", effect: "Minds the purse — a little more gold every year." },
    { key: "marshal", name: "Marshal", icon: "⚔️", effect: "Keeps the host content — vassal opinion holds a little steadier." },
    { key: "chaplain", name: "Chaplain", icon: "⛪", effect: "The crown's own confessor — standing with Rome improves a little every year." },
    { key: "spymaster", name: "Spymaster", icon: "🗡️", effect: "Watches the court for plots — real plots against you are uncovered sooner." },
];

function setupCouncil(gameState) {
    if (!gameState.council) {
        gameState.council = {};
        COUNCIL_OFFICES.forEach(o => { gameState.council[o.key] = null; });
    }
}

function vassalHouse(vassal) {
    return familySurname(vassal.name) || vassal.name;
}

// Groups the realm's real vassals by surname — whichever vassals share a
// name are, for this purpose, one Great House, with the house's standing
// read straight off its members' own real opinion and levies.
function listHouses(gameState) {
    const groups = {};
    getVassals(gameState).forEach(v => {
        const house = vassalHouse(v);
        (groups[house] = groups[house] || []).push(v);
    });
    return Object.entries(groups).map(([house, members]) => ({
        house,
        members,
        avgOpinion: Math.round(members.reduce((s, v) => s + v.opinion, 0) / members.length),
        totalLevies: members.reduce((s, v) => s + v.levies, 0),
    })).sort((a, b) => b.members.length - a.members.length || b.totalLevies - a.totalLevies);
}

function councilHolder(gameState, officeKey) {
    setupCouncil(gameState);
    const seat = gameState.council[officeKey];
    if (!seat) return null;
    return gameState.vassals[seat.vassalId] || null;
}

function councilOfficeFilled(gameState, officeKey) {
    return !!councilHolder(gameState, officeKey);
}

// Rolled once per vassal and kept, so the court's read of who's capable
// doesn't reshuffle on every re-render.
function vassalCompetence(vassal) {
    if (vassal.competence == null) vassal.competence = randInt(1, 5);
    return vassal.competence;
}

// Up to three real vassals not already holding another seat, most
// capable first — the same small slate World Leader offers per ministry.
function councilCandidates(gameState, officeKey) {
    setupCouncil(gameState);
    const seatedIds = new Set(Object.values(gameState.council).filter(Boolean).map(s => s.vassalId));
    return getVassals(gameState)
        .filter(v => v.alive !== false && !seatedIds.has(v.id))
        .sort((a, b) => vassalCompetence(b) - vassalCompetence(a))
        .slice(0, 3);
}

function appointToCouncil(gameState, officeKey, vassalId) {
    setupCouncil(gameState);
    const office = COUNCIL_OFFICES.find(o => o.key === officeKey);
    const vassal = gameState.vassals[vassalId];
    if (!office || !vassal) return false;

    const previous = gameState.council[officeKey];
    gameState.council[officeKey] = { vassalId, since: gameState.year };
    adjustOpinion(vassal, 10);
    const house = listHouses(gameState).find(h => h.house === vassalHouse(vassal));
    if (house) house.members.forEach(v => { if (v.id !== vassal.id) adjustOpinion(v, 3); });
    logEvent(`${vassal.name}, of House ${vassalHouse(vassal)}, is named ${office.name} — ${office.effect}`);

    if (previous && previous.vassalId !== vassalId) {
        const old = gameState.vassals[previous.vassalId];
        if (old) adjustOpinion(old, -8);
    }
    return true;
}

function dismissFromCouncil(gameState, officeKey) {
    setupCouncil(gameState);
    const seat = gameState.council[officeKey];
    if (!seat) return false;
    const vassal = gameState.vassals[seat.vassalId];
    gameState.council[officeKey] = null;
    if (vassal) {
        adjustOpinion(vassal, -10);
        logEvent(`${vassal.name} is dismissed as ${COUNCIL_OFFICES.find(o => o.key === officeKey).name} — the insult is felt at House ${vassalHouse(vassal)}.`);
    }
    return true;
}

// Yearly hook: each filled office does its real, modest work; any Great
// House (two or more vassals) left off the council entirely, despite
// having the numbers to matter, resents being passed over.
function tickCouncil(gameState) {
    setupCouncil(gameState);
    const player = gameState.player;

    COUNCIL_OFFICES.forEach(office => {
        const seat = gameState.council[office.key];
        if (!seat) return;
        const holder = gameState.vassals[seat.vassalId];
        if (!holder || holder.alive === false) { gameState.council[office.key] = null; return; }

        if (office.key === "chancellor") player.prestige = (player.prestige || 0) + 2;
        if (office.key === "treasurer") player.gold = (player.gold || 0) + 10 + player.tier * 15 + vassalCompetence(holder) * 5;
        if (office.key === "marshal") {
            getVassals(gameState).forEach(v => {
                adjustOpinion(v, 1);
                if (v.grudge) v.grudge = Math.max(0, v.grudge - 0.5);
            });
        }
        if (office.key === "chaplain" && typeof adjustStanding === "function") {
            adjustStanding(gameState, gameState.realmKey, 2);
        }
    });

    const seatedIds = new Set(Object.values(gameState.council).filter(Boolean).map(s => s.vassalId));
    listHouses(gameState).filter(h => h.members.length >= 2).forEach(h => {
        if (!h.members.some(v => seatedIds.has(v.id))) {
            h.members.forEach(v => adjustOpinion(v, -1));
        }
    });
}
