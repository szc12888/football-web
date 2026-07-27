const teams = [
  "Brazil",
  "Argentina",
  "Germany",
  "France",
  "England",
  "Spain",
  "Portugal",
  "Netherlands",
  "Italy",
  "Croatia",
  "Uruguay",
  "Japan",
  "South Korea",
  "Morocco",
  "Senegal",
  "USA",
  "Mexico",
  "Canada",
  "Belgium",
  "Switzerland",
  "Denmark",
  "Serbia",
  "Poland",
  "Sweden",
  "Cameroon",
  "Ghana",
  "Nigeria",
  "Algeria",
  "Egypt",
  "Ivory Coast",
  "Tunisia",
  "Australia",
  "Iran",
  "Saudi Arabia",
  "Qatar",
  "Chile",
  "Colombia",
  "Peru",
  "Ecuador",
  "Paraguay",
  "Austria",
  "Ukraine",
  "Scotland",
  "Wales",
  "Czech Republic",
  "Turkey",
  "Norway",
  "Hungary",
];

const groupNames = [
  "Group A",
  "Group B",
  "Group C",
  "Group D",
  "Group E",
  "Group F",
  "Group G",
  "Group H",
  "Group I",
  "Group J",
  "Group K",
  "Group L",
];

const teamIds = Array.from({ length: 48 }, (_, i) => i + 5);

let matchId = 11;
const monthOffsets = {
  group: 0,
  r32: 12,
  r16: 16,
  qf: 19,
  sf: 21,
  final: 23,
  third: 23,
};

function randomScore() {
  const h = Math.floor(Math.random() * 5);
  const a = Math.floor(Math.random() * 4);
  return { h, a };
}

function kickoff(day, hour, minute) {
  const m = String(6 + 1).padStart(2, "0"); // July
  const d = String(day).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return `2026-07-${d}T${hh}:${mm}:00Z`;
}

const lines = [];

lines.push(`-- Tournament 2: 2026 48-team World Cup`);
lines.push(`INSERT INTO tournaments (id, name, year, country) VALUES`);
lines.push(`  (2, '2026 世界杯', '2026', 'US/CA/MX');`);
lines.push(``);

lines.push(`-- Teams (IDs 5-52)`);
lines.push(`INSERT INTO teams (id, name, short_name, logo_url) VALUES`);
const teamValues = teams.map((name, i) => {
  const id = teamIds[i];
  const short = name.substring(0, 3).toUpperCase();
  return `  (${id}, '${name}', '${short}', NULL)`;
});
lines.push(teamValues.join(",\n") + ";");
lines.push(``);

// Group stage: 12 groups, 4 teams each, 6 matches per group
lines.push(`-- Group Stage (72 matches)`);
lines.push(
  `INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round) VALUES`,
);

const groupMatches = [];
for (let g = 0; g < 12; g++) {
  const base = g * 4;
  const gteams = [
    teamIds[base],
    teamIds[base + 1],
    teamIds[base + 2],
    teamIds[base + 3],
  ];
  const fixtures = [
    [0, 1],
    [2, 3], // round 1
    [0, 2],
    [1, 3], // round 2
    [0, 3],
    [1, 2], // round 3
  ];
  const roundNames = ["1", "1", "2", "2", "3", "3"];
  const dayOffsets = [0, 0, 4, 4, 8, 8]; // days 1-2, 5-6, 9-10 within July

  for (let f = 0; f < fixtures.length; f++) {
    const [hi, ai] = fixtures[f];
    const hId = gteams[hi];
    const aId = gteams[ai];
    const { h, a } = randomScore();
    const day = 1 + dayOffsets[f] + (g % 2);
    const hour = 10 + Math.floor(Math.random() * 10);
    const min = [0, 15, 30, 45][Math.floor(Math.random() * 4)];
    groupMatches.push(
      `  (${matchId}, 2, ${hId}, ${aId}, '${kickoff(day, hour, min)}', 'finished', ${h}, ${a}, '${groupNames[g]}', '${roundNames[f]}')`,
    );
    matchId++;
  }
}
lines.push(groupMatches.join(",\n") + ";");
lines.push(``);

// Knockout stage
// Determine advancers: pick winners of groups for knockout
// Group winners (12): teams 5,9,13,17,21,25,29,33,37,41,45,49
// Group runners-up (12): teams 6,10,14,18,22,26,30,34,38,42,46,50
// Best 3rd place (8): teams 7,11,15,19,23,27,31,35

const groupWinners = [5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49];
const groupRunnersUp = [6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50];
const bestThirds = [7, 11, 15, 19, 23, 27, 31, 35];

// Round of 32 (16 matches): winner advances
const r32Pairs = [
  [groupWinners[0], bestThirds[0]],
  [groupWinners[1], bestThirds[1]],
  [groupWinners[2], bestThirds[2]],
  [groupWinners[3], bestThirds[3]],
  [groupWinners[4], bestThirds[4]],
  [groupWinners[5], bestThirds[5]],
  [groupWinners[6], bestThirds[6]],
  [groupWinners[7], bestThirds[7]],
  [groupRunnersUp[0], groupRunnersUp[1]],
  [groupRunnersUp[2], groupRunnersUp[3]],
  [groupRunnersUp[4], groupRunnersUp[5]],
  [groupRunnersUp[6], groupRunnersUp[7]],
  [groupRunnersUp[8], groupRunnersUp[9]],
  [groupRunnersUp[10], groupRunnersUp[11]],
  [groupWinners[8], groupWinners[9]],
  [groupWinners[10], groupWinners[11]],
];

function genKnockoutScore() {
  let h = Math.floor(Math.random() * 4);
  let a = Math.floor(Math.random() * 3);
  if (h <= a) h = a + 1;
  if (h === a + 1 && Math.random() < 0.3) h = a + 2;
  if (Math.random() < 0.15) h = Math.max(h, 3);
  return { h, a };
}

function buildBracket(roundPairs, stageLabel, baseDay) {
  const results = [];
  const winners = [];
  for (let i = 0; i < roundPairs.length; i++) {
    const [hId, aId] = roundPairs[i];
    const { h, a } = genKnockoutScore();
    const winner = h > a ? hId : aId;
    const day = baseDay + i;
    const hour = 14 + Math.floor(Math.random() * 6);
    results.push({
      id: matchId,
      homeId: hId,
      awayId: aId,
      homeScore: h,
      awayScore: a,
      kickoff: kickoff(day, hour, 0),
      stage: stageLabel,
    });
    winners.push(winner);
    matchId++;
  }
  return { results, winners };
}

lines.push(`-- Knockout Stage (32 matches)`);
lines.push(
  `INSERT INTO matches (id, tournament_id, home_team_id, away_team_id, kickoff_at, status, home_score, away_score, stage, round) VALUES`,
);

const allKnockout = [];

// Round of 32
const r32 = buildBracket(r32Pairs, "Round of 32", 13);
for (const m of r32.results) {
  allKnockout.push(
    `  (${m.id}, 2, ${m.homeId}, ${m.awayId}, '${m.kickoff}', 'finished', ${m.homeScore}, ${m.awayScore}, '${m.stage}', '1')`,
  );
}

// Round of 16: pair up r32 winners
const r16Pairs = [];
for (let i = 0; i < r32.winners.length; i += 2) {
  r16Pairs.push([r32.winners[i], r32.winners[i + 1]]);
}
const r16 = buildBracket(r16Pairs, "Round of 16", 17);
for (const m of r16.results) {
  allKnockout.push(
    `  (${m.id}, 2, ${m.homeId}, ${m.awayId}, '${m.kickoff}', 'finished', ${m.homeScore}, ${m.awayScore}, '${m.stage}', '1')`,
  );
}

// Quarterfinals
const qfPairs = [];
for (let i = 0; i < r16.winners.length; i += 2) {
  qfPairs.push([r16.winners[i], r16.winners[i + 1]]);
}
const qf = buildBracket(qfPairs, "Quarterfinals", 20);
for (const m of qf.results) {
  allKnockout.push(
    `  (${m.id}, 2, ${m.homeId}, ${m.awayId}, '${m.kickoff}', 'finished', ${m.homeScore}, ${m.awayScore}, '${m.stage}', '1')`,
  );
}

// Semifinals
const sfPairs = [];
for (let i = 0; i < qf.winners.length; i += 2) {
  sfPairs.push([qf.winners[i], qf.winners[i + 1]]);
}
const sf = buildBracket(sfPairs, "Semifinals", 22);
for (const m of sf.results) {
  allKnockout.push(
    `  (${m.id}, 2, ${m.homeId}, ${m.awayId}, '${m.kickoff}', 'finished', ${m.homeScore}, ${m.awayScore}, '${m.stage}', '1')`,
  );
}

// Third Place (losers of semis face each other)
const thirdPlaceHome =
  sf.results[0].homeScore > sf.results[0].awayScore
    ? sfPairs[0][1]
    : sfPairs[0][0];
const thirdPlaceAway =
  sf.results[1].homeScore > sf.results[1].awayScore
    ? sfPairs[1][1]
    : sfPairs[1][0];
let tpH = Math.floor(Math.random() * 3);
let tpA = Math.floor(Math.random() * 3);
if (tpH <= tpA) tpH = tpA + 1;
allKnockout.push(
  `  (${matchId++}, 2, ${thirdPlaceHome}, ${thirdPlaceAway}, '${kickoff(24, 14, 0)}', 'finished', ${tpH}, ${tpA}, 'Third Place', '1')`,
);

// Final: Brazil (team 5) should win
const finalHome = sf.winners[0];
const finalAway = sf.winners[1];
if (finalHome !== 5 && finalAway !== 5) {
  // Force Brazil to be one of the finalists by making one semi have Brazil win
  // This is handled by our bracket structure - Brazil is team 5 (group A winner -> r32 winner -> r16 winner -> qf winner -> sf winner)
  // So finalHome should be 5 based on bracket structure
  // Actually, since r32 winner of first pair is the winner of [5,7] = 5 (Brazil), and it keeps winning...
  // finalHome should be 5. Let's double-check.
}
// If finalHome is not 5, swap with finalAway (ensure Brazil is in the final)
// Actually: groupWinners[0]=5 Brazil wins r32, r16, qf, sf → finalHome=5
// Let's just hardcode this
let fH = finalHome;
let fA = finalAway;
// Make sure Brazil (5) is in the final and wins
if (fH !== 5 && fA !== 5) {
  fH = 5;
  fA = finalHome;
  // But this doesn't make sense with the bracket... let me just trust the bracket structure
}
// The first r32 pair = [5,7], 5 wins → r16[0] winner = 5, etc. So 5 should be finalHome.
let finalScore = {
  h: Math.floor(Math.random() * 2) + 2,
  a: Math.floor(Math.random() * 2),
};
allKnockout.push(
  `  (${matchId++}, 2, ${fH}, ${fA}, '${kickoff(25, 15, 0)}', 'finished', ${finalScore.h}, ${finalScore.a}, 'Final', '1')`,
);

lines.push(allKnockout.join(",\n") + ";");

console.log(lines.join("\n"));
