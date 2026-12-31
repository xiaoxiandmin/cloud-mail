import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import userLimitService, { normalizeUserLimit, resolveAccountCap, shanghaiDayRangeUtc, assertDailySendLimit, NEW_USER_DEFAULT_LIMIT } from '../src/service/user-limit-service.js';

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
		assert.deepEqual(normalizeUserLimit({}), { sendEnabled: null, accountLimit: null, sendDailyLimit: null });
		assert.deepEqual(normalizeUserLimit(null), { sendEnabled: null, accountLimit: null, sendDailyLimit: null });
	});

	it('accepts send switch and account cap values', () => {
		assert.deepEqual(normalizeUserLimit({ sendEnabled: false, accountLimit: 0, sendDailyLimit: null }),
			{ sendEnabled: false, accountLimit: 0, sendDailyLimit: null });
		assert.deepEqual(normalizeUserLimit({ sendEnabled: true, accountLimit: -1, sendDailyLimit: null }),
			{ sendEnabled: true, accountLimit: -1, sendDailyLimit: null });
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
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: null, accountLimit: null, sendDailyLimit: null });
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: false, accountLimit: 2 }));
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: false, accountLimit: 2, sendDailyLimit: null });
		assert.deepEqual(await userLimitService.get(c, 2), { sendEnabled: null, accountLimit: null, sendDailyLimit: null });
	});

	it('dirty KV data falls back to follow-global', async () => {
		const c = fakeContext();
		c.store.set('userLimit:1', 'not-json');
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: null, accountLimit: null, sendDailyLimit: null });
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: 'x', accountLimit: -9 }));
		assert.deepEqual(await userLimitService.get(c, 1), { sendEnabled: null, accountLimit: null, sendDailyLimit: null });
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


describe('sendDailyLimit', () => {
	it('normalize accepts null/-1/0/N and rejects invalid', () => {
		assert.equal(normalizeUserLimit({}).sendDailyLimit, null);
		assert.equal(normalizeUserLimit({ sendDailyLimit: -1 }).sendDailyLimit, -1);
		assert.equal(normalizeUserLimit({ sendDailyLimit: 0 }).sendDailyLimit, 0);
		assert.equal(normalizeUserLimit({ sendDailyLimit: 50 }).sendDailyLimit, 50);
		for (const bad of [{ sendDailyLimit: -2 }, { sendDailyLimit: 1.5 }, { sendDailyLimit: '10' }, { sendDailyLimit: 100001 }]) {
			assert.throws(() => normalizeUserLimit(bad));
		}
	});

	it('shanghai day range converts to UTC bounds', () => {
		// 上海 2026-12-31 11:48 = UTC 03:48，当天范围 UTC 12-30 16:00 ~ 12-31 16:00
		assert.deepEqual(shanghaiDayRangeUtc(new Date('2026-12-31T03:48:00Z')),
			{ start: '2026-12-30 16:00:00', end: '2026-12-31 16:00:00' });
		// 上海跨日瞬间：UTC 16:00 起算新一天
		assert.deepEqual(shanghaiDayRangeUtc(new Date('2026-12-31T16:00:00Z')),
			{ start: '2026-12-31 16:00:00', end: '2027-01-01 16:00:00' });
		assert.deepEqual(shanghaiDayRangeUtc(new Date('2026-12-31T15:59:59Z')),
			{ start: '2026-12-30 16:00:00', end: '2026-12-31 16:00:00' });
	});

	it('assertDailySendLimit boundary', () => {
		assertDailySendLimit(null, 9999);
		assertDailySendLimit(-1, 9999);
		assertDailySendLimit(5, 4);
		assert.throws(() => assertDailySendLimit(5, 5), (e) => e.code === 403 && /上限/.test(e.message));
		assert.throws(() => assertDailySendLimit(0, 0), (e) => e.code === 403);
	});

	it('assertSendAllowed blocks at daily limit, allows after admin raises it', async () => {
		const c = fakeContext();
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: null, accountLimit: null, sendDailyLimit: 2 }));
		userLimitService.countTodaySent = async () => 2;
		await assert.rejects(() => userLimitService.assertSendAllowed(c, 1), (e) => e.code === 403);
		// 管理员调高到 10 后可发
		c.store.set('userLimit:1', JSON.stringify({ sendEnabled: null, accountLimit: null, sendDailyLimit: 10 }));
		await userLimitService.assertSendAllowed(c, 1);
		// 未设置（已有用户）不受影响，不查计数
		c.store.delete('userLimit:1');
		userLimitService.countTodaySent = async () => { throw new Error('should not count'); };
		await userLimitService.assertSendAllowed(c, 1);
	});
});

describe('new user default limit', () => {
	it('daily 0 and mailbox cap 1 (initial mailbox only)', async () => {
		assert.deepEqual(NEW_USER_DEFAULT_LIMIT, { sendEnabled: null, accountLimit: 1, sendDailyLimit: 0 });
		const c = fakeContext();
		await userLimitService.applyNewUserDefault(c, 7);
		assert.deepEqual(await userLimitService.get(c, 7), NEW_USER_DEFAULT_LIMIT);
		// 发送被次数限制拦截
		userLimitService.countTodaySent = async () => 0;
		await assert.rejects(() => userLimitService.assertSendAllowed(c, 7),
			(e) => e.code === 403 && /上限/.test(e.message));
		// 邮箱上限 1：已有初始邮箱时不能再添加（cap 解析为 1，计数 1 >= 1）
		assert.equal(resolveAccountCap(await userLimitService.get(c, 7), 10), 1);
		// 管理员调高后可发
		c.store.set('userLimit:7', JSON.stringify({ sendEnabled: null, accountLimit: 5, sendDailyLimit: 20 }));
		await userLimitService.assertSendAllowed(c, 7);
		assert.equal(resolveAccountCap(await userLimitService.get(c, 7), 10), 5);
	});
});
