// royal_family.js — royal and noble children as real instruments of
// state, not just names on a family tree: a marriage menu with real
// stakes (a foreign crown, the home nobility, a merchant fortune, or
// love), royal tours that actually calm a resentful vassal in person,
// and the real pressure an aging, heirless ruler faces from their own
// court. Modeled directly on how World Leader and American Leader (two
// other games built in this account) handle a head of state's family —
// adapted to a royal court instead of a modern cabinet.

const CHILD_MARRIAGE_TYPES = [
    {
        key: "foreign_royal", label: "A foreign royal house",
        desc: "Binds the crown to another realm's own line — real alliance, real future claims.",
    },
    {
        key: "noble", label: "A great noble family",
        desc: "A safe, local match. The nobility approves of keeping it close to home.",
    },
    {
        key: "guild", label: "A guild or merchant fortune",
        desc: "A generous dowry for the treasury — the old nobility will sniff at the money regardless.",
    },
    {
        key: "love", label: "Let them marry for love",
        desc: "The common people adore a love story. The court frets about rank.",
    },
];

// Ambitious, Wrathful, or Craven children sometimes simply refuse an
// arranged match outright — a real, if occasional, consequence of who
// they are, not a guaranteed outcome every time.
function childMayRefuseArrangedMatch(child) {
    return (child.traits || []).some(t => ["Ambitious", "Wrathful", "Craven"].includes(t)) && Math.random() < 0.18;
}

function marriageableChildrenOf(gameState, personId) {
    return getChildren(gameState, personId).filter(c => c.alive && isAvailableToMarry(gameState, c.id));
}

// Resolves one of the four marriage types above for a specific child —
// each with its own real cost, its own real winners and losers at
// court, not just a flavor label on the same underlying effect.
function proposeChildMarriage(gameState, childId, typeKey) {
    const child = getPerson(gameState, childId);
    if (!child || !isAvailableToMarry(gameState, childId)) return { ok: false, text: "That match can no longer be arranged." };
    const player = gameState.player;
    const forcedGender = child.gender === "M" ? "F" : "M";

    if ((typeKey === "foreign_royal" || typeKey === "noble") && childMayRefuseArrangedMatch(child)) {
        logEvent(`${child.name} refuses the match outright — ${child.traits.includes("Craven") ? "too frightened of a stranger's bed to go through with it" : "too proud to be married off like a piece on a board"}. The court is scandalized; the common people rather like it.`);
        player.prestige = Math.max(0, (player.prestige || 0) - 5);
        return { ok: false, text: `${child.name} refuses.` };
    }

    if (typeKey === "foreign_royal") {
        const pool = listRealms().filter(r => r.key !== gameState.realmKey);
        if (!pool.length) return { ok: false, text: "No foreign house is available." };
        const realm = randomFrom(pool);
        const useRulerThemself = realm.ruler.gender === forcedGender && Math.random() < 0.35;
        const candidate = useRulerThemself
            ? createRulerCharacter(realm.key)
            : createRulerRelativeCandidate(realm.key, Math.random() < 0.5 ? "sibling" : "child", forcedGender);
        const ok = arrangeMarriage(gameState, child, candidate);
        if (ok) {
            player.prestige = (player.prestige || 0) + 10;
            logEvent(`${child.name}'s marriage into ${realm.name}'s own royal house binds the two crowns closer together (+10 prestige).`);
        }
        return { ok, text: ok ? `${child.name} marries into ${realm.name}.` : "The match could not be arranged — not enough gold for the dowry." };
    }

    if (typeKey === "noble") {
        const candidate = randomFrom(generateNobleMarriageCandidates(gameState.realmKey, 4, forcedGender));
        const ok = arrangeMarriage(gameState, child, candidate);
        if (ok) {
            getVassals(gameState).forEach(v => adjustOpinion(v, 3));
            logEvent(`${child.name} marries into the realm's own nobility — a safe match, and the great lords approve (vassal opinion up).`);
        }
        return { ok, text: ok ? `${child.name} marries into the nobility.` : "The match could not be arranged." };
    }

    if (typeKey === "guild") {
        const candidate = createCharacter({ realmKey: gameState.realmKey, tier: 1, gender: forcedGender, age: randInt(18, 32) });
        candidate.sourceRealmKey = gameState.realmKey;
        candidate.spouseId = child.id;
        candidate.bloodline = false;
        registerPerson(gameState, candidate);
        child.spouseId = candidate.id;
        const dowry = 120 + randInt(0, 120);
        player.gold = (player.gold || 0) + dowry;
        if (typeof adjustGuildStanding === "function") adjustGuildStanding(gameState, 8);
        getVassals(gameState).forEach(v => { if (Math.random() < 0.4) adjustOpinion(v, -4); });
        logEvent(`${child.name} marries into a great merchant fortune — ${dowry} gold for the crown as a dowry, and the old nobility purses its lips at where the money came from (+${dowry} gold, guild standing up, some vassals disapprove).`);
        return { ok: true, text: `${child.name} marries into trade.` };
    }

    if (typeKey === "love") {
        const candidate = createCharacter({ realmKey: gameState.realmKey, tier: 0, gender: forcedGender, age: randInt(16, 30) });
        candidate.sourceRealmKey = gameState.realmKey;
        candidate.spouseId = child.id;
        candidate.bloodline = false;
        registerPerson(gameState, candidate);
        child.spouseId = candidate.id;
        player.prestige = Math.max(0, (player.prestige || 0) - 5);
        getVassals(gameState).forEach(v => adjustOpinion(v, -3));
        logEvent(`${child.name} marries for love, not advantage — the common people adore the story; the court frets openly about rank (-5 prestige, vassals uneasy).`);
        return { ok: true, text: `${child.name} marries for love.` };
    }

    return { ok: false, text: "Unknown match type." };
}

// A royal child visiting a specific vassal's own lands in person — a
// real, if occasional, lever against a resentful lord that a letter from
// the crown itself can't match. Costs the child's own time (a yearly
// cooldown per child) and a little gold for the progress itself.
const ROYAL_TOUR_COOLDOWN = 2;

function canSendOnRoyalTour(gameState, childId) {
    const child = getPerson(gameState, childId);
    if (!child || !child.alive || child.age < 14) return false;
    return child.lastRoyalTourYear == null || gameState.year - child.lastRoyalTourYear >= ROYAL_TOUR_COOLDOWN;
}

function sendOnRoyalTour(gameState, childId, vassalId) {
    if (!canSendOnRoyalTour(gameState, childId)) return false;
    const child = getPerson(gameState, childId);
    const vassal = gameState.vassals[vassalId];
    if (!vassal) return false;
    const player = gameState.player;
    if ((player.gold || 0) < 15) return false;
    player.gold -= 15;
    child.lastRoyalTourYear = gameState.year;
    adjustOpinion(vassal, randInt(6, 12));
    if (vassal.grudge) vassal.grudge = Math.max(0, vassal.grudge - randInt(2, 5));
    logEvent(`${child.name} tours ${vassal.name}'s own lands in person — a royal face at the table does more for loyalty than any letter from court could (-15 gold; ${vassal.name}'s opinion and grudge both ease).`);
    return true;
}

// The real pressure on a ruler with no heir in sight, growing worse with
// age — registered the same way the Legendary Lives beats are: pushed
// directly into the shared decision pool, gated on a real, checkable
// condition rather than a fixed year.
if (typeof DECISION_EVENTS !== "undefined") {
    DECISION_EVENTS.push({
        id: "heir_pressure_no_children",
        chance: 0.35,
        condition: gameState => {
            const player = gameState.player;
            if (!player.alive || player.age < 42) return false;
            if (gameState.heirPressureAnsweredYear && gameState.year - gameState.heirPressureAnsweredYear < 6) return false;
            const livingChildren = getChildren(gameState, player.id).some(c => c.alive);
            if (livingChildren) return false;
            const livingSiblings = getSiblings(gameState, player.id).some(s => s.alive);
            return !livingSiblings || Math.random() < 0.4;
        },
        title: "The throne has no heir",
        text: gameState => `${gameState.player.name} is ${gameState.player.age} with no child to succeed them. The court's great families are already weighing their own claims, quietly, and the waiting is starting to feel less like patience and more like a countdown.`,
        options: [
            {
                label: "Name a sibling or cousin as heir presumptive",
                apply(gameState) {
                    gameState.heirPressureAnsweredYear = gameState.year;
                    const sibling = getSiblings(gameState, gameState.player.id).find(s => s.alive);
                    getVassals(gameState).forEach(v => adjustOpinion(v, 4));
                    return sibling
                        ? `${sibling.name} is named heir presumptive — not the dynasty's own line, but a real answer, and the court settles for it (vassal opinion up).`
                        : `An heir presumptive is named from the wider family — a thin claim, but a named one, and the court settles for it (vassal opinion up).`;
                },
            },
            {
                label: "Refuse to name anyone — the throne is not yet empty",
                apply(gameState) {
                    gameState.heirPressureAnsweredYear = gameState.year;
                    getVassals(gameState).forEach(v => adjustOpinion(v, -5));
                    return `${gameState.player.name} refuses to be rushed into naming a successor — the court's great families take the refusal as proof they'll have to decide it themselves, when the day comes (vassal opinion down).`;
                },
            },
        ],
    });

    // The other half of the Church relationship (church.js's own
    // requestPapalSubsidy is the ruler asking Rome for money; decisions.js's
    // existing congress_of_mantua_levy is Rome asking for money) — Rome
    // asking for soldiers instead, a real and separate demand.
    DECISION_EVENTS.push({
        id: "papal_crusade_troops_demand",
        chance: 0.12,
        condition: gameState => getRealm(gameState.realmKey).religion === "Roman Catholic" && !gameState.papalTroopsAnsweredYear,
        title: "Rome asks for soldiers, not silver",
        text: gameState => `A Papal legate arrives with a different kind of demand this time — not gold for the crusade against the Ottomans, but men. Rome wants a real contingent of ${gameState.player.name}'s own levies, under a Papal banner, for a season or more.`,
        options: [
            {
                label: "Send a real contingent of troops",
                apply(gameState) {
                    gameState.papalTroopsAnsweredYear = gameState.year;
                    adjustStanding(gameState, gameState.realmKey, 20);
                    const player = gameState.player;
                    player.piety = (player.piety || 0) + 10;
                    getVassals(gameState).forEach(v => { v.levies = Math.max(10, Math.round(v.levies * 0.9)); if (Math.random() < 0.3) adjustOpinion(v, -3); });
                    return `${player.name} answers in kind — real soldiers, not coin, under Rome's own banner (+20 standing with Rome, +10 piety; some levies thinned, a few vassals grumble about where their men went).`;
                },
            },
            {
                label: "Send gold instead, and hope it answers just as well (60 gold)",
                apply(gameState) {
                    const player = gameState.player;
                    if ((player.gold || 0) < 60) return "There isn't enough gold on hand to buy off the request, and Rome notices the refusal regardless.";
                    gameState.papalTroopsAnsweredYear = gameState.year;
                    player.gold -= 60;
                    adjustStanding(gameState, gameState.realmKey, 5);
                    return `${player.name} sends gold rather than men — Rome accepts it, though everyone at the Curia understands exactly what was actually being avoided (-60 gold, +5 standing with Rome).`;
                },
            },
            {
                label: "Refuse outright — the crusade is not this crown's war",
                apply(gameState) {
                    gameState.papalTroopsAnsweredYear = gameState.year;
                    adjustStanding(gameState, gameState.realmKey, -15);
                    return `${gameState.player.name} refuses plainly — Rome does not forget a crown that kept both its gold and its men to itself (-15 standing with Rome).`;
                },
            },
        ],
    });
}
