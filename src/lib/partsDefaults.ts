// Spare parts price list (from the 2025 service price sheet). The admin can change it any time in the app.
export type Part = { id: string; name: string; price: number | null }
const P = (n: number, name: string, price: number | null): Part => ({ id: 'p' + n, name, price })
export const defaultParts = (): Part[] => [
  P(1, 'Battery Box', 550), P(2, 'Key Cylinder', 1045), P(3, 'Mother Board', 1900), P(4, 'Dead Bolt', 770), P(5, 'Motor', 775),
  P(6, 'Round Locking Pin', 775), P(7, 'Motor Aero Pin', 390), P(8, 'Round Pin Supporter', 520), P(9, '2 Pin Power Connector', 110),
  P(10, 'Reset Switch (Mortise)', 270), P(11, 'Reset Sprint (Mortise)', 120), P(12, 'Screw Pouch', 180), P(13, 'Lock PCB Front Cover', 450),
  P(14, 'Lock Handle Welding charges', 250), P(15, 'Back Handle Cover (Downside)', 120), P(16, 'Lock Service Cost', 450),
  P(17, 'Courier Charges', null), P(18, 'Safety Component Wire', 120), P(19, 'Main Handle Frame', 850), P(20, 'Handle - Welding', 150),
  P(21, 'Front Handle Bottom Plate', 160), P(22, 'Key Hole Cover', 150), P(23, 'Handle - Candy Handle', 750), P(24, 'Dead Bolt Spring', 220),
]
export function normParts(v: any): Part[] {
  if (!Array.isArray(v)) return defaultParts()
  return v.filter((x) => x && typeof x.name === 'string').map((x, i) => ({ id: String(x.id ?? 'p' + i), name: String(x.name), price: x.price === null || x.price === '' || x.price === undefined || !isFinite(Number(x.price)) ? null : Number(x.price) }))
}
