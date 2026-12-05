// Fault injection stays entirely in the test fixture; production has no test switches.
import { writeFileSync } from 'node:fs';
import { getHeapStatistics } from 'node:v8';
if (/[/\\]parser-worker\.(?:ts|js)$/.test(process.argv[1] ?? '')) {
  if (process.env.RESUME_LENS_TEST_HEAP_RECORD) writeFileSync(process.env.RESUME_LENS_TEST_HEAP_RECORD, JSON.stringify({ heap: getHeapStatistics().heap_size_limit, pid: process.pid }));
  if (process.env.RESUME_LENS_TEST_FAULT === 'hang') { for (;;) {} }
  if (process.env.RESUME_LENS_TEST_FAULT === 'heap') {
    const retained = [];
    for (;;) retained.push(new Array(1_000_000).fill(1));
  }
  // Exercise accidental third-party diagnostics without exposing real document data.
  console.log('SYNTHETIC_WORKER_DIAGNOSTIC');
  console.error('SYNTHETIC_WORKER_DIAGNOSTIC');
}
