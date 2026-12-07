// Auction sets. A player can match several sets (an Indian spinner matches "Indian"
// and "Spinners"), but in any one auction each player is placed in exactly one set:
// the first set, in the admin's chosen order, that the player matches.

export const SETS = [
  { id: 'indian', number: 1, name: 'Indian Players', match: (p) => !p.overseas },
  { id: 'overseas', number: 2, name: 'Overseas Players', match: (p) => p.overseas },
  { id: 'batsmen', number: 3, name: 'Batsmen', match: (p) => p.roleCode === 'BAT' },
  { id: 'bowlers', number: 4, name: 'Bowlers', match: (p) => p.roleCode === 'BOWL' },
  { id: 'allrounders', number: 5, name: 'All-rounders', match: (p) => p.roleCode === 'AR' },
  { id: 'seamers', number: 6, name: 'Seamers / Fast Bowlers', match: (p) => p.bowlingType === 'pace' && ['BOWL', 'AR'].includes(p.roleCode) },
  { id: 'spinners', number: 7, name: 'Spinners', match: (p) => p.bowlingType === 'spin' && ['BOWL', 'AR'].includes(p.roleCode) },
  { id: 'wicketkeepers', number: 8, name: 'Wicketkeepers', match: (p) => p.roleCode === 'WK' },
  { id: 'uncapped', number: 9, name: 'Uncapped Players', match: (p) => !p.overseas && !p.capped },
];
export const SET_BY_ID = Object.fromEntries(SETS.map((s) => [s.id, s]));
export const FINAL_ROUND = { id: 'final', number: 10, name: 'Final Round: Unsold Players' };

// A sensible default order where every set ends up with players.
export const DEFAULT_SET_ORDER = ['uncapped', 'wicketkeepers', 'batsmen', 'allrounders', 'seamers', 'spinners', 'bowlers', 'indian', 'overseas'];

export function assignSets(players, setOrder) {
  const order = setOrder.filter((id) => SET_BY_ID[id]);
  const assignment = {};
  const counts = Object.fromEntries(order.map((id) => [id, 0]));
  for (const p of players) {
    const set = order.find((id) => SET_BY_ID[id].match(p));
    if (set) {
      assignment[p.id] = set;
      counts[set] += 1;
    }
  }
  return { assignment, counts };
}
