import type { QItem, QRow } from './quotePdf'
// The standard OFORT quotation wording. Prices are left empty on purpose: they are typed fresh for every quotation.
const it = (id: string, name: string, lines: string[], o: Partial<QItem> = {}): QItem => ({ id, on: true, name, lines, hsn: '', note: '', img: '', qty: '', list: '', special: '', free: false, ...o })
export const defaultItems = (): QItem[] => [
  it('lock', 'RFID Hotel Door Lock (Silver Colour)', ['Model: OF1800 Silver Colour', 'Specifications:', '* Smart Card Door lock', '* For Door thickness: >32mm thick door', '* RFID, SS brush Finish', '* Emergency Key Override', '* Power: 4 pcs AA Battery, about 10-14 months life', '* Material : Stainless Steel'], { hsn: '8301', img: 'lock' }),
  it('encoder', 'Card Programming Encoder Device', ['* To program the card @ reception for check in / check out', '* Standalone/ Offline type', '* Plug & Play USB', '* Support Windows OS'], { img: 'encoder', qty: '1' }),
  it('software', 'Hotel Lock Management Software', ['* Licensed software', '* Issue Floor/ Master/ House-keeping card for staff', '* Issued/ Operator records for managers', '* Emergency/ Passage card option available'], { qty: '1', free: true }),
  it('cards', 'Contactless Key Card for Lock', ['* Encrypted smart RFID cards - plain', '* Re-programmable/ Re-usable - encrypted', '* No Magnetic/ Radio Frequency Interference', '* Read Time < 1 sec', '* Read Distance < 5 mm'], { img: 'card', note: 'Plain cards' }),
  it('saver', 'Energy Saver Keytag Switch 40A RFID card type', ['* Can work with RFID Mifare card', '* Sensitivity of 10-15 secs time delay', '* Indicator Light: Red/ Blue, to locate in darkness', '* Fits in 2 Modular standard metal box', '* 230V, can take AC/ Lights load 40A', '* Colour Black'], { img: 'saver', note: 'White colour. Fitting by your local electrician.' }),
]
export const defaultInstall = (): QRow[] => [
  { id: 'i1', on: true, label: 'Software Installation, Training & Commissioning Charge for RFID Hotel door lock & software', lines: [], value: 'FOC' },
  { id: 'i2', on: true, label: 'Installation Charge for RFID Hotel door lock', lines: ['* Carpenter & Electrician is in your scope', "* Our Technical person's lodging, boarding & meals in your scope.", '* Duracell Ultra batteries (AA, 1.5 V) for hotel locks & safe in your scope.'], value: '750/- per lock extra' },
]
export const defaultFreight = (): QRow[] => [
  { id: 'f1', on: true, label: 'Freight Charge', lines: ['(Extra as applicable to the PIN code serviceability)'], value: 'Extra as actuals' },
]
export const defaultNotes = (): string[] => [
  'Validity of offer: 30 days from the receipt of this offer',
  'Any civil/ carpentry/ electrical work in your scope.',
  'Cabling for S.No. v-vi in your scope, done by your electrician under our guidance.',
  'Any extra item required will be chargeable.',
  'Warranty: 12 months offsite against manufacturing defects',
  'Product images are for illustrative purposes only and may differ from the actual product.',
]
export const defaultRemarks = (): string[] => [
  'Any increase in Custom Duty by Govt. of India will impact the costing with upward revision to compensate the difference, even after the PO is raised & advance is released.',
]
