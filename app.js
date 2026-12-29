const APP_RELEASE = "Release 1.0.58";
const STORAGE_KEY = "tausender-state-v1";
const THEME_STORAGE_KEY = "tausender-theme";
const CATEGORIES = ["10000", "2000", "3000", "4000", "5000", "6000"];
const MATCH_SCORE_LIMIT = 10000;
const CHART_MAX_SCORE = 10050;
const GAME_MODES = { zehntausender: "Zehntausender", kartenspiel: "Kartenspiel", zaehler: "Zähler" };
const DEFAULT_GAME_MODE = "zehntausender";

function gameModeLabel(mode) {
  return GAME_MODES[mode] || GAME_MODES[DEFAULT_GAME_MODE];
}

function gameModeClass(mode) {
  if (mode === "kartenspiel") return "kartenspiel";
  if (mode === "zaehler") return "zaehler";
  return "zehntausender";
}

function createMatchId() {
  return crypto.randomUUID();
}

function createPlayer(index) {
  return { id: `p${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`, name: `Spieler ${index + 1}` };
}

function emptyState() {
  return { players: [createPlayer(0), createPlayer(1)], games: [], matches: [], currentMatchId: createMatchId(), currentMode: DEFAULT_GAME_MODE };
}

function matchScores(matchId, matchState = state) {
  return Object.fromEntries(matchState.players.map((player) => {
    const savedScore = matchState.games.reduce((score, game) => (
      game.matchId === matchId ? score + (game.results[player.id]?.dice ?? 0) : score
    ), 0);
    const draftScore = typeof state !== "undefined" && matchState === state
      && matchId === state.currentMatchId
      && document.querySelector("#game-mode")?.value === "zaehler"
      ? counterDraftScores[player.id] || 0
      : 0;
    return [player.id, savedScore + draftScore];
  }));
}

function matchSummaries() {
  const gamesByMatch = new Map();
  for (const game of state.games) {
    const matchId = game.matchId || game.id;
    if (!gamesByMatch.has(matchId)) gamesByMatch.set(matchId, []);
    gamesByMatch.get(matchId).push(game);
  }

  return [...gamesByMatch.entries()].map(([id, games]) => {
    games.sort((gameA, gameB) => new Date(gameA.date) - new Date(gameB.date));
    const scores = Object.fromEntries(state.players.map((player) => [
      player.id,
      games.reduce((score, game) => score + (game.results[player.id]?.dice ?? 0), 0)
    ]));
    const achievements = Object.fromEntries(state.players.map((player) => [
      player.id,
      Object.fromEntries(CATEGORIES.map((category) => [
        category,
        games.reduce((sum, game) => {
          const result = game.results[player.id]?.achievements;
          return sum + (result?.[category] || 0) + (category === "10000" ? result?.["1000"] || 0 : 0);
        }, 0)
      ]))
    ]));
    const completedMatch = state.matches.find((match) => match.id === id);

    return {
      id,
      games,
      mode: completedMatch?.mode || games[0].mode || DEFAULT_GAME_MODE,
      day: gameDay(games[0]),
      latestGame: games.at(-1),
      scores,
      achievements,
      winnerIds: completedMatch?.winnerIds || [],
      completed: Boolean(completedMatch || games.some((game) => game.matchEnded))
    };
  });
}

function migrateMatchTracking(savedState) {
  if (typeof savedState.currentMatchId === "string" && Array.isArray(savedState.matches)) {
    for (const game of savedState.games) {
      if (typeof game.matchId !== "string") game.matchId = savedState.currentMatchId;
    }
    return;
  }

  const legacyMatchId = createMatchId();
  savedState.matches = Array.isArray(savedState.matches) ? savedState.matches : [];
  savedState.currentMatchId = legacyMatchId;
  savedState.games.forEach((game) => { game.matchId = legacyMatchId; });

  if (!savedState.games.length) return;
  const scores = matchScores(legacyMatchId, savedState);
  const highestScore = Math.max(...Object.values(scores));
  if (highestScore <= MATCH_SCORE_LIMIT) return;

  const lastGame = savedState.games.at(-1);
  const winnerIds = savedState.players
    .filter((player) => scores[player.id] === highestScore)
    .map((player) => player.id);
  lastGame.matchEnded = true;
  savedState.matches.push({ id: legacyMatchId, winnerIds, scores, completedAt: lastGame.date });
  savedState.currentMatchId = createMatchId();
}

function migrateGameModes(savedState) {
  savedState.currentMode = GAME_MODES[savedState.currentMode] ? savedState.currentMode : DEFAULT_GAME_MODE;
  for (const game of savedState.games) {
    if (!GAME_MODES[game.mode]) game.mode = DEFAULT_GAME_MODE;
  }
  for (const match of savedState.matches) {
    if (!GAME_MODES[match.mode]) {
      match.mode = savedState.games.find((game) => game.matchId === match.id)?.mode || DEFAULT_GAME_MODE;
    }
  }
  const currentMatchGames = savedState.games.filter((game) => game.matchId === savedState.currentMatchId);
  if (currentMatchGames.length) savedState.currentMode = currentMatchGames.at(-1).mode;
}

function loadState() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return emptyState();
  const state = JSON.parse(stored);
  if (!state || !Array.isArray(state.players) || !Array.isArray(state.games)) {
    throw new Error("Die gespeicherten Spieldaten haben ein ungültiges Format.");
  }
  migrateMatchTracking(state);
  migrateGameModes(state);
  return state;
}

let state;
let counterDraftScores = {};
let selectedCalendarDay;
let displayedCalendarMonth;
const message = document.querySelector("#app-message");
let messageTimer;

function showMessage(text) {
  clearTimeout(messageTimer);
  message.textContent = text;
  message.hidden = !text;
  if (text === "Spielstand wurde für den gewählten Spieltag gesichert." || text === "Alle Spielstände wurden gelöscht. Spielernamen und Reihenfolge bleiben erhalten." || text === "Runde gespeichert.") {
    messageTimer = setTimeout(() => {
      message.textContent = "";
      message.hidden = true;
    }, 4000);
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function gameDay(game) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(game.day || "")) return game.day;
  return localDateKey(new Date(game.date));
}

function dateFromKey(day) {
  return new Date(`${day}T12:00:00`);
}

function totals() {
  const currentScores = matchScores(state.currentMatchId);
  return state.players.map((player) => {
    const result = { player, score: 0, wins: 0, achievements: Object.fromEntries(CATEGORIES.map((category) => [category, 0])) };
    result.score = currentScores[player.id];
    result.wins = state.matches.reduce((wins, match) => wins + ((match.winnerIds || []).includes(player.id) ? 1 : 0), 0);
    for (const game of state.games) {
      const entry = game.results[player.id];
      if (!entry) continue;
      for (const category of CATEGORIES) result.achievements[category] += entry.achievements[category] || 0;
      result.achievements["10000"] += entry.achievements["1000"] || 0;
    }
    return result;
  });
}

function renderPlayers() {
  document.querySelector("#player-count").textContent = `${state.players.length} / 6`;
  document.querySelector("#players-list").innerHTML = state.players.map((player, index) => `
    <li class="player-setup-row">
      <span class="order-number">${index + 1}</span>
      <input name="name-${player.id}" aria-label="Name Spieler ${index + 1}" value="${escapeHtml(player.name)}" maxlength="24" required>
      ${state.players.length > 2 ? `<button class="remove-player" type="button" data-remove-player="${escapeHtml(player.id)}" aria-label="${escapeHtml(player.name)} entfernen">×</button>` : ""}
    </li>`).join("");
  document.querySelector("#add-player").disabled = state.players.length >= 6;
  document.querySelector("#add-player").textContent = "＋ Spieler hinzufügen";
}

function renderBranding(mode) {
  const title = gameModeLabel(mode);
  document.title = title;
  document.querySelector('meta[name="apple-mobile-web-app-title"]').setAttribute("content", title);
  document.querySelector("#brand-title").textContent = title;
  document.querySelector("#app-release").textContent = APP_RELEASE;
  document.querySelector("#brand-link").setAttribute("aria-label", `${title} Startseite`);
  document.querySelector("#brand-logo").src = mode === "kartenspiel"
    ? "card-icon.svg"
    : mode === "zaehler"
      ? "scoreboard-icon.png"
      : "icon.svg";
}

function renderGameMode() {
  const select = document.querySelector("#game-mode");
  const currentGames = state.games.filter((game) => game.matchId === state.currentMatchId);
  const matchCompleted = state.matches.some((match) => match.id === state.currentMatchId);
  const mode = currentGames.at(-1)?.mode || state.currentMode || DEFAULT_GAME_MODE;
  select.value = mode;
  select.disabled = currentGames.length > 0;
  state.currentMode = mode;

  const isCardGame = mode === "kartenspiel";
  const isCounterMode = mode === "zaehler";
  document.querySelector("#starter-label").hidden = isCounterMode || matchCompleted;
  document.querySelector("#starter").hidden = isCounterMode || matchCompleted;
  renderBranding(mode);
  document.querySelector("#entry-instructions").textContent = isCardGame
    ? "Trage pro Spieler die erzielte Punktzahl ein. Beende die Partie am Ende über „Spiel beenden“."
    : isCounterMode
      ? "Benutze pro Spieler die Plus- und Minus-Schaltflächen. Sichere den Spielstand über „Spielstand sichern“."
      : "Trage pro Spieler die letzte Würfelzahl ein und ergänze die erreichten Tausender. Bei mehr als 10.000 Punkten endet das Spiel.";
  document.querySelector("#end-match").hidden = !isCardGame || currentGames.length === 0 || matchCompleted;
}

function renderStarter() {
  const select = document.querySelector("#starter");
  const current = select.value;
  const mode = document.querySelector("#game-mode").value;
  const isCardGame = mode === "kartenspiel" || mode === "zaehler";
  const standings = totals();
  const hasCurrentMatchGames = state.games.some((game) => game.matchId === state.currentMatchId);
  const previousMatch = hasCurrentMatchGames ? null : state.matches.at(-1);
  const suggested = previousMatch?.scores
    ? state.players.reduce((lowest, player) => previousMatch.scores[player.id] < previousMatch.scores[lowest.id] ? player : lowest, state.players[0]).id
    : standings.find((standing) => standing.score === Math.min(...standings.map((row) => row.score)))?.player.id;
  select.innerHTML = state.players.map((player) => `
    <option value="${escapeHtml(player.id)}">${escapeHtml(player.name)}${!isCardGame && player.id === suggested ? " · niedrigste Gesamtsumme" : ""}</option>`).join("");
  if (isCardGame) {
    select.value = state.players.some((player) => player.id === current) ? current : state.players[0].id;
  } else {
    select.value = previousMatch ? suggested : state.players.some((player) => player.id === current) ? current : suggested;
  }
}

function playersFromStarter(starterId) {
  const startIndex = state.players.findIndex((player) => player.id === starterId);
  if (startIndex < 1) return state.players;
  return [...state.players.slice(startIndex), ...state.players.slice(0, startIndex)];
}

function renderEntries() {
  const mode = document.querySelector("#game-mode").value;
  const isCardGame = mode === "kartenspiel";
  const isCounterMode = mode === "zaehler";
  const cards = playersFromStarter(document.querySelector("#starter").value).map((player, index) => {
    if (isCounterMode) {
      const score = counterDraftScores[player.id] || 0;
      return `<article class="entry-card counter-game-entry" data-player-id="${escapeHtml(player.id)}">
        <h3>${index + 1}. ${escapeHtml(player.name)}</h3>
        <div class="counter-score-value" id="counter-value-${player.id}">${score}</div>
        <div class="counter-controls">
          <button class="counter-button counter-minus" type="button" data-counter-player="${escapeHtml(player.id)}" data-counter-change="-1" aria-label="Punktzahl für ${escapeHtml(player.name)} um eins senken">−</button>
          <button class="counter-button counter-plus" type="button" data-counter-player="${escapeHtml(player.id)}" data-counter-change="1" aria-label="Punktzahl für ${escapeHtml(player.name)} um eins erhöhen">+</button>
        </div>
        <input type="hidden" id="dice-${player.id}" name="dice-${player.id}" value="${score}">
      </article>`;
    }

    if (isCardGame) {
      return `<article class="entry-card card-game-entry" data-player-id="${escapeHtml(player.id)}">
        <h3>${index + 1}. ${escapeHtml(player.name)}</h3>
        <label class="dice-label" for="dice-${player.id}">Punktzahl</label>
        <div class="card-score-control">
          <button class="minus-score" type="button" data-minus-player="${escapeHtml(player.id)}" aria-label="Punktzahl um eins senken" aria-pressed="false">−</button>
          <input class="dice-input" id="dice-${player.id}" name="dice-${player.id}" type="text" inputmode="numeric" pattern="-?[0-9]+" autocomplete="off" required>
        </div>
      </article>`;
    }

    return `<article class="entry-card" data-player-id="${escapeHtml(player.id)}">
      <h3>${index + 1}. ${escapeHtml(player.name)}</h3>
      <label class="dice-label" for="dice-${player.id}">Letzte Würfelzahl</label>
      <input class="dice-input" id="dice-${player.id}" name="dice-${player.id}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" required>
      <span class="achievement-label">Erreichte Tausender (Anzahl)</span>
      <div class="achievement-grid">
        ${CATEGORIES.map((category) => `
          <label class="achievement-field" for="achievement-${player.id}-${category}">
            <span>${Number(category).toLocaleString("de-DE")}</span>
            <input id="achievement-${player.id}-${category}" name="achievement-${player.id}-${category}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="0" aria-label="${category}er für ${escapeHtml(player.name)}">
          </label>`).join("")}
      </div>
    </article>`;
  });
  document.querySelector("#game-entries").innerHTML = cards.join("");
}

function updateEntryOrder() {
  const container = document.querySelector("#game-entries");
  playersFromStarter(document.querySelector("#starter").value).forEach((player, index) => {
    const card = container.querySelector(`[data-player-id="${CSS.escape(player.id)}"]`);
    if (!card) return;
    card.querySelector("h3").textContent = `${index + 1}. ${player.name}`;
    container.append(card);
  });
}

function renderStats() {
  const summary = totals();
  const scoreChart = document.querySelector("#score-chart");
  const mode = document.querySelector("#game-mode").value;
  if (mode === "zaehler") {
    scoreChart.innerHTML = summary.length ? summary.map((row) => `
      <div class="counter-overview-row">
        <span class="chart-name">${escapeHtml(row.player.name)}</span>
        <span class="chart-value">${row.score.toLocaleString("de-DE")}</span>
      </div>`).join("") : `<p class="empty-chart">Füge Spieler hinzu, um die Übersicht zu sehen.</p>`;
  } else {
  const dynamicScale = mode === "kartenspiel";
  const chartMaximum = dynamicScale ? Math.max(0, ...summary.map((row) => row.score)) : CHART_MAX_SCORE;
  scoreChart.innerHTML = summary.length ? summary.map((row) => {
    const normalizedScore = Math.max(0, row.score);
    const width = chartMaximum > 0 ? (normalizedScore / chartMaximum) * 100 : 0;
    return `
    <div class="chart-row">
      <span class="chart-name">${escapeHtml(row.player.name)}</span>
      <div class="chart-track" role="img" aria-label="${escapeHtml(row.player.name)}: ${row.score} Punkte">
        <div class="chart-fill" style="width:${width}%"></div>
      </div>
      <span class="chart-value">${row.score.toLocaleString("de-DE")}</span>
    </div>`;
  }).join("") : `<p class="empty-chart">Füge Spieler hinzu, um die Übersicht zu sehen.</p>`;
  }

  const head = document.querySelector("#stats-head");
  const isCardGame = mode === "kartenspiel";
  const isCounterMode = mode === "zaehler";
  if (isCardGame || isCounterMode) {
    const cardRounds = state.games.filter((game) => game.mode === mode);
    const cardStats = summary.map((row) => {
      let roundWins = 0;
      let totalScore = 0;
      for (const game of cardRounds) {
        const scores = state.players.map((player) => game.results[player.id]?.dice ?? 0);
        const highestScore = Math.max(...scores);
        const playerScore = game.results[row.player.id]?.dice ?? 0;
        if (playerScore === highestScore) roundWins += 1;
        totalScore += playerScore;
      }
      return { ...row, roundWins, totalScore };
    });
    head.innerHTML = `<th scope="col">Spieler</th><th scope="col">Rundensiege</th><th scope="col">Summe</th>`;
    const sortedSummary = [...cardStats].sort((rowA, rowB) =>
      rowB.roundWins - rowA.roundWins || rowB.totalScore - rowA.totalScore
    );
    document.querySelector("#stats-body").innerHTML = sortedSummary.map((row) => `
      <tr><td>${escapeHtml(row.player.name)}</td><td>${row.roundWins}</td><td>${row.totalScore.toLocaleString("de-DE")}</td></tr>`).join("");
    const roundWinTotal = cardStats.reduce((sum, row) => sum + row.roundWins, 0);
    const scoreTotal = cardStats.reduce((sum, row) => sum + row.totalScore, 0);
    document.querySelector("#stats-foot").innerHTML = `
      <tr><td>Gesamt</td><td>${roundWinTotal}</td><td>${scoreTotal.toLocaleString("de-DE")}</td></tr>`;
  } else {
    head.innerHTML = `<th scope="col">Spieler</th><th scope="col">Siege</th>${CATEGORIES.map((category) => `<th scope="col">${Number(category).toLocaleString("de-DE")}</th>`).join("")}`;
    document.querySelector("#stats-body").innerHTML = summary.map((row) => `
      <tr><td>${escapeHtml(row.player.name)}</td><td>${row.wins}</td>
      ${CATEGORIES.map((category) => `<td>${row.achievements[category]}</td>`).join("")}</tr>`).join("");
    const achievementTotals = Object.fromEntries(CATEGORIES.map((category) => [
      category,
      summary.reduce((sum, row) => sum + row.achievements[category], 0)
    ]));
    document.querySelector("#stats-foot").innerHTML = `
      <tr>
        <td>Gesamt</td><td></td>
        ${CATEGORIES.map((category) => `<td>${achievementTotals[category]}</td>`).join("")}
      </tr>`;
  }
  const today = localDateKey();
  const matchCount = matchSummaries().filter((match) => match.day === today).length;
  document.querySelector("#game-count").textContent = `${matchCount} ${matchCount === 1 ? "Spiel" : "Spiele"}`;
}

function renderHistory() {
  const container = document.querySelector("#history-list");
  const unfinishedMatches = matchSummaries().filter((match) => !match.completed);
  const exportButton = document.querySelector("#export-games");
  exportButton.disabled = state.games.length === 0;
  document.querySelector("#reset-games").disabled = state.games.length === 0;
  if (!unfinishedMatches.length) {
    container.innerHTML = `<div class="empty-history">Keine laufende oder offene Partie vorhanden.</div>`;
    return;
  }
  const groups = new Map();
  for (const match of unfinishedMatches) {
    const day = match.day;
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(match);
  }
  container.innerHTML = [...groups.entries()].sort(([dayA], [dayB]) => dayB.localeCompare(dayA)).map(([day, games]) => `
    <section class="day-group" aria-label="Spiele vom ${escapeHtml(new Date(`${day}T12:00:00`).toLocaleDateString("de-DE", { dateStyle: "full" }))}">
      <h3 class="day-heading">${escapeHtml(new Date(`${day}T12:00:00`).toLocaleDateString("de-DE", { dateStyle: "full" }))}</h3>
      ${[...games].reverse().map((match) => {
        const { latestGame } = match;
        const starter = state.players.find((player) => player.id === latestGame.starterId)?.name || "Unbekannt";
        const time = new Date(latestGame.date).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
        const roundInfo = match.mode === "zaehler" ? "" : ` · ${match.games.length} ${match.games.length === 1 ? "Runde" : "Runden"}`;
        const starterInfo = match.mode === "zaehler" ? "" : `<div class="history-starter">Start: ${escapeHtml(starter)}</div>`;
        return `<article class="history-card mode-card-${gameModeClass(match.mode)}">
          <div class="history-top"><div><div class="history-date"><span class="mode-badge mode-badge-${gameModeClass(match.mode)}">${gameModeLabel(match.mode)}</span> · Spiel${roundInfo} · ${time} Uhr${match.completed ? " · Spiel beendet" : ""}</div>${starterInfo}</div>
          <button class="history-delete" type="button" data-delete-match="${escapeHtml(match.id)}" aria-label="Spiel vom ${escapeHtml(day)} mit ${match.games.length} ${match.games.length === 1 ? "Runde" : "Runden"} löschen">Löschen</button></div>
          <div class="history-results">${state.players.map((player) => {
            const isWinner = match.winnerIds.includes(player.id);
            return `<span class="history-result ${isWinner ? "winner" : ""}">${escapeHtml(player.name)} · ${match.scores[player.id].toLocaleString("de-DE")}${isWinner ? " ★" : ""}</span>`;
          }).join("")}</div>
        </article>`;
      }).join("")}
    </section>`).join("");
}

function renderCalendar() {
  const year = displayedCalendarMonth.getFullYear();
  const month = displayedCalendarMonth.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const matchesPerDay = new Map();
  const allMatches = matchSummaries();
  for (const match of allMatches) {
    matchesPerDay.set(match.day, (matchesPerDay.get(match.day) || 0) + 1);
  }
  const completedMatches = allMatches.filter((match) => match.completed);

  document.querySelector("#calendar-month").textContent = new Date(year, month, 1)
    .toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  const cells = Array.from({ length: firstWeekday }, () => `<span class="calendar-empty" aria-hidden="true"></span>`);
  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
    const day = localDateKey(new Date(year, month, dayNumber));
    const gameCount = matchesPerDay.get(day) || 0;
    const classes = ["calendar-day", gameCount ? "has-games" : "", day === selectedCalendarDay ? "selected" : "", day === localDateKey() ? "today" : ""]
      .filter(Boolean).join(" ");
    const label = dateFromKey(day).toLocaleDateString("de-DE", { dateStyle: "full" });
    cells.push(`<button class="${classes}" type="button" data-calendar-day="${day}" aria-label="${label}${gameCount ? `, ${gameCount} ${gameCount === 1 ? "Spiel" : "Spiele"}` : ", keine Spiele"}" aria-pressed="${day === selectedCalendarDay}">
      <span>${dayNumber}</span>${gameCount ? `<span class="calendar-game-count">${gameCount}</span>` : ""}
    </button>`);
  }
  document.querySelector("#calendar-grid").innerHTML = cells.join("");

  const selectedDate = dateFromKey(selectedCalendarDay);
  document.querySelector("#calendar-day-heading").textContent = `Spiele am ${selectedDate.toLocaleDateString("de-DE", { dateStyle: "full" })}`;
  const games = completedMatches.filter((match) => match.day === selectedCalendarDay)
    .sort((matchA, matchB) => new Date(matchB.latestGame.date) - new Date(matchA.latestGame.date));
  const results = document.querySelector("#calendar-day-results");
  if (!games.length) {
    const hasUnfinishedMatch = allMatches.some((match) => match.day === selectedCalendarDay);
    results.innerHTML = `<p class="calendar-empty-results">${hasUnfinishedMatch ? "Für diesen Tag gibt es noch kein abgeschlossenes Spiel." : "An diesem Tag wurden keine Spiele erfasst."}</p>`;
    return;
  }
  results.innerHTML = games.map((game, gameIndex) => {
    const starter = state.players.find((player) => player.id === game.latestGame.starterId)?.name || "Unbekannt";
    const time = new Date(game.latestGame.date).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const roundInfo = game.mode === "zaehler" ? "" : ` · ${game.games.length} ${game.games.length === 1 ? "Runde" : "Runden"}`;
    const starterInfo = game.mode === "zaehler" ? "" : ` · Start: ${escapeHtml(starter)}`;
    return `<article class="calendar-result-card mode-card-${gameModeClass(game.mode)}">
      <div class="calendar-result-heading"><strong><span class="mode-badge mode-badge-${gameModeClass(game.mode)}">${gameModeLabel(game.mode)}</span> Spiel ${gameIndex + 1}${roundInfo}${game.completed ? " · Spiel beendet" : ""}</strong><span>${time} Uhr${starterInfo}</span></div>
      <div class="calendar-player-results">${state.players.map((player) => {
        const achievements = CATEGORIES
          .filter((category) => game.achievements[player.id][category] > 0)
          .map((category) => `${Number(category).toLocaleString("de-DE")}er × ${game.achievements[player.id][category]}`);
        const isWinner = game.winnerIds.includes(player.id);
        return `<div class="calendar-player-result">
          <strong>${escapeHtml(player.name)}${isWinner ? " ★" : ""}</strong>
          <span>${game.scores[player.id].toLocaleString("de-DE")} Punkte${achievements.length ? ` · ${achievements.join(" · ")}` : ""}</span>
        </div>`;
      }).join("")}</div>
    </article>`;
  }).join("");
}

function moveCalendarMonth(offset) {
  const year = displayedCalendarMonth.getFullYear();
  const month = displayedCalendarMonth.getMonth() + offset;
  const dayNumber = dateFromKey(selectedCalendarDay).getDate();
  const targetMonth = new Date(year, month, 1);
  const targetDay = Math.min(dayNumber, new Date(year, month + 1, 0).getDate());
  displayedCalendarMonth = targetMonth;
  selectedCalendarDay = localDateKey(new Date(year, month, targetDay));
  renderCalendar();
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function exportGames() {
  const rows = [[
    "Modus", "Spieltag", "Spiel-Nr. am Tag", "Uhrzeit", "Startspieler", "Spieler",
    "Punktzahl", "Sieg", ...CATEGORIES.map((category) => `${Number(category).toLocaleString("de-DE")}er`)
  ]];
  const gamesByDay = new Map();
  for (const game of state.games) {
    const day = gameDay(game);
    if (!gamesByDay.has(day)) gamesByDay.set(day, []);
    gamesByDay.get(day).push(game);
  }
  for (const [day, games] of [...gamesByDay.entries()].sort(([dayA], [dayB]) => dayA.localeCompare(dayB))) {
    games.sort((gameA, gameB) => new Date(gameA.date) - new Date(gameB.date));
    games.forEach((game, gameIndex) => {
      const highest = Math.max(...state.players.map((player) => game.results[player.id]?.dice ?? -1));
      const starter = state.players.find((player) => player.id === game.starterId)?.name || "Unbekannt";
      const time = new Date(game.date).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      for (const player of state.players) {
        const result = game.results[player.id] || { dice: 0, achievements: {} };
        const achievementCount = (category) => (result.achievements[category] || 0)
          + (category === "10000" ? result.achievements["1000"] || 0 : 0);
        rows.push([
          gameModeLabel(game.mode), day, gameIndex + 1, time, starter, player.name, result.dice,
          result.dice === highest ? "Ja" : "Nein",
          ...CATEGORIES.map((category) => achievementCount(category))
        ]);
      }
    });
  }
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(";")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `zehntausender-spielstaende-${localDateKey()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function render() {
  renderPlayers();
  renderGameMode();
  renderStarter();
  renderEntries();
  renderStats();
  renderCalendar();
  renderHistory();
  const matchCompleted = state.matches.some((match) => match.id === state.currentMatchId);
  const mode = document.querySelector("#game-mode").value;
  document.querySelector(".overview[data-view-section=\"overview\"]").hidden = mode === "zaehler";
  document.querySelector("#starter-label").hidden = matchCompleted || mode === "zaehler";
  document.querySelector("#starter").hidden = matchCompleted || mode === "zaehler";
  document.querySelector("#game-form").hidden = matchCompleted;
  document.querySelector("#game-form").querySelector(".save-game").hidden = mode === "zaehler";
  document.querySelector("#save-counter-match").hidden = mode !== "zaehler" || matchCompleted;
  document.querySelector("#start-next-match").hidden = !matchCompleted;
}

function showMatchEndedDialog() {
  const match = state.matches.find((entry) => entry.id === state.currentMatchId);
  if (!match) return;
  const results = state.players
    .map((player) => ({ player, score: match.scores[player.id] || 0, winner: match.winnerIds.includes(player.id) }))
    .sort((resultA, resultB) => resultB.score - resultA.score);
  document.querySelector("#match-ended-results").innerHTML = results.map(({ player, score, winner }) => `
    <div class="match-ended-result ${winner ? "winner" : ""}">
      <strong>${escapeHtml(player.name)}${winner ? " ★" : ""}</strong>
      <span>${score.toLocaleString("de-DE")} Punkte</span>
    </div>`).join("");
  document.querySelector("#match-ended-dialog").showModal();
}

function completeCurrentMatch() {
  if (state.matches.some((match) => match.id === state.currentMatchId)) return false;
  const games = state.games.filter((game) => game.matchId === state.currentMatchId);
  if (!games.length) return false;
  const scores = matchScores(state.currentMatchId);
  const highestScore = Math.max(...Object.values(scores));
  const winnerIds = state.players
    .filter((player) => scores[player.id] === highestScore)
    .map((player) => player.id);
  const lastGame = games.at(-1);
  lastGame.matchEnded = true;
  state.matches.push({
    id: state.currentMatchId,
    mode: games[0].mode || state.currentMode,
    winnerIds,
    scores,
    completedAt: lastGame.date
  });
  return true;
}

function startNextMatch() {
  if (!state.matches.some((match) => match.id === state.currentMatchId)) return;
  const dialog = document.querySelector("#match-ended-dialog");
  if (dialog.open) dialog.close();
  state.currentMatchId = createMatchId();
  counterDraftScores = {};
  persist();
  showMessage("");
  render();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.body.dataset.theme = isDark ? "dark" : "light";
  const button = document.querySelector("#theme-toggle");
  button.innerHTML = isDark
    ? `<span aria-hidden="true">☀</span><span class="theme-toggle-label">Hell</span>`
    : `<span aria-hidden="true">☾</span><span class="theme-toggle-label">Dunkel</span>`;
  button.setAttribute("aria-label", `${isDark ? "Helles" : "Dunkles"} Design aktivieren`);
  button.title = `${isDark ? "Helles" : "Dunkles"} Design aktivieren`;
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#111b2d" : "#f5f7fb";
}

document.querySelector("#theme-toggle").addEventListener("click", () => {
  const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  applyTheme(nextTheme);
});

const menuToggle = document.querySelector("#menu-toggle");
const mainMenu = document.querySelector("#main-menu");

menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "Menü öffnen" : "Menü schließen");
  mainMenu.hidden = isOpen;
});

mainMenu.addEventListener("click", (event) => {
  const target = event.target.closest("[data-view-target]");
  if (!target) return;
  const view = target.dataset.viewTarget;
  document.querySelector("#main-content").dataset.view = view;
  document.querySelectorAll("[data-view-section]").forEach((section) => {
    section.hidden = section.dataset.viewSection !== view;
  });
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Menü öffnen");
  mainMenu.hidden = true;
  document.querySelector("#main-content").scrollIntoView({ behavior: "smooth", block: "start" });
});

document.querySelector("#dialog-start-next-match").addEventListener("click", startNextMatch);
document.querySelector("#dialog-dismiss").addEventListener("click", () => {
  document.querySelector("#match-ended-dialog").close();
});
document.querySelector("#start-next-match").addEventListener("click", startNextMatch);

document.querySelector("#players-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const names = state.players.map((player) => String(form.get(`name-${player.id}`) || "").trim());
  if (names.some((name) => !name)) {
    showMessage("Bitte gib für alle Spieler einen Namen ein.");
    return;
  }
  state.players.forEach((player, index) => { player.name = names[index]; });
  persist();
  showMessage("");
  render();
});

document.querySelector("#add-player").addEventListener("click", () => {
  if (state.players.length >= 6) return;
  state.players.push(createPlayer(state.players.length));
  persist();
  render();
});

document.querySelector("#starter").addEventListener("change", updateEntryOrder);
document.querySelector("#game-entries").addEventListener("click", (event) => {
  const mode = document.querySelector("#game-mode").value;
  const counterButton = event.target.closest("[data-counter-player]");
  if (counterButton && mode === "zaehler") {
    const playerId = counterButton.dataset.counterPlayer;
    const change = Number(counterButton.dataset.counterChange);
    const nextScore = Math.max(0, (counterDraftScores[playerId] || 0) + change);
    counterDraftScores[playerId] = nextScore;
    const card = counterButton.closest("[data-player-id]");
    card.querySelector(".counter-score-value").textContent = String(nextScore);
    card.querySelector("input[type=hidden]").value = String(nextScore);
    renderStats();
    return;
  }
  const button = event.target.closest("[data-minus-player]");
  if (button) {
    const card = button.closest("[data-player-id]");
    const input = card?.querySelector(".dice-input");
    if (!input) return;
    if (mode === "zaehler") {
      const value = Math.max(0, Number(input.value) - 1);
      input.value = String(value);
      input.focus();
      return;
    }
    const value = input.value.trim();
    if (value.startsWith("-")) {
      input.value = value.slice(1);
      button.setAttribute("aria-pressed", "false");
    } else {
      input.value = `-${value}`;
      button.setAttribute("aria-pressed", "true");
    }
    input.focus();
    return;
  }
  if (mode !== "zaehler") return;
  if (event.target.closest("input, button")) return;
  const card = event.target.closest("[data-player-id]");
  const input = card?.querySelector(".dice-input");
  if (!input) return;
  input.value = String(Number(input.value || 0) + 1);
  input.focus();
});
document.querySelector("#game-mode").addEventListener("change", (event) => {
  if (state.games.some((game) => game.matchId === state.currentMatchId)) return;
  counterDraftScores = {};
  state.currentMode = event.currentTarget.value;
  persist();
  showMessage("");
  render();
});
document.querySelector("#save-counter-match").addEventListener("click", () => {
  if (document.querySelector("#game-mode").value !== "zaehler") return;
  const selectedDay = document.querySelector("#game-day").value;
  if (!selectedDay) {
    showMessage("Bitte wähle einen Spieltag aus.");
    return;
  }
  const results = Object.fromEntries(state.players.map((player) => [
    player.id,
    { dice: counterDraftScores[player.id] || 0, achievements: {} }
  ]));
  const matchId = state.currentMatchId;
  state.games.push({
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    day: selectedDay,
    starterId: "",
    matchId,
    mode: "zaehler",
    results,
    matchEnded: true
  });
  state.matches.push({
    id: matchId,
    mode: "zaehler",
    winnerIds: state.players
      .filter((player) => results[player.id].dice === Math.max(...Object.values(results).map((result) => result.dice)))
      .map((player) => player.id),
    scores: Object.fromEntries(state.players.map((player) => [player.id, results[player.id].dice])),
    completedAt: new Date().toISOString()
  });
  counterDraftScores = {};
  selectedCalendarDay = selectedDay;
  displayedCalendarMonth = dateFromKey(selectedDay);
  persist();
  state.currentMatchId = createMatchId();
  persist();
  showMessage("Spielstand wurde für den gewählten Spieltag gesichert.");
  render();
});

document.querySelector("#end-match").addEventListener("click", () => {
  const mode = document.querySelector("#game-mode").value;
  if (mode !== "kartenspiel") return;
  if (!completeCurrentMatch()) return;
  persist();
  showMessage("");
  render();
  showMatchEndedDialog();
});
document.querySelector("#export-games").addEventListener("click", exportGames);
document.querySelector("#calendar-prev").addEventListener("click", () => moveCalendarMonth(-1));
document.querySelector("#calendar-next").addEventListener("click", () => moveCalendarMonth(1));
document.querySelector("#calendar-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-calendar-day]");
  if (!button) return;
  selectedCalendarDay = button.dataset.calendarDay;
  renderCalendar();
});

document.querySelector("#players-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-player]");
  if (!button || state.players.length <= 2) return;
  state.players = state.players.filter((player) => player.id !== button.dataset.removePlayer);
  persist();
  render();
});

document.querySelector("#game-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (document.querySelector("#game-mode").value === "zaehler") return;
  const form = new FormData(event.currentTarget);
  const results = {};
  const mode = document.querySelector("#game-mode").value;
  for (const player of state.players) {
    const diceInput = String(form.get(`dice-${player.id}`) || "").trim();
    const dice = Number(diceInput);
    const validDiceInput = mode === "kartenspiel" ? /^-?\d+$/.test(diceInput) : /^\d+$/.test(diceInput);
    const achievementInputs = mode === "kartenspiel" || mode === "zaehler" ? [] : CATEGORIES.map((category) => [
      category,
      String(form.get(`achievement-${player.id}-${category}`) || "").trim()
    ]);
    const achievements = Object.fromEntries(achievementInputs.map(([category, value]) => [category, Number(value || 0)]));
    if (!validDiceInput || !Number.isSafeInteger(dice) || Object.values(achievements).some((value) => !Number.isSafeInteger(value) || value < 0)
      || achievementInputs.some(([, value]) => value && !/^\d+$/.test(value))) {
      showMessage(mode === "kartenspiel" || mode === "zaehler" ? "Bitte eine ganze, nicht negative Punktzahl eingeben." : "Bitte nur ganze, nicht negative Zahlen eintragen.");
      return;
    }
    results[player.id] = { dice, achievements };
  }
  const names = new FormData(document.querySelector("#players-form"));
  for (const player of state.players) {
    const name = String(names.get(`name-${player.id}`) || "").trim();
    if (!name) {
      showMessage("Bitte gib für alle Spieler einen Namen ein und speichere sie.");
      return;
    }
    player.name = name;
  }
  const selectedDay = document.querySelector("#game-day").value;
  if (!selectedDay) {
    showMessage("Bitte wähle einen Spieltag aus.");
    return;
  }
  const game = {
    id: crypto.randomUUID(),
    date: new Date().toISOString(),
    day: selectedDay,
    starterId: document.querySelector("#starter").value,
    matchId: state.currentMatchId,
    mode,
    results
  };
  state.games.push(game);
  const scores = matchScores(state.currentMatchId);
  const highestScore = Math.max(...Object.values(scores));
  const matchEnded = mode === "zehntausender" && highestScore > MATCH_SCORE_LIMIT;
  if (matchEnded) {
    completeCurrentMatch();
  }
  selectedCalendarDay = selectedDay;
  displayedCalendarMonth = dateFromKey(selectedDay);
  persist();
  if (mode === "kartenspiel" || mode === "zaehler") {
    const starterIndex = state.players.findIndex((player) => player.id === document.querySelector("#starter").value);
    const nextStarter = state.players[(starterIndex + 1) % state.players.length];
    document.querySelector("#starter").value = nextStarter.id;
  } else {
    const standings = totals();
    const lowest = Math.min(...standings.map((standing) => standing.score));
    document.querySelector("#starter").value = standings.find((standing) => standing.score === lowest).player.id;
  }
  showMessage(matchEnded ? "" : "Runde gespeichert.");
  render();
  if (matchEnded) showMatchEndedDialog();
});

document.querySelector("#game-form").addEventListener("focusin", (event) => {
  const input = event.target.closest('input[inputmode="numeric"]');
  if (input) input.select();
});

document.querySelector("#history-list").addEventListener("click", (event) => {
  const button = event.target.closest("[data-delete-match]");
  if (!button) return;
  const matchId = button.dataset.deleteMatch;
  const match = matchSummaries().find((summary) => summary.id === matchId);
  if (!match || !confirm(`Dieses Spiel mit ${match.games.length} ${match.games.length === 1 ? "Runde" : "Runden"} und allen Ergebnissen wirklich löschen?`)) return;
  state.games = state.games.filter((game) => game.matchId !== matchId);
  state.matches = state.matches.filter((completedMatch) => completedMatch.id !== matchId);
  persist();
  showMessage("");
  render();
});

document.querySelector("#reset-games").addEventListener("click", () => {
  if (!state.games.length) return;
  if (!confirm("Alle gespeicherten Spiele und Spielstände wirklich löschen? Spielernamen und Reihenfolge bleiben erhalten.")) return;
  state.games = [];
  state.matches = [];
  state.currentMatchId = createMatchId();
  counterDraftScores = {};
  selectedCalendarDay = localDateKey();
  displayedCalendarMonth = dateFromKey(selectedCalendarDay);
  persist();
  showMessage("Alle Spielstände wurden gelöscht. Spielernamen und Reihenfolge bleiben erhalten.");
  render();
});

try {
  applyTheme(localStorage.getItem(THEME_STORAGE_KEY) || "light");
  document.querySelector("#game-day").value = localDateKey();
  state = loadState();
  if (state.players.length < 2 || state.players.length > 6) throw new Error("Die Anzahl gespeicherter Spieler muss zwischen zwei und sechs liegen.");
  selectedCalendarDay = state.games.length
    ? [...state.games].map(gameDay).sort().at(-1)
    : localDateKey();
  displayedCalendarMonth = dateFromKey(selectedCalendarDay);
  render();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((registration) => {
      registration.update();
      setInterval(() => registration.update(), 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) registration.update();
      });
    }).catch((error) => {
      console.error("Service Worker konnte nicht registriert werden:", error);
      showMessage("Offline-Speicherung konnte nicht aktiviert werden. Bitte lade die App erneut.");
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }
} catch (error) {
  console.error("Spieldaten konnten nicht geladen werden:", error);
  state = emptyState();
  render();
  showMessage("Gespeicherte Daten konnten nicht geladen werden. Die App wurde mit einer leeren Runde gestartet.");
}
