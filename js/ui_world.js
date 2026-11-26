// ui_world.js — screen renderers for the pre-game flow (era → realm →
// character) and the live play screen's HUD. Reads data from realms.js /
// titles.js / attributes.js / engine.js; writes only to the DOM.

let _selectedEraKey = null;
let _selectedRealmKey = null;
let _marriageTargetId = null;
let _marriageRealmKey = null;
let _marriageCategory = null; // "royal" | "noble"

function resetMarriageFlow() {
    _marriageTargetId = null;
    _marriageRealmKey = null;
    _marriageCategory = null;
}

// Leaves the current line (dead or not) and returns to the boot screen —
// the save already on disk (saveGame() runs after every action) is left
// in place so "Continue" can still pick it back up.
function goToMainMenu() {
    returnToMainMenu();
    resetMarriageFlow();
    _playViewTab = "chronicle";
    _selectedEraKey = null;
    _selectedRealmKey = null;
    const continueBtn = document.getElementById("continueBtn");
    if (continueBtn) {
        continueBtn.disabled = !hasSavedGame();
        continueBtn.textContent = hasSavedGame() ? "Continue" : "Continue (no save yet)";
    }
    showScreen("boot");
}

// Propose a marriage for the player, or arrange one for a child: pick a
// realm, then its royal family or its noble line, then a specific match —
// with the real cost of marrying above or beneath station shown before
// it's committed to, not after. The player always pays the cost and
// bears the shame, even when it's a child's match being arranged.
function renderMarriageSection(view, gameState, targetPerson) {
    const player = gameState.player;
    const target = targetPerson || player;
    const isSelf = target.id === player.id;
    const heading = isSelf ? "Propose a marriage" : `Arrange ${target.name}'s marriage`;

    if (!_marriageRealmKey) {
        const card = makeCard(heading, '<p class="muted">Choose a realm to seek a match in.</p>');
        if (!isSelf) {
            card.appendChild(makeChoiceButton("← Back to family overview", () => { resetMarriageFlow(); renderPlay(); }));
        }
        listRealms().forEach(realm => {
            const row = el("div", "stat", `<span>${realm.name}</span>`);
            row.appendChild(makeChoiceButton("Choose", () => { _marriageTargetId = target.id; _marriageRealmKey = realm.key; renderPlay(); }));
            card.appendChild(row);
        });
        view.appendChild(card);
        return;
    }

    const realm = getRealm(_marriageRealmKey);
    // Not every realm has a king or queen to marry into — Burgundy and
    // Brittany stop at Duke, Florence at Signore — so the category is
    // labeled with whatever this realm's ruling house actually is,
    // rather than always implying a crown.
    const rulingFamilyLabel = realmTopTier(_marriageRealmKey) >= 5 ? "Royal family" : "Ruling family";

    if (!_marriageCategory) {
        const card = makeCard(`${isSelf ? "A match" : `A match for ${target.name}`} in ${realm.name}`, `<p class="muted">The ${rulingFamilyLabel.toLowerCase()} itself, or the wider noble line?</p>`);
        card.appendChild(makeChoiceButton("← Choose a different realm", () => { _marriageRealmKey = null; renderPlay(); }));
        card.appendChild(makeChoiceButton(rulingFamilyLabel, () => { _marriageCategory = "royal"; renderPlay(); }));
        card.appendChild(makeChoiceButton("Noble line", () => { _marriageCategory = "noble"; renderPlay(); }));
        view.appendChild(card);
        return;
    }

    const card = makeCard(`${_marriageCategory === "royal" ? rulingFamilyLabel : "Noble line"} of ${realm.name}`, "");
    card.appendChild(makeChoiceButton("← Choose a different kind of match", () => { _marriageCategory = null; renderPlay(); }));
    const candidates = generateMarriageCandidatesForRealm(gameState, _marriageRealmKey, _marriageCategory, target);
    candidates.forEach(candidate => {
        const title = personDisplayTitle(candidate);
        const cost = marriageCost(effectiveStation(target), effectiveStation(candidate));
        const shame = marriageShame(effectiveStation(target), effectiveStation(candidate));
        let note = "A fitting match.";
        if (cost > 0) note = `Above ${isSelf ? "your" : "their"} station — costs ${cost} gold in dowry${isSelf ? "" : " (paid by you)"}.`;
        else if (shame > 0) note = `Beneath ${isSelf ? "your" : "their"} station — costs ${shame} prestige at court.`;
        const row = el("div", "stat", avatarRow(candidate, `<strong>${title} ${candidate.name}</strong>, age ${candidate.age}<br><span class="muted">${note}</span>`));
        const btn = makeChoiceButton(isSelf ? "Marry" : "Arrange", () => {
            if (arrangeMarriage(gameState, target, candidate)) {
                resetMarriageFlow();
            }
            saveGame();
            renderPlay();
        }, cost > 0 && player.gold < cost);
        row.appendChild(btn);
        card.appendChild(row);
    });
    view.appendChild(card);
}

// A stable, name-hashed fake "person" good enough for avatarSvg's
// procedural portrait — Legendary Lives figures don't have a real
// gameState person record until (or ever, mid-story) the game actually
// starts, but the portrait is part of knowing who you're looking at.
function legendaryPortraitPerson(figure) {
    return {
        id: hashString(figure.key || figure.name || ""),
        name: figure.name, gender: figure.gender || "M",
        tier: figure.portraitTier != null ? figure.portraitTier : (figure.startType === "ruler" ? 5 : 3),
        age: figure.age != null ? figure.age : 30,
        alive: true,
    };
}

// A meter bar for a 0-100 realm attribute — the same visual language
// World Leader/American Leader use for a country/city's starting
// condition, instead of a bare number.
function rulerMeterBar(label, value, inverse) {
    const pct = Math.max(0, Math.min(100, value));
    const good = inverse ? pct <= 20 : pct >= 60;
    const bad = inverse ? pct >= 50 : pct < 35;
    const color = good ? "var(--good)" : bad ? "var(--bad)" : "var(--warn)";
    return `<div class="meter"><div class="meter-top"><span>${label}</span><b>${Math.round(pct)}</b></div><div class="meter-bar"><i style="width:${pct}%;background:${color};"></i></div></div>`;
}

// Step 1 of 2: choose your ruler — the whole card is the click target,
// the same pattern World Leader/American Leader use for choosing a
// country/city, except what you're actually picking here is a specific
// historical person at a real moment in their life.
function renderRulerSelect() {
    const list = document.getElementById("rulerList");
    clearEl(list);
    listLegendaryFigures().filter(figure => figure.mode !== "story").forEach(figure => {
        const realm = getRealm(figure.realmKey);
        const beatCount = (figure.beats || []).length;
        const portrait = avatarSvg(legendaryPortraitPerson(figure), 48);
        const card = el("button", "ruler-card", `
            <div class="rc-head">${portrait}<div><b>${figure.name}</b><small>${realm.name} — born ${figure.birthYear}, age ${figure.age} in ${getEra(figure.eraKey || "1461").year}</small></div></div>
            <p class="rc-blurb">${figure.blurb}</p>
            <div class="rc-meters">
                ${rulerMeterBar("Wealth", realm.attributes.wealth)}
                ${rulerMeterBar("Stability", realm.attributes.stability)}
                ${rulerMeterBar("Military", realm.attributes.militaryStrength)}
            </div>
            <p class="muted small" style="margin-top:6px;">${beatCount > 0 ? `${beatCount} real, documented turning point${beatCount === 1 ? "" : "s"} to face as your own.` : "No scripted turning points yet — play it out through council, war, marriage, and the rest."}</p>
        `);
        card.addEventListener("click", () => {
            renderDossierScreen(figure.key);
            showScreen("dossierScreen");
        });
        list.appendChild(card);
    });
}

// Step 2 of 2: the dossier — the realm you're about to inherit, laid out
// the way World Leader's country dossier is: the person on one side, the
// real condition of the realm (meters, government, fault lines) on the
// other, then a single commit button.
function renderDossierScreen(figureKey) {
    const figure = LEGENDARY_FIGURES[figureKey];
    const realm = getRealm(figure.realmKey);
    const d = realm.dossier || {};
    const body = document.getElementById("dossierBody");
    clearEl(body);

    const head = el("div", "setup-head", `<div><div class="kicker">STEP 2 OF 2</div><h2>${realm.name}, ${getEra(figure.eraKey || "1461").year}</h2><p class="muted">${d.vibe || ""}</p></div>`);
    const backBtn = el("button", "back-btn", "&larr; Back");
    backBtn.addEventListener("click", () => showScreen("rulerSelect"));
    head.appendChild(backBtn);
    body.appendChild(head);

    const cols = el("div", "cols2", "");

    const leftCard = makeCard(figure.name, `
        <div style="display:flex;align-items:center;gap:12px;">${avatarSvg(legendaryPortraitPerson(figure), 64)}<div>
            <p class="muted" style="margin:0;">Born ${figure.birthYear} — beginning ${getEra(figure.eraKey || "1461").year} at age ${figure.age}.</p>
            ${figure.traits ? `<p class="muted" style="margin:2px 0 0;">${figure.traits.join(", ")}</p>` : ""}
        </div></div>
        <p>${figure.blurb}</p>
        ${d.narrativeHook ? `<p style="padding:8px 10px;border:1px solid var(--line2);border-radius:6px;background:var(--bg2);font-size:13px;">${d.narrativeHook}</p>` : ""}
    `);
    const beginBtn = makeChoiceButton("Begin your reign", () => {
        startLegendaryLife(figure.key);
        renderPlay();
        showScreen("play");
    });
    beginBtn.className = "btn-primary big";
    leftCard.appendChild(beginBtn);
    cols.appendChild(leftCard);

    const govLabel = { hereditary: "Hereditary", elective: "Elective", theocratic: "Theocratic (elected)" }[realm.government] || realm.government;
    const listBlock = (label, items) => (items && items.length) ? `<h4>${label}</h4><ul>${items.map(i => `<li>${i}</li>`).join("")}</ul>` : "";
    const rightCard = makeCard("The realm you'll inherit", `
        <div class="rc-meters">
            ${rulerMeterBar("Wealth", realm.attributes.wealth)}
            ${rulerMeterBar("Stability", realm.attributes.stability)}
            ${rulerMeterBar("Military strength", realm.attributes.militaryStrength)}
            ${rulerMeterBar("Vulnerability", realm.attributes.strategicVulnerability, true)}
        </div>
        <p class="muted"><strong>Government:</strong> ${govLabel} · <strong>Religion:</strong> ${realm.religion}</p>
        ${listBlock("Major problems", d.majorProblems)}
        ${listBlock("Major advantages", d.majorAdvantages)}
        ${listBlock("Political fault lines", d.politicalConflicts)}
    `);
    cols.appendChild(rightCard);

    body.appendChild(cols);
}

// Fallback path: found a brand-new line instead of playing a named
// historical figure — still a real member of a real realm's royal
// house, just not one of the documented figures above.
function renderRealmSelect() {
    const list = document.getElementById("realmList");
    clearEl(list);
    document.getElementById("realmSelectEraDesc").textContent =
        "Every realm here has a real ruler on its throne this year, 1461, and a real place in Europe's politics.";
    listRealms().forEach(realm => {
        const rulerTitle = realm.titleM === realm.titleF ? realm.titleM : (realm.ruler.gender === "F" ? realm.titleF : realm.titleM);
        const rulerLine = `${realm.ruler.name}, ${rulerTitle} of ${realm.name} (age ${realm.ruler.age})`;
        const attitudeLine = realm.ruler.traits ? `<p class="muted">Known to be ${realm.ruler.traits.join(" and ")}.</p>` : "";
        const note = realm.note ? `<p class="muted">${realm.note}</p>` : "";
        const card = el("button", "ruler-card", avatarRow(realm.ruler, `<b>${realm.name}</b>${realm.startable ? "" : "<br><small class=\"muted\">Not a starting dynasty</small>"}<p class="muted">${rulerLine}</p>${attitudeLine}${note}`));
        card.disabled = !realm.startable;
        card.addEventListener("click", () => {
            _selectedRealmKey = realm.key;
            renderCharacterCreate("1461", realm.key);
            showScreen("characterCreate");
        });
        list.appendChild(card);
    });
}

// Every start is a real member of the realm's own royal house — the
// ruler themself, or real blood of theirs — never a generated commoner
// or landless noble. This keeps the family tree's own royal-succession
// machinery (gameState.homeRulerId, royalHouseKey, the title chain) as
// the ONE path every game goes through, instead of a rarely-exercised
// special case alongside an ordinary noble start. Marrying the player's
// own children off to ordinary nobles later is untouched — only how the
// player's own life begins is restricted here.
function renderCharacterCreate(eraKey, realmKey) {
    const realm = getRealm(realmKey);
    document.getElementById("characterCreateIntro").textContent =
        `Begin as part of ${realm.name}'s own royal house this year, 1461 — the ruler themself, or real blood of theirs. Pick which life to live.`;

    const list = document.getElementById("characterList");
    clearEl(list);
    list.appendChild(candidateCard(eraKey, realmKey, createRulerCharacter(realmKey)));
    list.appendChild(candidateCard(eraKey, realmKey, createRulerRelativeCandidate(realmKey, "sibling")));
    list.appendChild(candidateCard(eraKey, realmKey, createRulerRelativeCandidate(realmKey, "sibling")));
    list.appendChild(candidateCard(eraKey, realmKey, createRulerRelativeCandidate(realmKey, "child")));
    list.appendChild(candidateCard(eraKey, realmKey, createRulerRelativeCandidate(realmKey, "child")));
}

function candidateCard(eraKey, realmKey, candidate) {
    const title = personDisplayTitle(candidate);
    const skillsLine = SKILL_KEYS.map(k => `${k[0].toUpperCase()}${k.slice(1)} ${candidate.skills[k]}`).join(" · ");
    const traitsLine = candidate.traits.join(", ");
    const body = avatarRow(candidate, `
        <p><strong>${title} ${candidate.name}</strong>, age ${candidate.age}</p>
        <p class="muted">${skillsLine}</p>
        <p class="muted">Traits: ${traitsLine}</p>
    `) + `<p class="muted">${candidate.blurb}</p>`;
    const card = makeCard(candidate.name, body);
    const btn = makeChoiceButton("Begin this life", () => {
        startNewGame(eraKey, realmKey, candidate);
        renderPlay();
        showScreen("play");
    });
    card.appendChild(btn);
    return card;
}

let _playViewTab = "chronicle";
// Which half of the center log card is showing: your own court life, or
// the wider world's history. Both read the same gameState.log — only the
// [World] tag (set by canon.js for entries with no direct stakeholder)
// decides which side an entry lands on.
let _chronicleSubTab = "personal";
// Which realm's dossier is showing on The Theater's map — defaults to
// the player's own home realm on first visit.
let _selectedTheaterRealm = null;

// Court standing isn't tracked as its own number — it's what vassals
// actually think of you, averaged, the same "respect" a real court would
// gossip about.
function courtStanding(gameState) {
    const people = getVassals(gameState);
    if (!people.length) return null;
    return Math.round(people.reduce((s, p) => s + p.opinion, 0) / people.length);
}

function safetyStatus(gameState) {
    if (gameState.war) return { label: "At War", bad: true };
    if (gameState.faction) return { label: "Revolt", bad: true };
    if (isExcommunicationRisk(gameState, gameState.realmKey)) return { label: "Excommunication risk", bad: true };
    const standing = courtStanding(gameState);
    if (standing != null && standing < 35) return { label: "Court unrest", bad: true };
    return { label: "Safe", bad: false };
}

// The people actually around the player right now, described the way a
// real court would talk about them — not a roster, a cast. This is the
// first thing the player sees: who you can trust, who's circling you,
// what your own marriage actually feels like — before any number does.
function renderCastOfCharacters(gameState) {
    const player = gameState.player;
    const people = [];

    const spouse = getSpouse(gameState, player.id);
    if (spouse && spouse.alive) {
        people.push({
            person: spouse,
            role: "your spouse",
            line: `${personalityFlavor(spouse)}.`,
            relative: true,
        });
    }

    const courtiers = getVassals(gameState);
    if (courtiers.length) {
        const ally = [...courtiers].sort((a, b) => b.opinion - a.opinion)[0];
        const rival = [...courtiers].sort((a, b) => a.opinion - b.opinion)[0];
        if (ally && ally.opinion >= 55) {
            people.push({ person: ally, role: "closest to you at court", line: `${relationshipLabel(ally.opinion)} — ${personalityFlavor(ally)}.` });
        }
        if (rival && rival.opinion < 45 && rival !== ally) {
            people.push({ person: rival, role: "a name to watch", line: `${relationshipLabel(rival.opinion)} — ${personalityFlavor(rival)}.` });
        }
    }

    if (gameState.faction) {
        const leader = gameState.vassals[gameState.faction.memberIds[0]];
        if (leader) {
            people.push({ person: leader, role: "openly scheming against you", line: `demanding ${gameState.faction.type === "depose" ? "your abdication" : "independence"} — and not alone in it.` });
        }
    }

    if (gameState.royalCourt && gameState.royalCourt.status) {
        const realm = getRealm(gameState.realmKey);
        people.push({ person: { name: realm.ruler.name, gender: realm.ruler.gender, tier: realmTopTier(gameState.realmKey), alive: true, id: "ruler-" + gameState.realmKey }, role: `the ${realmTopTitle(gameState.realmKey, realm.ruler.gender)} you serve`, line: `you are ${gameState.royalCourt.status} — favor ${gameState.royalCourt.favor}.` });
    }

    const children = getChildren(gameState, player.id).filter(c => c.alive);
    children.slice(0, 2).forEach(child => {
        const grown = child.age >= 16;
        const focusKey = grown ? null : getEducationFocus(gameState, child.id);
        const focus = focusKey && EDUCATION_FOCI.find(f => f.key === focusKey);
        const line = child.spouseId
            ? `married now, and making their own way${child.royalHouseKey ? ` with royal blood of ${getRealm(child.royalHouseKey).name} in their children to come` : ""}.`
            : grown
                ? `of an age to be married off, if the right match can be found.`
                : focus
                    ? `being raised for ${focus.name.toLowerCase()}, still too young to know what it will make of them.`
                    : `still a child, growing up watching everything you do.`;
        people.push({ person: child, role: `your ${child.gender === "F" ? "daughter" : "son"}, age ${child.age}`, line, relative: true });
    });

    const parents = getParents(gameState, player.id).filter(p => p.alive);
    parents.forEach(parent => {
        people.push({ person: parent, role: parent.gender === "F" ? "your mother" : "your father", line: `${personalityFlavor(parent)}, and still watching how you carry the family name.`, relative: true });
    });

    if (!people.length) return null;

    const card = makeCard("Your Circle", "");
    people.forEach(({ person, role, line, relative }) => {
        const row = el("div", "stat", avatarRow(person, `<strong>${person.name}</strong> <span class="muted">— ${role}</span><br><span class="muted">${line}</span>`));
        card.appendChild(row);
        if (relative && !gameState.gameOver) appendRelativeActions(card, gameState, person.id);
    });
    return card;
}

// The thing the earlier version of this game had and this one didn't:
// family isn't just something you read about, it's loyalty you actively
// work at — ask for gold, ask for political support, send a gift, or
// simply spend real time with someone. Shared by the Your World cast and
// the Family tab's own lists.
function appendRelativeActions(container, gameState, personId) {
    const person = getPerson(gameState, personId);
    if (!person || !person.alive) return;
    const wrap = el("div", null, "");
    wrap.style.margin = "4px 0 14px";
    const loyalty = relativeLoyalty(person);
    wrap.appendChild(el("div", null, `<span class="muted" style="font-size:12px;">Loyalty to you: ${Math.round(loyalty)}/100</span><div class="meter" style="margin:3px 0 8px;"><span style="width:${loyalty}%"></span></div>`));
    const btnRow = el("div", null, "");
    btnRow.style.display = "flex";
    btnRow.style.flexWrap = "wrap";
    btnRow.style.gap = "6px";

    if (person.age >= 16) {
        btnRow.appendChild(makeChoiceButton("Ask for gold", () => {
            askRelativeForGold(gameState, personId);
            saveGame();
            renderPlay();
        }, !canAskRelativeForGold(gameState, personId)));

        btnRow.appendChild(makeChoiceButton("Ask for support", () => {
            askRelativeForSupport(gameState, personId);
            saveGame();
            renderPlay();
        }, !canAskRelativeForSupportSeparately(gameState, personId)));
    }

    btnRow.appendChild(makeChoiceButton("Send a gift (20 gold)", () => {
        sendGiftToRelative(gameState, personId, 20);
        saveGame();
        renderPlay();
    }, (gameState.player.gold || 0) < 20));

    btnRow.appendChild(makeChoiceButton("Spend time together", () => {
        spendTimeWithRelative(gameState, personId);
        saveGame();
        renderPlay();
    }, !canSpendTimeWithRelative(gameState, personId)));

    wrap.appendChild(btnRow);
    container.appendChild(wrap);
}

const DOCK_VIEWS = [
    { key: "chronicle", name: "Your World", icon: "🎭" },
    { key: "realms", name: "The Theater", icon: "🗺️" },
    { key: "domain", name: "Crown Lands", icon: "🏰" },
    { key: "economy", name: "Economy", icon: "💹" },
    { key: "culture", name: "Culture", icon: "🎭" },
    { key: "laws", name: "Laws", icon: "📜" },
    { key: "military", name: "Military", icon: "⚔️" },
    { key: "family", name: "Family", icon: "👪" },
    { key: "court", name: "Court", icon: "🏛️" },
    { key: "church", name: "Church", icon: "⛪" },
    { key: "intrigue", name: "Intrigue", icon: "🗡️" },
];

function dockBadge(gameState, key) {
    if (key === "court" && gameState.faction) return "!";
    if (key === "court" && typeof canBecomeFavorite === "function" && canBecomeFavorite(gameState)) return "★";
    if (key === "church" && isExcommunicationRisk(gameState, gameState.realmKey)) return "!";
    if (key === "intrigue" && gameState.hostileScheme && gameState.hostileScheme.discovered) return "⚠";
    if (key === "intrigue" && gameState.war) return "⚔";
    if (key === "military" && standingUpkeep(gameState) > (gameState.player.gold || 0) && standingUpkeep(gameState) > 0) return "!";
    if (key === "family" && canTryForChild(gameState)) return "♥";
    return null;
}

// Every pending decision or succession beat opens as a modal "scene" —
// the situation-room pattern this UI is modeled on — instead of an inline
// card sitting in the page underneath the HUD.
function renderSceneModal() {
    const container = document.getElementById("scene");
    if (!container) return;
    const succession = gameState.pendingSuccessionScene;
    const decision = gameState.pendingDecision;
    clearEl(container);
    if (!succession && !decision) {
        container.classList.remove("open");
        return;
    }

    const card = el("div", "scene-card");
    if (succession) {
        card.innerHTML = `<div class="kicker">THE LINE CONTINUES</div><span class="scene-icon">👑</span><h2>${succession.deceasedName} has died</h2>
            <div class="scene-text">
                <p>${succession.deceasedName} has passed away at age ${succession.deceasedAge}, after ${succession.highlight}.</p>
                <p><strong>${succession.heirName}</strong> now succeeds as ${succession.title} of ${succession.realmName}.</p>
                <p class="muted">You inherit a realm that is ${succession.assessment}.</p>
            </div>`;
        const choices = el("div", "scene-choices");
        const btn = makeChoiceButton("Continue the family's story", () => {
            gameState.pendingSuccessionScene = null;
            saveGame();
            renderPlay();
        });
        btn.className = "choice-btn";
        choices.appendChild(btn);
        card.appendChild(choices);
    } else {
        card.innerHTML = `<div class="kicker">A DECISION AWAITS</div><span class="scene-icon">⚡</span><h2>${decision.title}</h2><div class="scene-text"><p>${decision.text}</p></div>`;
        const choices = el("div", "scene-choices");
        decision.options.forEach((option, index) => {
            const btn = makeChoiceButton(option.label, () => {
                resolveDecision(gameState, index);
                saveGame();
                renderPlay();
            });
            btn.className = "choice-btn";
            choices.appendChild(btn);
        });
        card.appendChild(choices);
    }
    container.appendChild(card);
    container.classList.add("open");
}

function renderPlay() {
    const realm = getRealm(gameState.realmKey);
    const player = gameState.player;
    const title = player.churchTier != null ? churchRankName(player.churchTier) : fullPersonTitle(player);

    const hud = document.getElementById("hud");
    clearEl(hud);

    const left = el("div", "hud-left");
    left.innerHTML = `<div class="hud-portrait">${avatarSvg(player, 46)}</div><div><div class="hud-country">${realm.name}</div><div class="hud-leader">${title} ${player.name} — age ${player.age}</div></div>`;
    hud.appendChild(left);

    const standing = courtStanding(gameState);
    const safety = safetyStatus(gameState);
    const stats = el("div", "hud-stats");
    const tile = (label, value, cls) => `<div class="hstat ${cls || ""}"><small>${label}</small><b>${value}</b></div>`;
    stats.innerHTML =
        tile("Year", gameState.year, "date") +
        tile("Gold", player.gold) +
        tile("Prestige", player.prestige) +
        tile("Piety", player.piety) +
        tile("Standing", standing != null ? `${standing}%` : "—") +
        tile("Stress", stressLabel(player.stress || 0), (player.stress || 0) >= STRESS_BREAKING_POINT - 15 ? "bad" : "") +
        tile("Safety", safety.label, safety.bad ? "bad" : "good");
    hud.appendChild(stats);

    if (gameState.war) {
        const warRealm = getRealm(gameState.war.targetRealmKey);
        const yearsAtWar = gameState.year - gameState.war.startYear;
        hud.appendChild(el("span", "badge bad", `⚔ At war with ${warRealm.name} — ${yearsAtWar}y, score ${gameState.war.warScore}`));
    }
    if (gameState.faction) {
        hud.appendChild(el("span", "badge bad", `⚠ Vassals in open revolt`));
    }
    if (gameState.gameOver) {
        hud.appendChild(el("span", "badge bad", gameState.gameOverReason));
    }

    const dock = document.getElementById("dock");
    clearEl(dock);
    const hasPendingDecision = !!gameState.pendingDecision;
    const hasPendingScene = !!gameState.pendingSuccessionScene;
    const advanceBtn = el("button", "dock-btn btn-primary", hasPendingScene || hasPendingDecision ? "⏭ Resolve the scene first" : "⏭ Advance a year");
    advanceBtn.disabled = !player.alive || gameState.gameOver || hasPendingDecision || hasPendingScene;
    advanceBtn.addEventListener("click", () => {
        advanceYear();
        saveGame();
        renderPlay();
    });
    dock.appendChild(advanceBtn);
    DOCK_VIEWS.forEach(v => {
        const badge = dockBadge(gameState, v.key);
        const btn = el("button", `dock-btn${_playViewTab === v.key ? " active" : ""}`, `${v.icon} <span>${v.name}</span>${badge ? `<em class="dock-badge">${badge}</em>` : ""}`);
        btn.addEventListener("click", () => { _playViewTab = v.key; renderPlay(); });
        dock.appendChild(btn);
    });

    // There was never a way out of a dead line, or simply back to the
    // menu to start over — this is always available, not just on game
    // over, so no one is ever stuck.
    const menuBtn = el("button", `dock-btn${gameState.gameOver ? " btn-primary" : ""}`, gameState.gameOver ? "🏠 Return to the main menu" : "🏠 Main Menu");
    menuBtn.addEventListener("click", () => { goToMainMenu(); });
    dock.appendChild(menuBtn);

    renderSceneModal();
    renderPlayView();
}

// Whichever title actually applies right now: a consort tie (your
// spouse just became king, you're queen) outranks a generic land-tier
// title, which outranks nothing at all. Recomputed live every render,
// so a succession elsewhere updates everyone's title the moment it
// happens, with no separate step needed.
function fullPersonTitle(person) {
    // Being a reigning monarch in your own right — home realm or a
    // foreign one married or inherited in — always outranks a relational
    // title a moment later would otherwise produce (Queen Mother, Prince
    // Consort, Princess by marriage...). Checked first, not folded into
    // royalRelationTitle, so it can never lose to a relational match.
    const ownRegnant = typeof personOwnRegnantTitle === "function" ? personOwnRegnantTitle(gameState, person) : null;
    if (ownRegnant) return ownRegnant;
    const royalTitle = royalRelationTitle(gameState, person);
    if (royalTitle) return royalTitle;
    return personDisplayTitle(person);
}

function personLine(person, relation) {
    const alive = person.alive ? `age ${person.age}` : `died at ${person.age}`;
    const traitsLine = person.traits && person.traits.length ? ` <span class="muted">(${person.traits.join(", ")})</span>` : "";
    const title = fullPersonTitle(person);
    return avatarRow(person, `<strong>${title} ${person.name}</strong> — ${relation}, ${alive}${traitsLine}`);
}

// The Royal Diary — who you ARE right now, not the kingdom. Your own
// profile, the way a Sims panel would show it, with the people closest
// to you right below it, each with their real loyalty, not a trait tag.
function renderDiaryColumn(gameState) {
    const player = gameState.player;
    const realm = getRealm(gameState.realmKey);
    const title = player.churchTier != null ? churchRankName(player.churchTier) : fullPersonTitle(player);
    const col = el("div", "col-diary", "");

    const card = makeCard("Royal Diary", "");
    card.appendChild(el("div", null, `
        <div style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;">
            <div class="player-portrait-frame">${avatarSvg(player, 88)}</div>
            <h3 style="margin:6px 0 0;">${title} ${player.name}</h3>
            <p class="muted" style="margin:0;">${realm.name} — age ${player.age}</p>
            <p class="muted" style="margin:0;">${player.traits && player.traits.length ? player.traits.join(" · ") : ""}</p>
        </div>
    `));
    const stress = player.stress || 0;
    card.appendChild(el("div", null, `<p style="margin:12px 0 2px;font-size:13px;"><strong>Stress</strong> — ${stressLabel(stress)}</p><div class="meter"><span style="width:${stress}%;background:linear-gradient(90deg,var(--vert-bright),var(--gilt) 60%,var(--gules-bright));"></span></div>`));
    col.appendChild(card);

    const spouse = getSpouse(gameState, player.id);
    const children = getChildren(gameState, player.id).filter(c => c.alive);
    if ((spouse && spouse.alive) || children.length) {
        const relCard = makeCard("Closest to you", "");
        if (spouse && spouse.alive) {
            const loyalty = Math.round(relativeLoyalty(spouse));
            relCard.appendChild(el("div", "stat", avatarRow(spouse, `<strong>${spouse.name}</strong><br><span class="muted">spouse — loyalty ${loyalty}</span>`)));
        }
        children.slice(0, 3).forEach(c => {
            const loyalty = Math.round(relativeLoyalty(c));
            relCard.appendChild(el("div", "stat", avatarRow(c, `<strong>${c.name}</strong><br><span class="muted">${c.gender === "F" ? "daughter" : "son"}, age ${c.age} — loyalty ${loyalty}</span>`)));
        });
        col.appendChild(relCard);
    }
    return col;
}

function renderPlayView() {
    const view = document.getElementById("view");
    clearEl(view);
    const player = gameState.player;

    if (_playViewTab === "chronicle") {
        const grid = el("div", "cols3", "");

        grid.appendChild(renderDiaryColumn(gameState));

        const dramaCol = el("div", "col-drama", "");
        const logCard = makeCard("", "");
        // Personal Court Chronicles vs. Geopolitical Chronicles — the same
        // gameState.log, split by the "[World]" tag canon.js already
        // applies to entries with no direct stakeholder. Your own life is
        // the default view; the wider world's history is one click away
        // rather than hidden entirely.
        const tabRow = el("div", "sub-tab-row", "");
        const personalBtn = el("button", `sub-tab-btn${_chronicleSubTab === "personal" ? " active" : ""}`, "Personal Court Chronicles");
        personalBtn.addEventListener("click", () => { _chronicleSubTab = "personal"; renderPlay(); });
        const worldBtn = el("button", `sub-tab-btn${_chronicleSubTab === "geopolitical" ? " active" : ""}`, "Geopolitical Chronicles");
        worldBtn.addEventListener("click", () => { _chronicleSubTab = "geopolitical"; renderPlay(); });
        tabRow.appendChild(personalBtn);
        tabRow.appendChild(worldBtn);
        logCard.appendChild(tabRow);

        const isWorld = _chronicleSubTab === "geopolitical";
        const entries = gameState.log.filter(e => isWorld === e.text.startsWith("[World]")).slice(-12).reverse();
        if (!entries.length) {
            logCard.appendChild(el("p", "muted", isWorld
                ? "The wider world holds still, for now — no great news has reached here yet."
                : "Nothing has happened yet — the story starts now."));
        }
        entries.forEach(e => logCard.appendChild(el("p", "muted", `${e.year} — ${isWorld ? e.text.replace(/^\[World\] /, "") : e.text}`)));
        dramaCol.appendChild(logCard);
        grid.appendChild(dramaCol);

        const socialCol = el("div", "col-social", "");
        const castCard = renderCastOfCharacters(gameState);
        if (castCard) socialCol.appendChild(castCard);
        else socialCol.appendChild(makeCard("Your circle", '<p class="muted">No one close to you yet, or standing out at court. That will change.</p>'));
        grid.appendChild(socialCol);

        view.appendChild(grid);
        return;
    }

    // The Theater's shared status read — one realm's live situation,
    // reused by both the map node's color and the dossier panel's status
    // line so the two never disagree.
    function theaterRealmStatus(gs, realm) {
        const isHome = realm.key === gs.realmKey;
        const atWar = gs.war && gs.war.targetRealmKey === realm.key;
        const tied = (gs.claims || []).some(c => c.realmKey === realm.key && c.type === "marriage");
        const tracked = gs.foreignRoyals && gs.foreignRoyals[realm.key];
        const ruler = tracked ? getPerson(gs, tracked) : null;
        const rulerAlive = ruler && ruler.alive;
        const stability = effectiveStability(gs, realm.key);

        if (isHome) return { fill: "var(--gilt-bright)", statusLine: "Your own realm" };
        if (atWar) return { fill: "var(--gules-bright)", statusLine: "At war with you" };
        if (tracked && !rulerAlive) return { fill: "var(--gules)", statusLine: "The throne stands empty" };
        if (tied) return { fill: "var(--gilt)", statusLine: "Bound to your family by marriage" };
        if (stability < 35) return { fill: "#8a6a4a", statusLine: `Stability ${stability} — unstable` };
        return { fill: "var(--panel-border)", statusLine: `Stability ${stability}` };
    }

    // A real territory map — realm_shapes.js's actual historical-border
    // outlines (15 of 22 from a real 1492-snapshot dataset, the nearest
    // year available; 7 hand-approximated where that source doesn't
    // carry them separately), filled by each realm's live status.
    // Clicking a territory selects it for the dossier panel; it updates
    // every render, so a war, a marriage tie, or a throne falling empty
    // shows up here the moment it happens.
    function renderTheaterMapSvg(gs) {
        const realms = listRealms();
        const shapes = realms.map(realm => {
            const d = REALM_SHAPE_PATHS[realm.key];
            if (!d) return "";
            const status = theaterRealmStatus(gs, realm);
            const selected = realm.key === _selectedTheaterRealm;
            return `<path class="theater-node" data-realm="${realm.key}" d="${d}" fill="${status.fill}" fill-opacity="0.82" stroke="${selected ? "var(--ink)" : "var(--bg-deep)"}" stroke-width="${selected ? 0.45 : 0.18}" />`;
        }).join("");

        const labels = realms.map(realm => {
            const c = REALM_SHAPE_CENTROIDS[realm.key];
            if (!c) return "";
            return `<text class="theater-node" data-realm="${realm.key}" x="${c.x}" y="${c.y}" font-size="2.3" fill="var(--ink)" text-anchor="middle" paint-order="stroke" stroke="var(--bg-deep)" stroke-width="0.35">${realm.name}</text>`;
        }).join("");

        return `<svg viewBox="${REALM_MAP_VIEWBOX}" style="width:100%;height:auto;display:block;" preserveAspectRatio="xMidYMid meet">${shapes}${labels}</svg>`;
    }

    // The click-through dossier — everything The Theater's old flat card
    // grid showed (ruler, status, relations) plus the realm's real
    // historical texture (realms.js's dossier field): government,
    // institutions, industries, resources, the peoples who actually live
    // there, the real political fault lines, and what's actually strong
    // or fragile about it right now.
    function renderRealmDossierPanel(gs, realmKey) {
        const realm = getRealm(realmKey);
        const isHome = realmKey === gs.realmKey;
        const status = theaterRealmStatus(gs, realm);
        const tracked = gs.foreignRoyals && gs.foreignRoyals[realmKey];
        const ruler = tracked ? getPerson(gs, tracked) : null;
        const rulerAlive = ruler && ruler.alive;
        const rulerName = rulerAlive ? ruler.name : realm.ruler.name;
        const rulerTitle = rulerAlive ? realmTopTitle(realmKey, ruler.gender) : realmTopTitle(realmKey, realm.ruler.gender);
        const relations = !isHome && typeof relationsWith === "function" ? relationsWith(gs, realmKey) : null;
        const d = realm.dossier || {};
        const govLabel = { hereditary: "Hereditary", elective: "Elective", theocratic: "Theocratic (elected)" }[realm.government] || realm.government;

        const listBlock = (label, items) => (items && items.length)
            ? `<p class="muted" style="margin:8px 0 2px;"><strong>${label}</strong></p><ul style="margin:0 0 2px 18px;padding:0;">${items.map(i => `<li class="muted" style="font-size:13px;">${i}</li>`).join("")}</ul>`
            : "";

        const body = `
            ${d.vibe ? `<p style="margin:2px 0 8px;font-style:italic;">${d.vibe}</p>` : ""}
            <p class="muted" style="margin:2px 0;">${gs.year} — ${rulerTitle} ${rulerName}${tracked ? (rulerAlive ? " (your own bloodline)" : "") : ""}</p>
            <p class="muted" style="margin:2px 0;font-size:13px;">${status.statusLine}</p>
            ${relations != null ? `<p class="muted" style="margin:2px 0;font-size:13px;">Relations: ${relations}/100</p>` : ""}
            ${d.narrativeHook ? `<p style="margin:10px 0;padding:8px 10px;border:1px solid var(--gilt);border-radius:6px;background:rgba(201,151,26,0.08);font-size:13px;">${d.narrativeHook}</p>` : ""}
            <p class="muted" style="margin:8px 0 2px;"><strong>Government:</strong> ${govLabel}${realm.note ? ` — ${realm.note}` : ""}</p>
            ${listBlock("Institutions", d.institutions)}
            ${listBlock("Major industries", d.majorIndustries)}
            ${listBlock("Resources", d.resources)}
            ${listBlock("Peoples", d.culturalGroups)}
            ${listBlock("Political fault lines", d.politicalConflicts)}
            ${listBlock("Strongest factions", d.strongestFactions)}
            ${listBlock("Major problems", d.majorProblems)}
            ${listBlock("Major advantages", d.majorAdvantages)}
        `;

        const card = makeCard(realm.name, body);
        if (!isHome && !gs.gameOver && typeof sendEnvoy === "function") {
            card.appendChild(makeChoiceButton(`Send an envoy (${ENVOY_COST} gold)`, () => {
                sendEnvoy(gs, realmKey);
                saveGame();
                renderPlay();
            }, !canSendEnvoy(gs, realmKey)));
        }
        return card;
    }

    // The Theater — a strategic overview of every realm in play, not a
    // literal map: elegant cards instead of ASCII geography, each one
    // reading the realm's actual live state (a tracked succession, a war,
    // a marriage tie, its stability) rather than a static flavor blurb.
    if (_playViewTab === "realms") {
        if (!_selectedTheaterRealm || !getRealm(_selectedTheaterRealm)) _selectedTheaterRealm = gameState.realmKey;

        const layout = el("div", "theater-layout", "");
        // The hand-drawn map only exists for 1461's own Europe — any other
        // era still gets the real realm roster and dossiers below, just
        // without a literal map under them.
        const hasMap = listRealms().some(r => REALM_SHAPE_PATHS[r.key]);
        const mapCard = makeCard(`The wider world, ${gameState.year}`, hasMap ? renderTheaterMapSvg(gameState) : '<p class="muted">No drawn map for this era yet — the realms themselves, below, are real.</p>');
        mapCard.querySelectorAll(".theater-node").forEach(node => {
            node.addEventListener("click", () => {
                _selectedTheaterRealm = node.getAttribute("data-realm");
                renderPlay();
            });
        });
        layout.appendChild(mapCard);
        layout.appendChild(renderRealmDossierPanel(gameState, _selectedTheaterRealm));
        view.appendChild(layout);
        return;
    }

    if (_playViewTab === "domain") {
        const holdings = getDomain(gameState);
        const vassals = getVassals(gameState);

        // The whole country, named plainly, before any of the crown's own
        // holdings below it — Crown Lands are the ruler's own, personally
        // managed demesne, a real but small part of a realm this much
        // bigger. The Economy tab is where the realm's wider productive
        // base (everyone else's land and labor) actually gets developed.
        setupPopulation(gameState);
        const realm = getRealm(gameState.realmKey);
        view.appendChild(makeCard(`${realm.name}, in whole`, `
            <div class="stat"><span>Population</span><span><strong>${formatPopulation(gameState.population)}</strong> people</span></div>
            <p class="muted">What follows below is the crown's own personal land — your Crown Lands — a small part of this whole country. The realm's wider economy is developed on its own tab.</p>
        `));

        // Crown Revenue — feudal dues, tolls, and mint rights owed to the
        // rank itself, present whether a holding is developed or not; the
        // treasury's real backbone, shown alongside (not folded into)
        // what the personally-managed lands below add on top of it.
        const revenue = crownRevenue(gameState);
        if (revenue > 0) {
            view.appendChild(makeCard("Crown Revenue", `<p class="muted">${revenue} gold/year — feudal dues, tolls, and mint rights owed to the crown itself, regardless of how your own lands are run.</p>`));
        }

        // "How much my lands are bringing in" — the same real numbers
        // tickDomain applies every year, added up front rather than
        // left to be inferred from watching the gold counter move.
        if (holdings.length) {
            const totals = domainIncomeSummary(gameState);
            const bits = [];
            if (totals.gold) bits.push(`${totals.gold} gold/yr`);
            if (totals.levies) bits.push(`${totals.levies} levies`);
            if (totals.piety) bits.push(`${totals.piety} piety/yr`);
            view.appendChild(makeCard("Your Crown Lands, this year", `<p class="muted">${bits.length ? bits.join(" · ") : "Nothing in hand is yielding yet."}</p>`));
        } else {
            view.appendChild(makeCard("Your Crown Lands", '<p class="muted">No holdings of your own yet — that comes with a landed title.</p>'));
        }

        // How you choose to run what's in hand — a standing policy, not a
        // one-off purchase, giving "invest in my lands or extract from
        // them" a real, ongoing answer rather than only buy/develop clicks.
        if (holdings.length) {
            const activePolicy = domainPolicy(gameState);
            const policyCard = makeCard("How you run your lands", `<p class="muted">Currently: <strong>${activePolicy.name}</strong> — ${activePolicy.desc}</p>`);
            Object.values(DOMAIN_POLICIES).forEach(p => {
                if (p.key === activePolicy.key) return;
                policyCard.appendChild(makeChoiceButton(`Switch to ${p.name} — ${p.desc}`, () => {
                    setDomainPolicy(gameState, p.key);
                    saveGame();
                    renderPlay();
                }, !!gameState.gameOver));
            });
            view.appendChild(policyCard);
        }

        holdings.forEach(holding => {
            const typeInfo = HOLDING_TYPES.find(t => t.key === holding.type);
            const vassal = holding.grantedToVassalId ? vassals.find(v => v.id === holding.grantedToVassalId) : null;
            const status = vassal ? `granted to ${vassal.name}` : "in hand";
            const currentYield = holdingYieldLine(holdingYield(gameState, holding));
            const card = makeCard(`${typeInfo.name} (level ${holding.level}) — ${status}`, `<p class="muted">${typeInfo.desc}</p><p class="muted">Currently producing: ${currentYield}</p>`);
            if (!gameState.gameOver) {
                if (vassal) {
                    card.appendChild(makeChoiceButton("Revoke", () => {
                        revokeHolding(gameState, holding.id);
                        saveGame();
                        renderPlay();
                    }, !crownAuthorityInfo(gameState.crownAuthority[gameState.realmKey] || 0).canRevokeTitlesFreely));
                } else {
                    const nextYield = holdingYieldLine(holdingYield(gameState, holding, holding.level + 1));
                    card.appendChild(el("p", "muted", `At level ${holding.level + 1}: ${nextYield}`));
                    card.appendChild(makeChoiceButton(`Develop (${holding.level * 40} gold)`, () => {
                        developHolding(gameState, holding.id);
                        saveGame();
                        renderPlay();
                    }, player.gold < holding.level * 40));
                    if (vassals.length) {
                        const grantRow = el("div", null, "");
                        grantRow.style.display = "flex";
                        grantRow.style.gap = "8px";
                        grantRow.style.alignItems = "center";
                        grantRow.style.marginTop = "6px";
                        const select = document.createElement("select");
                        vassals.forEach(v => {
                            const opt = document.createElement("option");
                            opt.value = v.id;
                            opt.textContent = v.name;
                            select.appendChild(opt);
                        });
                        grantRow.appendChild(select);
                        grantRow.appendChild(makeChoiceButton("Grant", () => {
                            grantHolding(gameState, holding.id, Number(select.value));
                            saveGame();
                            renderPlay();
                        }));
                        card.appendChild(grantRow);
                    }
                }
            }
            view.appendChild(card);
        });

        const max = DOMAIN_MAX_BY_TIER[player.tier] || 0;
        if (max > 0) {
            const cost = buyHoldingCost(gameState);
            const buyCard = makeCard("Buy more land", `<p class="muted">${holdings.length} of ${max} holdings a title at your rank could plausibly absorb. Next purchase: ${cost} gold.</p>`);
            if (!gameState.gameOver) {
                HOLDING_TYPES.forEach(type => {
                    buyCard.appendChild(makeChoiceButton(`Buy a ${type.name.toLowerCase()}`, () => {
                        buyHolding(gameState, type.key);
                        saveGame();
                        renderPlay();
                    }, !canBuyHolding(gameState)));
                });
            }
            view.appendChild(buyCard);
        }

        // Proactive frontier defense — a standing investment, not a
        // per-year reaction: once built, it nullifies border-raid risk
        // (decisions.js) outright rather than just softening it.
        const frontierNeighbors = typeof neighborsOf === "function" ? neighborsOf(gameState.realmKey) : [];
        if (frontierNeighbors.length) {
            const fortifyBody = gameState.borderFortified
                ? `<p class="muted">The frontier is fortified — walls, watchtowers, and standing garrisons. Raiders look elsewhere.</p>`
                : `<p class="muted">Bordering ${frontierNeighbors.map(k => getRealm(k).name).join(", ")}. An unfortified frontier is exposed to raids when a neighbor turns unstable or hostile.</p>`;
            const fortifyCard = makeCard("Frontier defense", fortifyBody);
            if (!gameState.gameOver && !gameState.borderFortified) {
                fortifyCard.appendChild(makeChoiceButton(`Fortify the border (${BORDER_FORTIFICATION_COST} gold)`, () => {
                    fortifyBorder(gameState);
                    saveGame();
                    renderPlay();
                }, !canFortifyBorder(gameState)));
            }
            view.appendChild(fortifyCard);
        }
        return;
    }

    if (_playViewTab === "economy") {
        setupPopulation(gameState);
        setupEconomy(gameState);
        const total = totalEconomyYield(gameState);
        view.appendChild(makeCard("The realm's economy", `
            <p class="muted">Developed with real gold, paying out more every year as it grows and as the realm's own population (${formatPopulation(gameState.population)}) grows with it — distinct from your own Crown Lands, which only ever cover a fraction of this.</p>
            <div class="stat"><span><strong>Total yearly output</strong></span><span><strong>${total} gold</strong></span></div>
        `));
        ECONOMY_SECTORS.forEach(sector => {
            const level = sectorLevel(gameState, sector.key);
            const yearly = sectorYield(gameState, sector.key);
            const cost = sectorDevelopCost(gameState, sector.key);
            const card = makeCard(`${sector.icon} ${sector.name} — level ${level}/${ECONOMY_MAX_LEVEL}`, `
                <p class="muted">${sector.desc}</p>
                ${rulerMeterBar("Development", (level / ECONOMY_MAX_LEVEL) * 100)}
                <p class="muted small">Currently yielding ${yearly} gold/year.</p>
            `);
            if (!gameState.gameOver) {
                card.appendChild(makeChoiceButton(level >= ECONOMY_MAX_LEVEL ? "Fully developed" : `Invest (${cost} gold)`, () => {
                    developSector(gameState, sector.key);
                    saveGame();
                    renderPlay();
                }, !canDevelopSector(gameState, sector.key)));
            }
            view.appendChild(card);
        });
        return;
    }

    if (_playViewTab === "culture") {
        setupCulture(gameState);
        const fashion = currentFashion(gameState);
        const fashionCard = makeCard("The Court's Own Fashion", `<p class="muted">Currently: <strong>${fashion.name}</strong> — ${fashion.desc}</p>`);
        COURT_FASHIONS.forEach(f => {
            if (f.key === fashion.key) return;
            if (!gameState.gameOver) {
                fashionCard.appendChild(makeChoiceButton(`Adopt ${f.name}`, () => {
                    setFashion(gameState, f.key);
                    saveGame();
                    renderPlay();
                }));
            }
        });
        view.appendChild(fashionCard);

        const tournamentCard = makeCard("Host a Royal Tournament", `<p class="muted">A real, visible show of magnificence the whole court turns out for — ${TOURNAMENT_COST} gold, a real prestige and opinion boost, once every ${TOURNAMENT_COOLDOWN} years.</p>`);
        if (!gameState.gameOver) {
            tournamentCard.appendChild(makeChoiceButton(`Host a tournament (${TOURNAMENT_COST} gold)`, () => {
                hostTournament(gameState);
                saveGame();
                renderPlay();
            }, !canHostTournament(gameState)));
        }
        view.appendChild(tournamentCard);

        const commissionsCard = makeCard("Royal Commissions", '<p class="muted">Built once, and remembered for a reign.</p>');
        CULTURE_COMMISSIONS.forEach(c => {
            const built = cultureBuilt(gameState, c.key);
            const row = el("div", "stat", `<span>${c.icon} <strong>${c.name}</strong>${built ? " — built" : ""}<br><span class="muted small">${c.desc}</span></span>`);
            if (!built && !gameState.gameOver) {
                row.appendChild(makeChoiceButton(`Commission (${c.cost} gold)`, () => {
                    commission(gameState, c.key);
                    saveGame();
                    renderPlay();
                }, !canCommission(gameState, c.key)));
            }
            commissionsCard.appendChild(row);
        });
        view.appendChild(commissionsCard);
        return;
    }

    if (_playViewTab === "laws") {
        setupLaws(gameState);
        const caLevel = gameState.crownAuthority[gameState.realmKey] || 0;
        const caInfo = crownAuthorityInfo(caLevel);
        const caCard = makeCard("Crown Authority", `<p><strong>${caInfo.name}</strong></p><p class="muted">${caInfo.desc}</p>`);
        if (!gameState.gameOver) {
            caCard.appendChild(makeChoiceButton("Raise Crown Authority", () => {
                raiseCrownAuthority(gameState);
                saveGame();
                renderPlay();
            }, !canRaiseCrownAuthority(gameState)));
        }
        view.appendChild(caCard);

        const successionCard = makeCard("Succession", "");
        const currentSuccessionLaw = SUCCESSION_LAWS[gameState.succession.lawKey];
        successionCard.appendChild(el("p", null, `<strong>${currentSuccessionLaw.name}</strong>`));
        successionCard.appendChild(el("p", "muted", currentSuccessionLaw.desc));
        if (!gameState.gameOver && canChangeSuccessionLaw(gameState)) {
            Object.values(SUCCESSION_LAWS).forEach(law => {
                if (law.key === currentSuccessionLaw.key) return;
                successionCard.appendChild(makeChoiceButton(`Proclaim ${law.name}`, () => {
                    changeSuccessionLaw(gameState, law.key);
                    saveGame();
                    renderPlay();
                }));
            });
        } else if (!gameState.gameOver) {
            successionCard.appendChild(el("p", "muted", "Changing the law of succession requires Absolute Crown Authority."));
        }
        view.appendChild(successionCard);

        LAW_CATEGORIES.forEach(cat => {
            const current = currentLawOption(gameState, cat.key);
            const card = makeCard(cat.name, `<p class="muted">${cat.desc}</p>`);
            cat.options.forEach(option => {
                const isCurrent = option.key === current.key;
                const row = el("div", "stat", `
                    <span>${isCurrent ? "👑 " : ""}<strong>${option.name}</strong>${option.minCrownAuthority > 0 ? ` <span class="muted small">(needs ${crownAuthorityInfo(option.minCrownAuthority).name} Crown Authority)</span>` : ""}<br><span class="muted small">${option.desc}</span></span>
                `);
                if (!isCurrent && !gameState.gameOver) {
                    row.appendChild(makeChoiceButton("Proclaim", () => {
                        enactLaw(gameState, cat.key, option.key);
                        saveGame();
                        renderPlay();
                    }, !canEnactLaw(gameState, cat.key, option.key)));
                }
                card.appendChild(row);
            });
            view.appendChild(card);
        });
        return;
    }

    if (_playViewTab === "military") {
        const nominalLevies = totalLevies(gameState);
        const effectiveLevies = totalEffectiveLevies(gameState);
        const withheld = nominalLevies - effectiveLevies;
        const summary = makeCard("Your forces", `
            <div class="stat"><span>Vassal levies answering the call</span><span>${effectiveLevies.toLocaleString()}${withheld > 0 ? ` <span class="muted">(of ${nominalLevies.toLocaleString()} owed)</span>` : ""}</span></div>
            <div class="stat"><span>Personal levies (from in-hand keeps)</span><span>${(player.personalLevies || 0).toLocaleString()}</span></div>
            <div class="stat"><span>Household guard + mercenaries</span><span>${standingPower(gameState).toLocaleString()}</span></div>
            <div class="stat"><span><strong>Total military power</strong></span><span><strong>${playerMilitaryPower(gameState).toLocaleString()}</strong></span></div>
            <div class="stat"><span>Upkeep (household guard + mercenaries, per year)</span><span>${standingUpkeep(gameState)} gold</span></div>
        `);
        view.appendChild(summary);

        // War footing — where the standing army actually is, not just how
        // big it is. Only meaningful once there's a war to send it to;
        // otherwise everyone simply garrisons at home.
        if (gameState.war) {
            const warRealm = getRealm(gameState.war.targetRealmKey);
            const footingCard = makeCard("War footing", `<p class="muted">Only troops sent to the front count toward your war strength against ${warRealm.name} — what stays home garrisons, and costs the same upkeep either way.</p>`);
            TROOP_TYPES.forEach(type => {
                const count = getTroopCount(gameState, type.key);
                if (!count) return;
                const loc = troopDeployment(gameState, type.key);
                const row = el("div", "stat", `<span>${type.name} (${count.toLocaleString()})</span><span class="muted">${loc === "front" ? `At the front against ${warRealm.name}` : "Garrisoned at home"}</span>`);
                row.appendChild(makeChoiceButton(loc === "front" ? "Recall home" : "Send to the front", () => {
                    setTroopDeployment(gameState, type.key, loc === "front" ? "home" : "front");
                    saveGame();
                    renderPlay();
                }));
                footingCard.appendChild(row);
            });
            if (gameState.military.mercenaries.length) {
                footingCard.appendChild(el("p", "muted small", "Mercenary companies are hired for exactly this war, and count toward it in full regardless."));
            }
            view.appendChild(footingCard);
        }

        // The King does not own the army — the vassals do. A vassal who
        // resents you doesn't just contribute a smaller number quietly;
        // this names exactly who is refusing or shorting the muster, and
        // why, so the cost of a hated court is visible before a war is
        // lost over it.
        const withholders = withholdingVassals(gameState);
        if (withholders.length) {
            const loyaltyCard = makeCard("Vassals refusing or shorting the muster", "");
            withholders.forEach(({ vassal, refusing }) => {
                loyaltyCard.appendChild(el("div", "stat", avatarRow(vassal, `
                    <strong>${vassal.name}</strong> — ${relationshipLabel(vassal.opinion)}<br>
                    <span class="muted">${refusing ? `Refuses the summons outright — none of ${vassal.levies.toLocaleString()} owed levies answer.` : `Answers grudgingly — only half of ${vassal.levies.toLocaleString()} owed levies show up.`}</span>
                `)));
            });
            view.appendChild(loyaltyCard);
        }

        const guardCap = standingTroopCap(gameState);
        const guardTotal = standingTroopTotal(gameState);
        TROOP_TYPES.forEach(type => {
            const count = getTroopCount(gameState, type.key);
            const card = makeCard(`${type.name} — ${count.toLocaleString()}`, `<p class="muted">${type.desc} Quality ${type.quality} · ${type.upkeep} gold upkeep each per year.</p><p class="muted">Household guard: ${guardTotal.toLocaleString()} of ${guardCap.toLocaleString()} — a bodyguard's worth, not an army. Real strength has to come from your vassals.</p>`);
            if (!gameState.gameOver) {
                [10, 50, 200].forEach(amount => {
                    const cost = recruitTroopCost(gameState, type.key, amount);
                    card.appendChild(makeChoiceButton(`Recruit ${amount} (${cost} gold)`, () => {
                        recruitTroops(gameState, type.key, amount);
                        saveGame();
                        renderPlay();
                    }, player.gold < cost || !canRecruitTroops(gameState, amount)));
                });
                if (count > 0) {
                    card.appendChild(makeChoiceButton(`Disband ${Math.min(50, count)}`, () => {
                        disbandTroops(gameState, type.key, Math.min(50, count));
                        saveGame();
                        renderPlay();
                    }));
                }
            }
            view.appendChild(card);
        });

        const mercCard = makeCard("Mercenary companies", '<p class="muted">Expensive, loyal only to gold, and ready now — a burst of strength no muster can match on short notice.</p>');
        if (!gameState.gameOver) {
            mercCard.appendChild(makeChoiceButton("Hire a mercenary company", () => {
                hireMercenaries(gameState);
                saveGame();
                renderPlay();
            }));
        }
        (gameState.military.mercenaries || []).forEach((m, i) => {
            const row = el("div", "stat", `<span>${m.name} — ${m.count.toLocaleString()} troops, quality ${m.quality}</span><span>${m.costPerYear} gold/yr</span>`);
            if (!gameState.gameOver) {
                row.appendChild(makeChoiceButton("Dismiss", () => {
                    dismissMercenaries(gameState, i);
                    saveGame();
                    renderPlay();
                }));
            }
            mercCard.appendChild(row);
        });
        view.appendChild(mercCard);
        return;
    }

    if (_playViewTab === "family") {
        const card = makeCard("Your family", "");
        const spouse = getSpouse(gameState, player.id);
        const parents = getParents(gameState, player.id);
        const siblings = getSiblings(gameState, player.id);
        const children = getChildren(gameState, player.id);
        const auntsUncles = getAuntsUncles(gameState, player.id);
        const niecesNephews = getNiecesNephews(gameState, player.id);
        const cousins = getCousins(gameState, player.id);

        if (spouse && spouse.alive) {
            card.appendChild(el("div", null, personLine(spouse, "spouse")));
            if (!gameState.gameOver) appendRelativeActions(card, gameState, spouse.id);
            if (!gameState.gameOver) {
                const tryBtn = makeChoiceButton("Try for a child", () => {
                    tryForChild(gameState);
                    saveGame();
                    renderPlay();
                }, !canTryForChild(gameState));
                card.appendChild(tryBtn);
            }
        } else if (spouse && !spouse.alive) {
            card.appendChild(el("div", null, `<p>Widowed — ${spouse.name} died at ${spouse.age}.</p>`));
        }
        parents.forEach(p => {
            card.appendChild(el("div", null, personLine(p, p.gender === "F" ? "mother" : "father")));
            if (!gameState.gameOver) appendRelativeActions(card, gameState, p.id);
        });
        if (children.length) {
            card.appendChild(el("h3", null, "Children"));
            children.forEach(c => {
                card.appendChild(el("div", null, personLine(c, c.gender === "F" ? "daughter" : "son")));
                if (!gameState.gameOver) appendRelativeActions(card, gameState, c.id);
            });
        }
        card.appendChild(el("h3", null, `Siblings (${siblings.length})`));
        siblings.forEach(s => {
            card.appendChild(el("div", null, personLine(s, s.gender === "F" ? "sister" : "brother")));
            if (!gameState.gameOver) appendRelativeActions(card, gameState, s.id);
        });
        card.appendChild(el("h3", null, `Nieces & nephews (${niecesNephews.length})`));
        niecesNephews.forEach(n => card.appendChild(el("div", null, personLine(n, n.gender === "F" ? "niece" : "nephew"))));
        card.appendChild(el("h3", null, `Aunts & uncles (${auntsUncles.length})`));
        auntsUncles.forEach(a => {
            card.appendChild(el("div", null, personLine(a, a.gender === "F" ? "aunt" : "uncle")));
            if (!gameState.gameOver) appendRelativeActions(card, gameState, a.id);
        });
        card.appendChild(el("h3", null, `Cousins (${cousins.length})`));
        cousins.forEach(c => card.appendChild(el("div", null, personLine(c, "cousin"))));
        view.appendChild(card);

        if (gameState.foreignRoyals) {
            Object.keys(gameState.foreignRoyals).forEach(realmKey => {
                const line = foreignSuccessionLine(gameState, realmKey);
                if (!line) return;
                const lineRealm = getRealm(realmKey);
                const lineCard = makeCard(`Line of succession — ${lineRealm.name}`, "");
                if (!line.ruler.alive) {
                    lineCard.appendChild(el("p", "muted", `The house has died out — no one remains to hold the seat.`));
                } else {
                    const rulerTitle = realmTopTitle(realmKey, line.ruler.gender);
                    lineCard.appendChild(el("p", null, `<strong>${rulerTitle} ${line.ruler.name}</strong>, age ${line.ruler.age}, currently holds the seat.`));
                    if (!line.order.length) {
                        lineCard.appendChild(el("p", "muted", "No living heir is known yet."));
                    } else {
                        line.order.forEach((person, index) => {
                            const isOurs = person.id === gameState.player.id || person.id === gameState.player.spouseId
                                || person.fatherId === gameState.player.id || person.motherId === gameState.player.id
                                || (gameState.player.spouseId && (person.fatherId === gameState.player.spouseId || person.motherId === gameState.player.spouseId));
                            const tag = isOurs ? ' <span class="muted">— your family</span>' : "";
                            lineCard.appendChild(el("div", null, `<strong>${index + 1}.</strong> ${personLine(person, index === 0 ? "heir apparent" : `in line (${index + 1})`)}${tag}`));
                        });
                    }
                }
                view.appendChild(lineCard);
            });
        }

        const minorChildren = children.filter(c => canSetEducation(c));
        if (minorChildren.length) {
            const eduCard = makeCard("Their upbringing", "");
            minorChildren.forEach(c => {
                const focusKey = getEducationFocus(gameState, c.id);
                const focus = EDUCATION_FOCI.find(f => f.key === focusKey);
                const row = el("div", null, avatarRow(c, `<strong>${c.name}</strong>, age ${c.age} — ${focus ? `being raised in ${focus.name.toLowerCase()}` : "no course of education set"}`));
                if (!gameState.gameOver) {
                    const selectRow = el("div", null, "");
                    selectRow.style.display = "flex";
                    selectRow.style.gap = "8px";
                    selectRow.style.alignItems = "center";
                    selectRow.style.margin = "6px 0 12px";
                    const select = document.createElement("select");
                    EDUCATION_FOCI.forEach(f => {
                        const opt = document.createElement("option");
                        opt.value = f.key;
                        opt.textContent = f.name;
                        if (f.key === focusKey) opt.selected = true;
                        select.appendChild(opt);
                    });
                    selectRow.appendChild(select);
                    selectRow.appendChild(makeChoiceButton("Set", () => {
                        setEducationFocus(gameState, c.id, select.value);
                        saveGame();
                        renderPlay();
                    }));
                    row.appendChild(selectRow);
                }
                eduCard.appendChild(row);
            });
            view.appendChild(eduCard);
        }

        if (!gameState.gameOver && player.churchTier == null) {
            let target = player;
            if (_marriageTargetId && _marriageTargetId !== player.id) {
                const candidate = getPerson(gameState, _marriageTargetId);
                if (candidate && isAvailableToMarry(gameState, candidate.id)) {
                    target = candidate;
                } else {
                    resetMarriageFlow();
                }
            }
            if (isAvailableToMarry(gameState, target.id)) {
                renderMarriageSection(view, gameState, target);
            }

            if (target.id === player.id) {
                const marriageableChildren = marriageableChildrenOf(gameState, player.id);
                if (marriageableChildren.length) {
                    const childCard = makeCard("Arrange a child's marriage", "<p class=\"muted\">Each option is a real, different kind of match — not just flavor on the same outcome.</p>");
                    marriageableChildren.forEach(c => {
                        const row = el("div", null, avatarRow(c, `<strong>${c.name}</strong>, age ${c.age}`));
                        const typesRow = el("div", "royal-marriage-types");
                        CHILD_MARRIAGE_TYPES.forEach(type => {
                            const btn = makeChoiceButton(type.label, () => {
                                proposeChildMarriage(gameState, c.id, type.key);
                                saveGame();
                                renderPlay();
                            });
                            btn.title = type.desc;
                            typesRow.appendChild(btn);
                        });
                        row.appendChild(typesRow);
                        row.appendChild(makeChoiceButton("...or choose a specific match yourself", () => {
                            resetMarriageFlow();
                            _marriageTargetId = c.id;
                            renderPlay();
                        }));
                        childCard.appendChild(row);
                    });
                    view.appendChild(childCard);
                }

                const tourableChildren = children.filter(c => c.alive && c.age >= 14);
                const vassalList = getVassals(gameState);
                if (tourableChildren.length && vassalList.length) {
                    const tourCard = makeCard("Send a royal child on tour", "<p class=\"muted\">A royal face in person does more for a resentful lord's loyalty than any letter from court (-15 gold).</p>");
                    tourableChildren.forEach(c => {
                        const canTour = canSendOnRoyalTour(gameState, c.id);
                        const row = el("div", null, avatarRow(c, `<strong>${c.name}</strong>, age ${c.age}${canTour ? "" : " — already touring recently"}`));
                        const selectRow = el("div", null, "");
                        selectRow.style.display = "flex";
                        selectRow.style.gap = "8px";
                        selectRow.style.alignItems = "center";
                        selectRow.style.margin = "6px 0 12px";
                        const select = document.createElement("select");
                        vassalList.forEach(v => {
                            const opt = document.createElement("option");
                            opt.value = v.id;
                            opt.textContent = `${v.name}${v.grudge ? ` (grudge ${Math.round(v.grudge)})` : ""}`;
                            select.appendChild(opt);
                        });
                        selectRow.appendChild(select);
                        selectRow.appendChild(makeChoiceButton("Send on tour", () => {
                            sendOnRoyalTour(gameState, c.id, Number(select.value));
                            saveGame();
                            renderPlay();
                        }, !canTour || player.gold < 15));
                        row.appendChild(selectRow);
                        tourCard.appendChild(row);
                    });
                    view.appendChild(tourCard);
                }
            }
        }
        return;
    }

    if (_playViewTab === "court") {
        // Every pillar the crown actually rests on, in one place — the
        // same real numbers the rest of the game already tracks
        // (vassal opinion, Church standing, guild standing, faction
        // risk), not a new invented score layered on top.
        const nobilityOpinion = courtStanding(gameState);
        const clergyStanding = getStanding(gameState, gameState.realmKey);
        const commonsStanding = typeof getGuildStanding === "function" ? getGuildStanding(gameState) : null;
        const risk = factionRisk(gameState);
        const riskLabel = risk >= 40 ? "Open rebellion brewing" : risk >= 20 ? "Real unrest" : risk >= 8 ? "Simmering" : "Calm";
        const heirless = !getChildren(gameState, player.id).some(c => c.alive) && !getSiblings(gameState, player.id).some(s => s.alive);
        const balanceCard = makeCard("The Balance of the Realm", `
            <div class="rc-meters">
                ${rulerMeterBar("Nobility", nobilityOpinion != null ? nobilityOpinion : 0)}
                ${rulerMeterBar("Clergy", clergyStanding)}
                ${commonsStanding != null ? rulerMeterBar("Commons", commonsStanding) : ""}
                ${rulerMeterBar("Faction risk", risk, true)}
            </div>
            <p class="muted small" style="margin-top:2px;">Faction risk reads: ${riskLabel}.</p>
            <p class="muted">${[
                gameState.faction ? "An open faction is already organized against you." : null,
                isExcommunicationRisk(gameState, gameState.realmKey) ? "Excommunication risk — the Church could legally free your vassals of their oaths." : null,
                gameState.hostileScheme ? "A scheme against you personally is already in motion." : null,
                gameState.plague && gameState.plague.active ? "Plague is actively burning through the realm." : null,
                heirless && player.age >= 42 ? "No heir in sight, and the court has noticed." : null,
            ].filter(Boolean).join(" ") || "Nothing immediately threatens the crown — for now."}</p>
        `);
        view.appendChild(balanceCard);

        // The Great Houses — whichever vassals share a surname, grouped as
        // one family's real standing (opinion) and real strength (levies),
        // instead of a flat list of individuals with no sense of who
        // actually matters as a bloc.
        const houses = listHouses(gameState);
        if (houses.length) {
            const housesCard = makeCard("The Great Houses", "");
            houses.forEach(h => {
                housesCard.appendChild(el("div", null, `
                    <div class="stat"><span><strong>House ${h.house}</strong> ${h.members.length > 1 ? `(${h.members.length} lords)` : ""}</span><span class="muted">${h.totalLevies.toLocaleString()} levies</span></div>
                    ${rulerMeterBar("Opinion", h.avgOpinion)}
                `));
            });
            view.appendChild(housesCard);
        }

        // Your Council — officers appointed from the realm's own real
        // vassals, the "appoint your staff" lever World Leader's Cabinet
        // is built on. Appointing from a Great House pleases it; leaving
        // every great house off the council resents it, every year.
        setupCouncil(gameState);
        const councilCard = makeCard("Your Council", "");
        COUNCIL_OFFICES.forEach(office => {
            const holder = councilHolder(gameState, office.key);
            const row = el("div", null, "");
            row.appendChild(el("div", "stat", `
                <span>${office.icon} <strong>${office.name}</strong><br><span class="muted small">${office.effect}</span></span>
                <span>${holder ? `${holder.name} <span class="muted">(House ${vassalHouse(holder)})</span>` : '<span class="muted">Vacant</span>'}</span>
            `));
            if (!gameState.gameOver) {
                if (holder) {
                    row.appendChild(makeChoiceButton(`Dismiss ${holder.name}`, () => {
                        dismissFromCouncil(gameState, office.key);
                        saveGame();
                        renderPlay();
                    }));
                } else {
                    const candidates = councilCandidates(gameState, office.key);
                    if (!candidates.length) {
                        row.appendChild(el("p", "muted small", "No vassal available to appoint."));
                    } else {
                        candidates.forEach(c => {
                            row.appendChild(makeChoiceButton(`Appoint ${c.name} (House ${vassalHouse(c)}, competence ${vassalCompetence(c)})`, () => {
                                appointToCouncil(gameState, office.key, c.id);
                                saveGame();
                                renderPlay();
                            }));
                        });
                    }
                }
            }
            councilCard.appendChild(row);
        });
        view.appendChild(councilCard);

        // Not the sovereign yourself? There's a real choice every year:
        // stay home and run your own lands, or go to the realm's actual
        // royal court and build closeness with the crown — shown first,
        // since it's the most personal, active thing on this whole tab.
        if (canAttendRoyalCourt(gameState)) {
            const realm = getRealm(gameState.realmKey);
            const rc = gameState.royalCourt;
            const atCourt = isAtRoyalCourt(gameState);
            const rulerAvatar = avatarSvg({ name: realm.ruler.name, id: "ruler-" + gameState.realmKey, tier: realmTopTier(gameState.realmKey), gender: realm.ruler.gender, alive: true }, 36);
            const rcCard = makeCard(`${rulerAvatar} The court of ${realm.ruler.name}`, `
                <div class="stat"><span>Currently</span><span>${atCourt ? `At court` : `On your own lands`}</span></div>
                <div class="stat"><span>Favor with ${realm.ruler.name}</span><span>${rc.favor}</span></div>
                ${rc.status ? `<div class="stat"><span>Standing</span><span><strong>${rc.status}</strong></span></div>` : '<p class="muted">Win enough favor and you could become the ruler\'s favorite — their mistress, or their closest confidant(e) — with real standing and real risk.</p>'}
                <p class="muted">Being away from home costs real domain income — there's no managing your lands from the capital.</p>
            `);
            rcCard.classList.add("royal-court-card");
            if (!gameState.gameOver) {
                if (atCourt) {
                    rcCard.appendChild(makeChoiceButton("Return to your own lands", () => {
                        returnHome(gameState);
                        saveGame();
                        renderPlay();
                    }));
                    rcCard.appendChild(makeChoiceButton("Pay your respects", () => {
                        payRespects(gameState);
                        saveGame();
                        renderPlay();
                    }));
                    rcCard.appendChild(makeChoiceButton("Seek closer favor (50 gold)", () => {
                        seekCloserFavor(gameState);
                        saveGame();
                        renderPlay();
                    }, player.gold < 50));
                    if (!rc.status) {
                        rcCard.appendChild(makeChoiceButton(`Become ${royalFavoriteTitle(gameState)}`, () => {
                            becomeFavorite(gameState);
                            saveGame();
                            renderPlay();
                        }, !canBecomeFavorite(gameState)));
                    }
                } else {
                    rcCard.appendChild(makeChoiceButton(`Travel to ${realm.ruler.name}'s court`, () => {
                        travelToCourt(gameState);
                        saveGame();
                        renderPlay();
                    }));
                }
            }
            view.appendChild(rcCard);
        }

        const vassals = getVassals(gameState);
        const card = makeCard("The Great Feudal Lords", vassals.length ? "" : '<p class="muted">You command no vassals of your own yet — a higher title will bring them.</p>');
        vassals.forEach(v => {
            const vTitle = titleName(v.tier, v.gender, gameState.realmKey);
            card.appendChild(el("div", "stat", avatarRow(v, `
                <strong>${vTitle} ${v.name}</strong><br>
                <span class="muted">${relationshipLabel(v.opinion)} — ${personalityFlavor(v)}. ${v.levies.toLocaleString()} levies to call on.${(v.grudge || 0) >= 2 ? ` <strong>Holds a real grudge</strong> — refused one time too many.` : ""}${v.traits && v.traits.includes("Ambitious") ? ` <strong>A rising house</strong> — their own strength keeps growing.` : ""}</span>
            `)));
        });
        view.appendChild(card);

        // The Burghers & Guilds — the third power block, alongside the
        // Great Feudal Lords (above, who hold the military) and the
        // Church (its own tab, who hold legitimacy). The guilds hold
        // neither; they hold the coin the crown actually needs, and
        // every privilege bought with it comes straight out of the
        // Feudal Lords' own standing.
        const guildStanding = getGuildStanding(gameState);
        const guildCard = makeCard("The Burghers & Guilds", `
            <div class="stat"><span>Standing with the crown</span><span>${guildStanding}/100</span></div>
            <div class="stat"><span>Trade tax this year</span><span>${guildTaxIncome(gameState)} gold</span></div>
            <div class="stat"><span>Charters granted</span><span>${gameState.guilds.charters}</span></div>
            <p class="muted">They hold the realm's liquid coin, not land or soldiers — every charter that keeps them loyal is a privilege taken straight out of the Great Feudal Lords' own hands.</p>
        `);
        if (!gameState.gameOver) {
            guildCard.appendChild(makeChoiceButton("Grant a trade charter", () => {
                grantTradeCharter(gameState);
                saveGame();
                renderPlay();
            }));
            guildCard.appendChild(makeChoiceButton("Levy a special tax on the guilds", () => {
                taxGuilds(gameState);
                saveGame();
                renderPlay();
            }));
        }
        view.appendChild(guildCard);

        // Succession law and Crown Authority now live on the Laws tab,
        // alongside the rest of what the crown can actually proclaim.

        if (gameState.faction) {
            const factionCard = makeCard("A faction stirs", `<p class="muted">Formed ${gameState.faction.formedYear}, demanding ${gameState.faction.type === "depose" ? "your abdication" : "independence"}.</p>`);
            view.appendChild(factionCard);
        }

        return;
    }

    if (_playViewTab === "church") {
        const standing = getStanding(gameState, gameState.realmKey);
        const reform = reformLevel(gameState);
        const pressureCard = makeCard("Rome and the realm", `
            <div class="stat"><span>Standing with Rome</span><span>${Math.round(standing)}${isExcommunicationRisk(gameState, gameState.realmKey) ? " — excommunication risk" : ""}</span></div>
            <div class="stat"><span>Reform pressure</span><span>${Math.round(reform)}${gameState.reform.schismed ? " — SCHISM" : ""}</span></div>
        `);
        if (!gameState.gameOver && !gameState.reform.schismed) {
            pressureCard.appendChild(makeChoiceButton("Suppress reformist preaching (50 gold)", () => {
                suppressReform(gameState);
                saveGame();
                renderPlay();
            }, player.gold < 50));
            pressureCard.appendChild(makeChoiceButton("Tolerate reformist preaching", () => {
                embraceReform(gameState);
                saveGame();
                renderPlay();
            }));
            pressureCard.appendChild(makeChoiceButton(
                canRequestPapalSubsidy(gameState) ? "Ask Rome for a subsidy" : "Already asked recently",
                () => {
                    requestPapalSubsidy(gameState);
                    saveGame();
                    renderPlay();
                },
                !canRequestPapalSubsidy(gameState),
            ));
        }
        view.appendChild(pressureCard);

        if (player.churchTier == null) {
            const canEnter = canEnterChurch(gameState);
            const reasons = [];
            if (player.age < 16) reasons.push("too young to take orders");
            const spouse = getSpouse(gameState, player.id);
            if (spouse && spouse.alive) reasons.push("married — the Church asks celibacy of its clergy");
            const body = `<p class="muted">Renounce marriage and any secular inheritance of your own, and climb from priest to bishop to cardinal — and, rarely, to the Papacy itself. A churchman's real power is what it lets you do for your family: blessings, petitions, and papal favor for the relatives who still carry the family's secular fortunes.</p>${reasons.length ? `<p class="muted">Not available: ${reasons.join("; ")}.</p>` : ""}`;
            const card = makeCard("Take Holy Orders", body);
            if (!gameState.gameOver) {
                card.appendChild(makeChoiceButton("Take Holy Orders", () => {
                    enterChurch(gameState);
                    saveGame();
                    renderPlay();
                }, !canEnter));
            }
            view.appendChild(card);
            return;
        }

        const rankCard = makeCard(churchRankName(player.churchTier), `<p class="muted">Church piety: ${player.churchPiety || 0}</p>`);
        view.appendChild(rankCard);

        const relatives = [
            ...getChildren(gameState, player.id),
            ...getSiblings(gameState, player.id),
            ...getNiecesNephews(gameState, player.id),
            ...getCousins(gameState, player.id),
            ...getAuntsUncles(gameState, player.id),
        ].filter(p => p.alive);

        availableChurchActions(gameState).forEach(action => {
            const actionCard = makeCard(action.name, `<p class="muted">${action.desc} (costs ${action.pietyCost} piety)</p>`);
            if (action.key === "shield") {
                actionCard.appendChild(makeChoiceButton(action.name, () => {
                    performChurchAction(gameState, action.key, null);
                    saveGame();
                    renderPlay();
                }, !!gameState.gameOver));
            } else if (relatives.length) {
                relatives.forEach(relative => {
                    const row = el("div", "stat", `<span>${relative.name}</span>`);
                    const btn = makeChoiceButton(`Use on ${relative.name}`, () => {
                        performChurchAction(gameState, action.key, relative.id);
                        saveGame();
                        renderPlay();
                    }, !!gameState.gameOver);
                    row.appendChild(btn);
                    actionCard.appendChild(row);
                });
            } else {
                actionCard.appendChild(el("p", "muted", "No living relative to use this on right now."));
            }
            view.appendChild(actionCard);
        });
        return;
    }

    if (_playViewTab === "intrigue") {
        // A hostile scheme against the player is a real, visible, ongoing
        // threat now — not an invisible yearly dice roll. Shown first,
        // since it's the most urgent thing on this whole tab when it
        // exists at all.
        if (gameState.hostileScheme) {
            const scheme = gameState.hostileScheme;
            const schemeInfo = HOSTILE_SCHEME_TYPES[scheme.type];
            const pct = Math.round((scheme.progress / scheme.threshold) * 100);
            const schemeCard = makeCard(`⚠ A scheme is in motion`, `
                <p>${scheme.discovered ? `Your Spymaster has uncovered it: <strong>${schemeInfo.name}</strong>.` : `Something is being planned against you — its shape isn't clear yet.`}</p>
                <div class="meter" style="margin:6px 0;"><span style="width:${pct}%;background:linear-gradient(90deg,var(--gules),var(--gules-bright));"></span></div>
                <p class="muted">${scheme.discovered ? "It will strike when it's ready, unless it's rooted out first." : "Your Spymaster may yet uncover it in time to act."}</p>
            `);
            if (scheme.discovered && !gameState.gameOver) {
                schemeCard.appendChild(makeChoiceButton("Root out the conspirators (40 gold)", () => {
                    counterScheme(gameState);
                    saveGame();
                    renderPlay();
                }, !canCounterScheme(gameState)));
            }
            schemeCard.classList.add("scheme-card");
            view.appendChild(schemeCard);
        }

        // Not every one of the 18 realms is a realistic target for a given
        // character — surface the ones that actually matter: realms the
        // family already has a marriage tie to (a real stake), plus a
        // handful of the weakest rivals (the realistic prey), rather than
        // an identical wall of 18 buttons every single time.
        const tiedRealmKeys = new Set((gameState.claims || []).filter(c => c.type === "marriage").map(c => c.realmKey));
        const candidates = listRealms().filter(r => r.key !== gameState.realmKey && !hasClaim(gameState, r.key));
        const tied = candidates.filter(r => tiedRealmKeys.has(r.key));
        const weakest = candidates.filter(r => !tiedRealmKeys.has(r.key))
            .sort((a, b) => effectiveStability(gameState, a.key) - effectiveStability(gameState, b.key));
        const relevantRealms = [...tied, ...weakest].slice(0, 6);

        const claimsCard = makeCard("Fabricate a claim", '<p class="muted">A fabricated claim is what makes a future war justified, rather than naked conquest — these are the realms worth your Spymaster\'s time right now.</p>');
        if (relevantRealms.length) {
            relevantRealms.forEach(realm => {
                const tag = tiedRealmKeys.has(realm.key) ? " — a marriage tie gives this real weight" : ` — stability ${effectiveStability(gameState, realm.key)}, a realistic target`;
                const row = el("div", "stat", `<span>${realm.name}${tag}</span>`);
                const btn = makeChoiceButton("Fabricate claim", () => {
                    fabricateClaim(gameState, realm.key);
                    saveGame();
                    renderPlay();
                }, !!gameState.gameOver);
                row.appendChild(btn);
                claimsCard.appendChild(row);
            });
        } else {
            claimsCard.appendChild(el("p", "muted", "No realistic targets right now — every realm nearby is either already claimed or beyond reach."));
        }
        view.appendChild(claimsCard);

        const warCard = makeCard("War");
        if (gameState.war) {
            const warRealm = getRealm(gameState.war.targetRealmKey);
            const yearsAtWar = gameState.year - gameState.war.startYear;
            warCard.appendChild(el("p", null, `At war with <strong>${warRealm.name}</strong> — ${yearsAtWar} year${yearsAtWar === 1 ? "" : "s"} in.`));
            warCard.appendChild(el("p", "muted", `War score: ${gameState.war.warScore} (settles at +60 victory, -60 defeat, or white peace after 7 years)`));
        } else {
            const pressableClaims = (gameState.claims || []).filter(c => c.realmKey !== gameState.realmKey);
            if (pressableClaims.length) {
                pressableClaims.forEach(c => {
                    const claimRealm = getRealm(c.realmKey);
                    const pactBound = hasMarriagePact(gameState, c.realmKey);
                    const row = el("div", "stat", `<span>${claimRealm.name} (${c.type} claim)${pactBound ? ` — <strong>bound by a marriage pact</strong>` : ""}</span>`);
                    if (pactBound) {
                        row.appendChild(makeChoiceButton("Break the pact first", () => {
                            breakMarriagePact(gameState, c.realmKey);
                            saveGame();
                            renderPlay();
                        }, !!gameState.gameOver));
                    } else {
                        row.appendChild(makeChoiceButton("Declare war", () => {
                            declareWar(gameState, c.realmKey);
                            saveGame();
                            renderPlay();
                        }, !canDeclareWar(gameState)));
                    }
                    warCard.appendChild(row);
                });
            } else {
                warCard.appendChild(el("p", "muted", "No claims to press into a war yet."));
            }
        }
        view.appendChild(warCard);

        const underminCard = makeCard("Undermine a rival realm", '<p class="muted">Sown unrest weakens a rival\'s stability — and, later, their ability to resist you. The same short list of realms actually worth your attention.</p>');
        if (relevantRealms.length) {
            relevantRealms.forEach(realm => {
                const stability = effectiveStability(gameState, realm.key);
                const row = el("div", "stat", `<span>${realm.name} — stability ${stability}</span>`);
                const btn = makeChoiceButton("Undermine", () => {
                    undermineRivalStability(gameState, realm.key);
                    saveGame();
                    renderPlay();
                }, !!gameState.gameOver);
                row.appendChild(btn);
                underminCard.appendChild(row);
            });
        } else {
            underminCard.appendChild(el("p", "muted", "No realistic targets right now."));
        }
        view.appendChild(underminCard);

        const targets = [
            ...getSiblings(gameState, player.id),
            ...getNiecesNephews(gameState, player.id),
            ...getCousins(gameState, player.id),
            ...getAuntsUncles(gameState, player.id),
        ].filter(p => p.alive);
        const deathCard = makeCard("Arrange a convenient death", '<p class="muted">Dangerous, and not easily undone if it goes wrong.</p>');
        if (targets.length) {
            targets.forEach(t => {
                const row = el("div", "stat", `<span>${t.name}, age ${t.age}</span>`);
                const btn = makeChoiceButton("Arrange", () => {
                    arrangeConvenientDeath(gameState, t.id);
                    saveGame();
                    renderPlay();
                }, !!gameState.gameOver);
                row.appendChild(btn);
                deathCard.appendChild(row);
            });
        } else {
            deathCard.appendChild(el("p", "muted", "No one in reach right now."));
        }
        view.appendChild(deathCard);
        return;
    }
}
