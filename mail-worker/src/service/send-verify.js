import BizError from '../error/biz-error.js';

// 发件人机验证（Turnstile）决策逻辑，独立成文件便于单元测试（依赖注入校验函数）。
// 规则：
// - 未配置 Turnstile（siteKey/secretKey 任一为空）时不拦截，保持现状；
// - 管理员本人豁免，避免把管理员锁在门外、保留其 API 可用性；
// - 普通用户在已配置时必须带有效 token，网页与 API 发信一致。
export function shouldRequireSendTurnstile({ isAdmin, siteKey, secretKey }) {
	if (isAdmin) return false;
	return Boolean(siteKey && secretKey);
}

export async function verifySendTurnstile(c, { isAdmin, token, siteKey, secretKey, verifyFn }) {
	if (!shouldRequireSendTurnstile({ isAdmin, siteKey, secretKey })) {
		return false;
	}
	if (!token || typeof token !== 'string') {
		throw new BizError('发送前请先完成人机验证 / Please complete the human verification before sending', 400);
	}
	await verifyFn(c, token);
	return true;
}
