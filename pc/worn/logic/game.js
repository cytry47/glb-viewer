// The kit wants a game; this page has no rules, so this is the smallest one.
import { defineLogic } from '@pupkins/create/logic';
export default defineLogic({ id: 'worn-view', version: 1, seats: 1, tickHz: 60, input: { bits: 1, cpu: 1 },
  setup() { return { tick: 0 }; }, step(s) { s.tick += 1; }, result() { return null; }, bot() { return 0; } });
