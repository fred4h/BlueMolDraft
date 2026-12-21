/* Spreadsheet files as tables (BD.sheets, BD.zip): Excel and OpenDocument files made by real programs (openpyxl and
 * LibreOffice), and the tables of energy profiles read from them. */
'use strict';
const { load, check, throws, done, fixture } = require('./harness');
const BD = load();
const SH = BD.sheets;
const bytes = n => new Uint8Array(fixture(n));
const WANT = 'Name\tΔG (kcal/mol)\tType\tFrom\tPath\nR\t0\t\t\tA\nTS1\t18.2\nINT1\t4.5\nTS2\t21\tTS\nP\t-6.3\nTS2b\t24.5\t\tINT1\tB\nINT2b\t2\nTS3b\t15.1\nP\t\t\tTS3b\tB';

for (const [file, kind] of [['profile-table.xlsx', 'xlsx'], ['profile-table.ods', 'ods']]) {
  const b = bytes(file);
  check(`${kind}: recognised by name and by content`, SH.kind(file, b) === kind && SH.kind('table', b) === kind);
  const wb = SH.read(b, file);
  check(`${kind}: the sheets with cells, by name`, wb.sheets.map(s => s.name).join() === 'Profile,Notes', wb.sheets.map(s => s.name));
  check(`${kind}: the cells as text (numbers as stored, Greek letters, empty cells)`, SH.toText(wb.sheets[0].rows) === WANT, SH.toText(wb.sheets[0].rows));
  const r = BD.profiles.fromTable(SH.toText(wb.sheets[0].rows), 0, 0);
  check(`${kind}: an energy profile with two pathways from it`, r.profile && r.profile.points.length === 8 && BD.profiles.pathsOf(r.profile).join() === 'A,B' && !r.warnings.length, r.errors);
}
// a workbook written here: inline strings, booleans, a cell without r, cells far apart
const enc = s => new TextEncoder().encode(s);
const xl = BD.zip.writeZip([
  { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
  { name: 'xl/workbook.xml', data: '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>' },
  { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
  { name: 'xl/worksheets/sheet1.xml', data: enc('<worksheet><sheetData><row r="2"><c r="B2" t="inlineStr"><is><t>R &amp; S</t></is></c><c t="b"><v>1</v></c></row><row r="4"><c r="D4"><v>-1.5E-3</v></c></row></sheetData></worksheet>') }
]);
const w2 = SH.read(xl, 'mine.xlsx');
check('xlsx: inline strings, booleans, cells without a reference, empty rows and columns trimmed', JSON.stringify(w2.sheets[0].rows) === JSON.stringify([['', 'R & S', 'TRUE'], [], ['', '', '', '-1.5E-3']]), w2.sheets[0].rows);
check('toText: tabs and line breaks inside cells become spaces', SH.toText([['a\tb', 'c\nd'], ['e']]) === 'a b\tc d\ne');
throws('old .xls workbooks are not read, and say what to do', () => SH.read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), 'old.xls'), /save the sheet as \.xlsx, \.ods or CSV/);
throws('a ZIP file that is not a spreadsheet', () => SH.read(BD.zip.writeZip([{ name: 'a.txt', data: 'x' }]), 'a.zip'), /not a spreadsheet/);
check('text tables are text', SH.kind('table.csv', enc('R,0\n')) === 'text' && SH.kind('table.tsv', enc('R\t0')) === 'text');
done('sheets');
