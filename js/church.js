// church.js — the Catholic Church as a real power pressing on every
// realm, independent of any one ruler's wishes: a standing score Rome
// holds toward each realm (not a personal player stat), drifting on its
// own and pushed around by church_career.js's player actions, reform.js's
// religious-movement pressure (later phase), and plain neglect.

const EXCOMMUNICATION_RISK_THRESHOLD = 20;

function setupChurch(gameState) {
    gameState.church = gameState.church || { standing: {} };
    if (gameState.church.standing[gameState.realmKey] == null) {
        gameState.church.standing[gameState.realmKey] = 60;
    }
}

function getStanding(gameState, realmKey) {
    gameState.church = gameState.church || { standing: {} };
    if (gameState.church.standing[realmKey] == null) gameState.church.standing[realmKey] = 60;
    return gameState.church.standing[realmKey];
}

function adjustStanding(gameState, realmKey, amount) {
    const current = getStanding(gameState, realmKey);
    gameState.church.standing[realmKey] = Math.max(0, Math.min(100, current + amount));
    return gameState.church.standing[realmKey];
}

function isExcommunicationRisk(gameState, realmKey) {
    return getStanding(gameState, realmKey) < EXCOMMUNICATION_RISK_THRESHOLD;
}

// The relationship with Rome cuts both ways: the Church presses rulers
// for money and men (below, and via decisions.js's existing crusade-levy
// decision), but a ruler in real need can also press Rome right back —
// a real ask, not guaranteed, and never free of cost either way.
const PAPAL_SUBSIDY_COOLDOWN = 5;

function canRequestPapalSubsidy(gameState) {
    return gameState.lastPapalRequestYear == null || gameState.year - gameState.lastPapalRequestYear >= PAPAL_SUBSIDY_COOLDOWN;
}

function requestPapalSubsidy(gameState) {
    if (!canRequestPapalSubsidy(gameState)) return false;
    gameState.lastPapalRequestYear = gameState.year;
    const standing = getStanding(gameState, gameState.realmKey);
    const chance = Math.max(0.05, Math.min(0.85, standing / 120));
    if (Math.random() < chance) {
        const amount = 40 + Math.round(standing / 2);
        gameState.player.gold = (gameState.player.gold || 0) + amount;
        adjustStanding(gameState, gameState.realmKey, -5);
        logEvent(`Rome sends a subsidy of ${amount} gold, drawn against favors it fully expects back one day (+${amount} gold, -5 standing with Rome).`);
    } else {
        adjustStanding(gameState, gameState.realmKey, -3);
        logEvent(`Rome declines — the treasury of St Peter is not a well that refills for everyone who comes asking, and being refused costs a little standing all on its own (-3 standing with Rome).`);
    }
    return true;
}

// Yearly hook: standing drifts slowly back toward a neutral baseline, and
// a realm sitting in excommunication-risk territory for a stretch pays a
// small, growing vassal-opinion cost — the Church's displeasure is a real
// problem for a ruler, not background flavor.
function tickChurch(gameState) {
    setupChurch(gameState);
    const realmKey = gameState.realmKey;
    const standing = getStanding(gameState, realmKey);
    const pull = (60 - standing) * 0.05;
    adjustStanding(gameState, realmKey, pull + randInt(-2, 2));

    if (isExcommunicationRisk(gameState, realmKey)) {
        getVassals(gameState).forEach(v => adjustOpinion(v, -2));
        // Canon law held that excommunication legally freed vassals from
        // their oaths of loyalty outright — not just a slow opinion
        // trickle. A real, immediate chance every year the risk holds,
        // reusing the same faction/hostile-scheme trigger a non-historical
        // succession's backlash uses (decisions.js) — the mechanical
        // shape (vassals turning on the crown right now) is the same
        // regardless of what legally justified it.
        if (typeof triggerSovereigntyBacklash === "function" && Math.random() < 0.25) {
            triggerSovereigntyBacklash(gameState);
        }
    }
}
