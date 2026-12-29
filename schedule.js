// 2026 Thursday Night Football schedule (Prime Video), in order.
// Each league "week" (Week 1, Week 2...) in the app maps to one entry here in order,
// starting from the first entry — so your league's Week 1 is the season's real Week 2 game
// (the season-opening Sept 10 game was a Netflix international game, not part of TNF).
// `kickoff` is Eastern time (-04:00 until Nov 1, -05:00 after). Picks lock at that moment,
// so if the NFL moves a game, change its kickoff here.
// Update or extend this list in future seasons.

const TNF_SCHEDULE = [
  { nflWeek: 2,  date: "Sep 17, 2026", kickoff: "2026-09-17T20:15:00-04:00", matchup: "Detroit Lions at Buffalo Bills" },
  { nflWeek: 3,  date: "Sep 24, 2026", kickoff: "2026-09-24T20:15:00-04:00", matchup: "Atlanta Falcons at Green Bay Packers" },
  { nflWeek: 4,  date: "Oct 1, 2026",  kickoff: "2026-10-01T20:15:00-04:00", matchup: "Pittsburgh Steelers at Cleveland Browns" },
  { nflWeek: 5,  date: "Oct 8, 2026",  kickoff: "2026-10-08T20:15:00-04:00", matchup: "Tampa Bay Buccaneers at Dallas Cowboys" },
  { nflWeek: 6,  date: "Oct 15, 2026", kickoff: "2026-10-15T20:15:00-04:00", matchup: "Seattle Seahawks at Denver Broncos" },
  { nflWeek: 7,  date: "Oct 22, 2026", kickoff: "2026-10-22T20:15:00-04:00", matchup: "New England Patriots at Chicago Bears" },
  { nflWeek: 8,  date: "Oct 29, 2026", kickoff: "2026-10-29T20:15:00-04:00", matchup: "Carolina Panthers at Green Bay Packers" },
  { nflWeek: 9,  date: "Nov 5, 2026",  kickoff: "2026-11-05T20:15:00-05:00", matchup: "Jacksonville Jaguars at Baltimore Ravens" },
  { nflWeek: 10, date: "Nov 12, 2026", kickoff: "2026-11-12T20:15:00-05:00", matchup: "Washington Commanders at New York Giants" },
  { nflWeek: 11, date: "Nov 19, 2026", kickoff: "2026-11-19T20:15:00-05:00", matchup: "Indianapolis Colts at Houston Texans" },
  { nflWeek: 12, date: "Nov 27, 2026 (Black Friday)", kickoff: "2026-11-27T15:00:00-05:00", matchup: "Denver Broncos at Pittsburgh Steelers" },
  { nflWeek: 13, date: "Dec 3, 2026",  kickoff: "2026-12-03T20:15:00-05:00", matchup: "Kansas City Chiefs at Los Angeles Rams" },
  { nflWeek: 14, date: "Dec 10, 2026", kickoff: "2026-12-10T20:15:00-05:00", matchup: "Minnesota Vikings at New England Patriots" },
  { nflWeek: 15, date: "Dec 17, 2026", kickoff: "2026-12-17T20:15:00-05:00", matchup: "San Francisco 49ers at Los Angeles Chargers" },
  { nflWeek: 16, date: "Dec 24, 2026 (Christmas Eve)", kickoff: "2026-12-24T20:15:00-05:00", matchup: "Houston Texans at Philadelphia Eagles" },
  { nflWeek: 17, date: "Dec 31, 2026 (New Year's Eve)", kickoff: "2026-12-31T20:15:00-05:00", matchup: "Baltimore Ravens at Cincinnati Bengals" },
];
