import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { money, dateTime } from './format.js';

// jsPDF's built-in fonts have no rupee sign, so the PDF writes "Rs".
const rs = (l) => money(l).replace('₹', 'Rs ');

export function exportPdf(h) {
  const a = h.analysis;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const navy = [13, 21, 56];
  const gold = [245, 184, 46];

  doc.setFillColor(...navy);
  doc.rect(0, 0, 595, 80, 'F');
  doc.setTextColor(...gold);
  doc.setFontSize(24);
  doc.text('IPL ARENA', 40, 42);
  doc.setTextColor(238, 240, 255);
  doc.setFontSize(11);
  doc.text(`${h.roomName} (room ${h.roomCode}), completed ${dateTime(h.completedAt)}`, 40, 62);

  doc.setTextColor(20, 20, 20);
  doc.setFontSize(16);
  doc.text('Final squad rankings', 40, 110);

  autoTable(doc, {
    startY: 120,
    head: [['#', 'Team', 'Owner', 'Overall', 'Bat', 'Bowl', 'AR', 'Balance', 'Squad', 'Spent']],
    body: a.teams.map((t) => [t.rank, t.name, t.owner, t.overall, t.batting, t.bowling, t.allRounder, t.balance, t.squadSize, rs(t.spent)]),
    headStyles: { fillColor: navy, textColor: gold },
    styles: { fontSize: 9 },
  });

  let y = doc.lastAutoTable.finalY + 18;
  doc.setFontSize(9);
  for (const t of a.teams) {
    const lines = doc.splitTextToSize(`${t.rank}. ${t.name}: ${t.explanation}`, 515);
    if (y + lines.length * 11 > 800) {
      doc.addPage();
      y = 50;
    }
    doc.text(lines, 40, y);
    y += lines.length * 11 + 4;
  }

  for (const team of h.teams) {
    doc.addPage();
    doc.setFontSize(14);
    doc.text(`${team.name} (${team.ownerName})`, 40, 50);
    doc.setFontSize(10);
    doc.text(`Spent ${rs(team.spent)}, purse left ${rs(team.purseLeft)}, ${team.players.length} players`, 40, 66);
    autoTable(doc, {
      startY: 78,
      head: [['Player', 'Role', 'Nationality', 'Base', 'Price']],
      body: [...team.players].sort((x, y2) => y2.price - x.price).map((p) => [p.name, p.role, p.nationality, rs(p.basePrice), rs(p.price)]),
      headStyles: { fillColor: navy, textColor: gold },
      styles: { fontSize: 9 },
    });
  }

  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  doc.text(doc.splitTextToSize(a.method.disclaimer, 515), 40, 820);
  doc.save(`IPL-ARENA-${h.roomCode}-results.pdf`);
}
