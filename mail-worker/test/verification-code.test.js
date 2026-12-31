import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractVerificationCode, mailVerificationCode } from '../../mail-vue/src/utils/verification-code.js';

describe('extractVerificationCode', () => {
	it('extracts Chinese formats', () => {
		assert.equal(extractVerificationCode('您的验证码是 123456，请勿泄露'), '123456');
		assert.equal(extractVerificationCode('【某平台】验证码：882910，5分钟内有效'), '882910');
		assert.equal(extractVerificationCode('动态码 4571 用于登录确认'), '4571');
		assert.equal(extractVerificationCode('654321 是您的验证码'), '654321');
		assert.equal(extractVerificationCode('校验码为 AB12CD，请及时输入'), 'AB12CD');
	});

	it('extracts English formats', () => {
		assert.equal(extractVerificationCode('Your verification code is 739201.'), '739201');
		assert.equal(extractVerificationCode('Security code: X9K2P7'), 'X9K2P7');
		assert.equal(extractVerificationCode('482910 is your verification code'), '482910');
		assert.equal(extractVerificationCode('Your one-time password is 556677'), '556677');
	});

	it('strips html before extracting', () => {
		assert.equal(extractVerificationCode('<p>验证码</p><p><b>102938</b></p>'), '102938');
	});

	it('does not misread dates, amounts, order numbers or years', () => {
		assert.equal(extractVerificationCode('订单 202612310001 已发货，金额 1299 元'), '');
		assert.equal(extractVerificationCode('会议时间 2026年12月31日 11:25'), '');
		assert.equal(extractVerificationCode('验证码将在 2026 年更新'), '');
		assert.equal(extractVerificationCode('Your code is valid for 10 minutes'), '');
		assert.equal(extractVerificationCode('支付成功 ¥123456'), '');
		assert.equal(extractVerificationCode(''), '');
		assert.equal(extractVerificationCode(null), '');
	});
});

describe('mailVerificationCode', () => {
	it('prefers stored AI code', () => {
		assert.equal(mailVerificationCode({ code: '998877', subject: '验证码 111111' }), '998877');
	});

	it('falls back to subject/summary/text', () => {
		assert.equal(mailVerificationCode({ code: '', subject: '登录验证码 246810' }), '246810');
		assert.equal(mailVerificationCode({ summary: 'Your verification code is 135790' }), '135790');
		assert.equal(mailVerificationCode({ text: '确认码：97531' }), '97531');
		assert.equal(mailVerificationCode({ subject: '周报' }), '');
		assert.equal(mailVerificationCode(null), '');
	});
});
