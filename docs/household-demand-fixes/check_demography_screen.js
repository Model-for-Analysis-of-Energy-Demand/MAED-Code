// Checks that the calculated rows of the demography screen agree with its inputs after each edit.
//
//   node docs/household-demand-fixes/check_demography_screen.js [path to another economic_demography.js]
//
// It runs MAED's own screen code (getdatademography and the cellEditEnded handler) on a simple stand-in for
// the Wijmo grid, with made-up data: 10 million people, 40% urban, 4 persons per urban and 5 per rural
// household.
const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.join(__dirname, '../../app/economic/economic_demography.js');
const years = ['2020', '2025', '2030'];
const acData = {};
let population = 10;
years.forEach((y, i) => {
    if (i > 0) population *= Math.pow(1.02, 5);
    Object.assign(acData, {
        ['Pop_' + y]: population, ['Pop_Gro_Rat_' + y]: i ? 2 : '-',
        ['Hou_1_' + y + '_Pop']: 40, ['Hou_1_' + y + '_Cap']: 4, ['Hou_1_' + y + '_NH']: population * 0.4 / 4,
        ['Hou_2_' + y + '_Pop']: 60, ['Hou_2_' + y + '_Cap']: 5, ['Hou_2_' + y + '_NH']: population * 0.6 / 5,
        ['POL_' + y]: 50, ['PAL_' + y]: 80, ['ALF_' + y]: population * 0.5 * 0.8,
        ['SLP_' + y]: 25, ['PLC_' + y]: population * 0.25,
    });
});

function openScreen() {
    const node = text => [{ childNodes: [{ nodeValue: text }] }];
    const names = { Hou_A: 'Hou_1,Hou_2', Hou_1: 'Urban', Hou_2: 'Rural' };
    const headers = ['conf', 'id', 'item', 'unit', ...years.map(y => ' ' + y), 'chart']; // years start at column 4
    let items, edited;
    const grid = {
        columns: headers.map(header => ({ header })),
        beginningEdit: { addHandler() {} },
        cellEditEnded: { addHandler(handler) { edited = handler; } },
        getCellData: (row, col) => items[row][headers[col]],
        setCellData: (row, col, value) => { items[row][headers[col]] = value; },
    };
    const wijmo = {
        collections: { CollectionView: function (rows) { this.items = items = rows; grid.itemsSource = this; } },
        grid: { FlexGrid: function () { return grid; } },
    };
    const jQuery = { each: (list, action) => list.forEach((value, i) => action(i, value)), trim: s => s.trim() };
    new Function('wijmo', 'jQuery', '$', 'loadXMLDoc', 'storagePath', 'isNumber', 'CreateGrid', 'results',
        fs.readFileSync(file, 'utf8') + '\nshowgrid(results);')(
        wijmo, jQuery, jQuery, () => ({ getElementsByTagName: tag => node(names[tag]) }), '', value => value, () => {},
        { user_path: 'projects/admin/', acData, casestudyid: 'test', defaultpop: 'Million', maintype: [{ id: 'Hou' }], allyear: years });
    const row = (id, conf) => items.findIndex(r => r.id === id && (conf === undefined || r.conf === conf));
    return {
        edit(id, conf, year, value) {
            const at = { row: row(id, conf), col: headers.indexOf(' ' + year) };
            grid.setCellData(at.row, at.col, value);
            edited(grid, at);
        },
        value: (id, conf, year) => Number(items[row(id, conf)][' ' + year]),
    };
}

// [what the user does, row id, row conf, year, new value]
const edits = [
    ['urban share, 2025: 40% to 50%', 'Hou_1', 'Pop0', '2025', 50],
    ['persons per rural household, 2025: 5 to 4.5', 'Hou_2', 'Cap1', '2025', 4.5],
    ['population growth, 2025: 2% to 3%', 'Pop_Gro_Rat', '', '2025', 3],
    ['population, 2020: 10 to 12 million', 'Pop', '', '2020', 12],
];
let failed = 0;
for (const [title, id, conf, year, value] of edits) {
    const screen = openScreen(); // each edit starts from the same data
    screen.edit(id, conf, year, value);
    console.log(title);
    for (const y of years) {
        const v = (rowId, rowConf) => screen.value(rowId, rowConf, y);
        const pop = v('Pop', '');
        for (const [name, shown, expected] of [
            ['urban households', v('Hou_1', 'NH0'), pop * v('Hou_1', 'Pop0') / 100 / v('Hou_1', 'Cap0')],
            ['rural households', v('Hou_2', 'NH1'), pop * v('Hou_2', 'Pop1') / 100 / v('Hou_2', 'Cap1')],
            ['active labour force', v('ALF', ''), pop * v('POL', '') / 100 * v('PAL', '') / 100],
            ['population inside large cities', v('PLC', ''), pop * v('SLP', '') / 100],
        ]) {
            if (Math.abs(shown - expected) > 1e-9 * expected) {
                failed++;
                console.log(`  ${y} ${name}: ${shown.toFixed(4)} million, should be ${expected.toFixed(4)}`);
            }
        }
    }
}
console.log(failed ? `FAILED: ${failed} numbers do not agree with the inputs` : 'OK');
process.exit(failed ? 1 : 0);
