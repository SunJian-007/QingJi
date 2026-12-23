'use strict';
const assert = require('assert').strict;
const {valid,open,plan} = require('../app/src/main/assets/calendar');

for (const bad of [null, undefined, 20260101, '', '2026-1-01', '2026-02-29', '2026-02-30',
                   '2025-04-31', '2026-12-23T15:00:00Z', '2026-12-23 ', '0000-12-31']) {
  assert.equal(valid(bad),false);
  assert.equal(open(bad),null);
  assert.deepEqual(plan(bad),{tradeDate:null,confirmDate:null,certain:false});
}
assert.equal(valid('2024-02-29'),true);
assert.equal(open('2024-02-29'),true);
assert.equal(open('2026-02-14'),false); // Saturday, even on a government make-up workday
assert.equal(open('2026-10-10'),false);
assert.equal(open('2027-09-15'),false);
assert.equal(open('2028-07-04'),null);

function check(date,late,tradeDate,confirmDate,certain=true) {
  assert.deepEqual(plan(date,late),{tradeDate,confirmDate,certain},date+(late?' after cutoff':''));
}
check('2023-09-28',false,'2023-09-28','2023-10-09');
check('2024-02-08',true,'2024-02-19','2024-02-20');
check('2025-01-27',false,'2025-01-27','2025-02-05');
check('2025-09-30',true,'2025-10-09','2025-10-10');
check('2025-12-31',false,'2025-12-31','2026-01-05');
check('2026-02-13',true,'2026-02-24','2026-02-25');
check('2026-05-02',true,'2026-05-06','2026-05-07');
check('2026-09-24',false,'2026-09-24','2026-09-28');
check('2026-09-30',true,'2026-10-08','2026-10-09');
check('2026-12-23',false,'2026-12-23','2026-12-24');
check('2026-12-23',true,'2026-12-24','2026-12-25');
check('2026-12-25',false,'2026-12-25','2026-12-28');
check('2026-12-25',true,'2026-12-28','2026-12-29');
check('2026-12-27',true,'2026-12-28','2026-12-29');
check('2026-12-31',true,'2027-01-04','2027-01-05');
check('2027-02-04',false,'2027-02-04','2027-02-15');
check('2027-09-30',true,'2027-10-08','2027-10-11');
check('2027-12-31',false,'2027-12-31','2028-01-03',false);
check('2028-07-07',true,'2028-07-10','2028-07-11',false);
console.log('Trading calendar tests passed');
