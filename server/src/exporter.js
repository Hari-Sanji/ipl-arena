import ExcelJS from 'exceljs';
import { formatLakh } from './auction/money.js';

const GOLD = 'FFF5B82E';
const NAVY = 'FF0D1538';

function header(ws, cols) {
  ws.columns = cols;
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: GOLD } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

// Builds an Excel workbook from a stored auction history record.
export async function auctionWorkbook(h) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'IPL ARENA';
  wb.created = new Date(h.completedAt);

  const a = h.analysis;
  const rank = wb.addWorksheet('Rankings');
  header(rank, [
    { header: 'Rank', key: 'rank', width: 6 },
    { header: 'Team', key: 'name', width: 30 },
    { header: 'Owner', key: 'owner', width: 18 },
    { header: 'Overall /100', key: 'overall', width: 13 },
    { header: 'Batting', key: 'batting', width: 10 },
    { header: 'Bowling', key: 'bowling', width: 10 },
    { header: 'All-rounders', key: 'allRounder', width: 13 },
    { header: 'Balance', key: 'balance', width: 10 },
    { header: 'Squad', key: 'squadSize', width: 8 },
    { header: 'Overseas', key: 'overseas', width: 9 },
    { header: 'Spent', key: 'spentText', width: 12 },
    { header: 'Purse left', key: 'leftText', width: 12 },
    { header: 'Why', key: 'explanation', width: 90 },
  ]);
  for (const t of a.teams) rank.addRow({ ...t, spentText: formatLakh(t.spent), leftText: formatLakh(t.purseLeft) });
  rank.addRow({});
  rank.addRow({ name: a.method.disclaimer });

  const squads = wb.addWorksheet('Squads');
  header(squads, [
    { header: 'Team', key: 'team', width: 8 },
    { header: 'Player', key: 'name', width: 28 },
    { header: 'Role', key: 'role', width: 14 },
    { header: 'Nationality', key: 'nationality', width: 14 },
    { header: 'Base price', key: 'base', width: 12 },
    { header: 'Bought for', key: 'price', width: 12 },
  ]);
  for (const t of h.teams)
    for (const p of [...t.players].sort((x, y) => y.price - x.price))
      squads.addRow({ team: t.code, name: p.name, role: p.role, nationality: p.nationality, base: formatLakh(p.basePrice), price: formatLakh(p.price) });

  const purses = wb.addWorksheet('Purses');
  header(purses, [
    { header: 'Team', key: 'name', width: 30 },
    { header: 'Starting purse', key: 's', width: 15 },
    { header: 'Spent', key: 'sp', width: 12 },
    { header: 'Left', key: 'l', width: 12 },
    { header: 'Players', key: 'n', width: 9 },
  ]);
  for (const t of h.teams) purses.addRow({ name: t.name, s: formatLakh(t.startPurse), sp: formatLakh(t.spent), l: formatLakh(t.purseLeft), n: t.players.length });

  const unsold = wb.addWorksheet('Unsold');
  header(unsold, [
    { header: 'Player', key: 'name', width: 28 },
    { header: 'Role', key: 'role', width: 14 },
    { header: 'Nationality', key: 'nationality', width: 14 },
    { header: 'Base price', key: 'base', width: 12 },
  ]);
  for (const p of h.unsold) unsold.addRow({ ...p, base: formatLakh(p.basePrice) });

  const bids = wb.addWorksheet('Bids');
  header(bids, [
    { header: 'Time', key: 't', width: 22 },
    { header: 'Player id', key: 'playerId', width: 12 },
    { header: 'Team', key: 'team', width: 8 },
    { header: 'Bidder', key: 'by', width: 18 },
    { header: 'Amount', key: 'amt', width: 12 },
  ]);
  for (const b of h.bidLog || []) bids.addRow({ ...b, t: new Date(b.t).toISOString().replace('T', ' ').slice(0, 19), amt: formatLakh(b.amount) });

  return wb.xlsx.writeBuffer();
}
