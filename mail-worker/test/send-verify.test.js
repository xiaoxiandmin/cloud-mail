import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldRequireSendTurnstile, verifySendTurnstile } from '../src/service/send-verify.js';

const configured = { siteKey: 'site', secretKey: 'secret' };

describe('send Turnstile verification', () => {
	it('not configured: never required, tokenless send passes', async () => {
		assert.equal(shouldRequireSendTurnstile({ isAdmin: false, siteKey: '', secretKey: '' }), false);
		assert.equal(shouldRequireSendTurnstile({ isAdmin: false, siteKey: 'site', secretKey: '' }), false);
		let called = false;
		const result = await verifySendTurnstile({}, {
			isAdmin: false, token: undefined, siteKey: null, secretKey: null,
			verifyFn: async () => { called = true; },
		});
		assert.equal(result, false);
		assert.equal(called, false);
	});

	it('admin exempt even when configured', async () => {
		assert.equal(shouldRequireSendTurnstile({ isAdmin: true, ...configured }), false);
		const result = await verifySendTurnstile({}, {
			isAdmin: true, token: undefined, ...configured,
			verifyFn: async () => { throw new Error('should not verify admin'); },
		});
		assert.equal(result, false);
	});

	it('configured normal user without token is blocked', async () => {
		assert.equal(shouldRequireSendTurnstile({ isAdmin: false, ...configured }), true);
		await assert.rejects(
			() => verifySendTurnstile({}, { isAdmin: false, token: '', ...configured, verifyFn: async () => {} }),
			(e) => e.code === 400
		);
		await assert.rejects(
			() => verifySendTurnstile({}, { isAdmin: false, token: undefined, ...configured, verifyFn: async () => {} }),
			(e) => e.code === 400
		);
	});

	it('configured normal user token goes through verifier', async () => {
		const seen = [];
		const result = await verifySendTurnstile({ id: 'ctx' }, {
			isAdmin: false, token: 'tok', ...configured,
			verifyFn: async (c, token) => { seen.push([c.id, token]); },
		});
		assert.equal(result, true);
		assert.deepEqual(seen, [['ctx', 'tok']]);

		// 校验失败（mock 抛错）向上传播，拦截发送
		await assert.rejects(
			() => verifySendTurnstile({}, {
				isAdmin: false, token: 'bad', ...configured,
				verifyFn: async () => { throw new Error('bot verify fail'); },
			}),
			/bot verify fail/
		);
	});
});
