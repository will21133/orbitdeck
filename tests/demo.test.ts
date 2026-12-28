import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Agent, Stats } from '../src/types.ts';
test('the invented computer behaves like a real one', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_800_000_000_000 });
  Object.assign(globalThis, { location: { search: '' } });
  const { demo } = await import('../src/demo.ts');
  const d = demo();
  let s: Stats | null = null, a: Agent[] = [];
  d.on('stats', (x) => (s = x));
  d.on('agents', (x) => (a = x));
  for (let i = 0; i < 120; i++) {
    t.mock.timers.tick(1000);
    assert.ok(s!.cpu >= 0 && s!.cpu <= 100 && s!.memUsed < s!.memTotal && s!.cores.every((c) => c >= 0 && c <= 100));
    assert.ok(s!.apps.every((x) => x.cpu >= 0 && x.mem > 0));
    assert.ok(a.every((x) => x.steps.every((q) => typeof q.tool === 'string') && (!x.parent || a.some((y) => y.id === x.parent))));
  }
  // What the strip tells can be seen when one looks back
  const h = await d.history();
  const e = h.events.find((x) => x.kind === 'busy')!;
  const m = await d.moment(e.at + 60_000);
  assert.ok(m!.stats.apps.find((x) => x.name === e.app)!.cpu > 40);
  assert.ok(h.strip.every((p, i) => i === 0 || p[0] > h.strip[i - 1][0]));
});
