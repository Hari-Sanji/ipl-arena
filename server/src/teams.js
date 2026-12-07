// The 10 IPL franchises. Logos are trademarks of the franchises, so the app shows
// each team as a badge in its colours with its short code instead.
export const TEAMS = [
  { code: 'CSK', name: 'Chennai Super Kings', primary: '#F9CD05', secondary: '#0B4B9C', text: '#0B2A5B' },
  { code: 'MI', name: 'Mumbai Indians', primary: '#004BA0', secondary: '#D1AB3E', text: '#FFFFFF' },
  { code: 'RCB', name: 'Royal Challengers Bengaluru', primary: '#D11D26', secondary: '#1C1C1C', text: '#FFFFFF' },
  { code: 'KKR', name: 'Kolkata Knight Riders', primary: '#3A225D', secondary: '#E2C14B', text: '#E2C14B' },
  { code: 'SRH', name: 'Sunrisers Hyderabad', primary: '#F26522', secondary: '#1A1A1A', text: '#1A1A1A' },
  { code: 'RR', name: 'Rajasthan Royals', primary: '#EA1A85', secondary: '#254AA5', text: '#FFFFFF' },
  { code: 'DC', name: 'Delhi Capitals', primary: '#17479E', secondary: '#EF1B23', text: '#FFFFFF' },
  { code: 'PBKS', name: 'Punjab Kings', primary: '#DD1F2D', secondary: '#C0C0C0', text: '#FFFFFF' },
  { code: 'GT', name: 'Gujarat Titans', primary: '#1B2133', secondary: '#B5A36A', text: '#B5A36A' },
  { code: 'LSG', name: 'Lucknow Super Giants', primary: '#0057E2', secondary: '#F28B00', text: '#FFFFFF' },
];
export const TEAM_BY_CODE = Object.fromEntries(TEAMS.map((t) => [t.code, t]));
