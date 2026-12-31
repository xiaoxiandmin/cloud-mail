import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import userLimitService, { normalizeUserLimit, resolveAccountCap } from '../src/service/user-limit-service.js';

function fakeContext(admin = 'admin@example.com') {
	const store = new Map();
	return {
		store,
		env: {
			admin,
			kv: {
				get: async (key) => store.get(key) ?? null,
				put: async (key, value) => store.set(key, value),
				delete: async (key) => store.delete(key),
			},
		},
	};
}

describe('normalizeUserLimit', () => {
	it('defaults to follow-global', () => {
		assert.deepEqual(normalizeUserLimit({}), { sendEnabled: null, accountLimit: null });
		assert.deepEqual(normalizeUserLimit(null), { sendEnabled: null, accountLimit: null });
	});

	it('accepts send switch and account cap values', () => {
		assert.deepEqual(normalizeUserLimit({ sendEnabled: false, accountLimit: 0 }),
			{ sendEnabled: false, accountLimit: 0 });
		assert.deepEqual(normalizeUserLimit({ sendEnabled: true, accountLimit: -1 }),
			{ sendEnabled: true, accountLimit: -1 });
		assert.equal(normalizeUserLimit({ accountLimit: 25 }).accountLimit, 25);
	});

	it('rejects invalid values', () => {
		for (const bad of [
			{ sendEnabled: 'yes' }, { sendEnabled: 0 },
			{ accountLimit: -2 }, { accountLimit: 1.5 },
			{ accountLimit: '10' }, { accountLimit: 100001 },
		]) {
			assert.throws(() => normalizeUserLimit(bad));
		}
	});
});

describe('resolveAccountCap', () => {
	it('unset follows role cap', () => {
		assert.equal(resolveAccountCap({ accountLimit: null }, 10), 10);
		assert.equal(resolveAccountCap({ accountLimit: null }, 0), null);
		assert.equal(resolveAccountCap(null, null), null);
	});

	it('per-user value overrides role cap', () => {
		assert.equal(resolveAccountCap({ accountLimit: -1 }, 10), null);
		assert.equal(resolveAccountCap({ accountLimit: 0 }, 10), 0);
		assert.equal(resolveAccountCap({ accountLimit: 3 }, 10), 3);
		assert.equal(resolveAccountCap({ accountLimit: 30 }, 10), 30);
	});
});

describe('userLimitService', () => {
	it('get defaults to follow-global and isolates users', async () => {
		const c = fakeContext();
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: null, accountLimit: null });
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: false, accountLimit: 2 }));
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: false, accountLimit: 2 });
		assert.deepEqual(await userLimitService.get(c, 2), { sendEnabled: null, accountLimit: null });
	});

	it('dirty KV data falls back to follow-global', async () => {
		const c = fakeContext();
		c.store.set('userLimit:1', 'not-json');
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: null, accountLimit: null });
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: 'x', accountLimit: -9 }));
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: null, accountLimit: null });
	});

	it('assertSendAllowed blocks only explicit deny', async () => {
		const c = fakeContext();
		await userLimitService.assertSendAllowed(c, 1);
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: true, accountLimit: null }));
		await userLimitService.assertSendAllowed(c, 1);
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: false, accountLimit: null }));
		await assert.rejects(() => userLimitService.assertSendAllowed(c, 1));
	});

	it('set rejects non-admin before touching KV', async () => {
		const c = fakeContext();
		await assert.rejects(
			() => userLimitService.set(c, { email: 'user@example.com' }, { userId: 1, sendEnabled: false }),
			(error) => error.code === 403
		);
		assert.equal(c.store.size, 0);
	});
});
