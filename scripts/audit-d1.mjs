import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const files = ['worker/index.mjs', 'worker/matching.mjs', 'src/lib/d1.ts', 'src/db.mjs'];
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

for (const file of files) {
  const source = await readFile(resolve(file), 'utf8');
  // SQL must be a fixed literal. Dynamic values belong in D1/SQLite bind arguments.
  for (const match of source.matchAll(/`([\s\S]*?)`/g)) {
    const literal = match[1];
    if (/^\s*(SELECT|INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP)\b/i.test(literal)) {
      check(!literal.includes('${'), `${file}: SQL template contains interpolation; use a fixed SQL literal and bound values.`);
    }
  }
  check(!/\b(?:where|clause|conditions)\.join\s*\(/i.test(source), `${file}: assembled SQL conditions detected; keep query text static.`);
  check(!/\b(?:const|let|var)\s+(?:whereSql|sqlWhere|querySql)\s*=\s*`/i.test(source), `${file}: dynamic SQL fragment variable detected.`);
}


// Every production D1 prepared statement must explicitly bind values, including
// fixed status predicates. Static schema migrations remain plain SQL files.
for (const file of ['worker/index.mjs', 'src/lib/d1.ts']) {
  const source = await readFile(resolve(file), 'utf8');
  const calls = [...source.matchAll(/(?:env\.DB|db)\.prepare\(/g)];
  calls.forEach((call, index) => {
    const end = calls[index + 1]?.index ?? source.length;
    const statementSegment = source.slice(call.index, end);
    check(statementSegment.includes('.bind('), `${file}: a production D1 prepared statement is missing an explicit .bind(...).`);
  });
}

const worker = await readFile(resolve('worker/index.mjs'), 'utf8');
check(worker.includes('const dbFirst = (db, sql, ...values) => db.prepare(sql).bind(...values).first()'), 'Worker dbFirst must bind all values.');
check(worker.includes('const dbAll = async (db, sql, ...values) => (await db.prepare(sql).bind(...values).all()).results || []'), 'Worker dbAll must bind all values.');
check(worker.includes('const dbRun = (db, sql, ...values) => db.prepare(sql).bind(...values).run()'), 'Worker dbRun must bind all values.');
check(worker.includes('s.assigned_to=?'), 'Reviewer query must scope assignment using a bound parameter.');
check(!worker.includes('${reviewerOnly'), 'Reviewer query must not interpolate a SQL fragment.');
check(worker.includes('application_year=?)'), 'Browse filters must remain parameterized.');

if (failures.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`SQL audit passed: ${files.length} data-access files use fixed SQL strings and parameter binding.`);
}
