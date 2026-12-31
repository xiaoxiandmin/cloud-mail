import BizError from '../error/biz-error.js';

// orm/i18n 含无扩展名导入，静态引入会让 node --test 无法加载本模块做单元测试，
// 故在方法内动态导入（打包器同样能处理）。
async function loadDeps() {
	const [{ default: orm }, { default: user }, { eq }] = await Promise.all([
		import('../entity/orm.js'),
		import('../entity/user.js'),
		import('drizzle-orm'),
	]);
	return { orm, user, eq };
}

// 管理员按用户设置的发送/邮箱上限，存 KV：userLimit:<userId>
//   { "sendEnabled": true|false|null, "accountLimit": -1|0..N|null }
// null = 未设置，跟随全局开关与角色设置；accountLimit -1 = 无限制（覆盖角色上限），
// 0 = 不能再添加邮箱，N = 该用户邮箱总数上限。全局总开关（邮件发送/添加邮箱）
// 仍然优先：全局关闭时，单独给用户放行也不能发送/添加。
const KEY_PREFIX = 'userLimit:';
const MAX_ACCOUNT_LIMIT = 100000;

export function normalizeUserLimit(input) {
	const sendEnabled = input?.sendEnabled ?? null;
	if (sendEnabled !== null && typeof sendEnabled !== 'boolean') {
		throw new BizError('用户限制参数不合法 / Invalid user limit parameters', 400);
	}

	let accountLimit = input?.accountLimit ?? null;
	if (accountLimit !== null) {
		if (typeof accountLimit !== 'number' || !Number.isInteger(accountLimit)
			|| accountLimit < -1 || accountLimit > MAX_ACCOUNT_LIMIT) {
			throw new BizError('用户限制参数不合法 / Invalid user limit parameters', 400);
		}
	}

	return { sendEnabled, accountLimit };
}

// 解析最终邮箱上限：返回 null 表示无上限（无限制或角色未设上限），
// 返回数字表示总数上限。roleAccountCount 沿用角色语义：>0 为上限，其余无限制。
export function resolveAccountCap(limit, roleAccountCount) {
	if (limit?.accountLimit === -1) return null;
	if (typeof limit?.accountLimit === 'number') return limit.accountLimit;
	return roleAccountCount > 0 ? roleAccountCount : null;
}

const userLimitService = {

	async get(c, userId) {
		const raw = await c.env.kv.get(KEY_PREFIX + userId);
		if (!raw) return { sendEnabled: null, accountLimit: null };
		try {
			return normalizeUserLimit(JSON.parse(raw));
		} catch {
			return { sendEnabled: null, accountLimit: null };
		}
	},

	async getMany(c, userIds) {
		const entries = await Promise.all(userIds.map(async (userId) => [userId, await this.get(c, userId)]));
		return Object.fromEntries(entries);
	},

	// 仅管理员（env.admin 本人）可设置；currentUser 为 JWT 中的当前用户。
	async set(c, currentUser, params) {
		if (!currentUser || currentUser.email !== c.env.admin) {
			throw new BizError('没有操作权限 / You do not have permission to perform this action.', 403);
		}
		const { orm, user, eq } = await loadDeps();
		const userId = Number(params?.userId);
		if (!Number.isInteger(userId) || userId <= 0) {
			throw new BizError('用户限制参数不合法 / Invalid user limit parameters', 400);
		}
		const target = await orm(c).select({ userId: user.userId }).from(user)
			.where(eq(user.userId, userId)).get();
		if (!target) {
			throw new BizError('输入的邮箱不存在 / Email does not exist', 404);
		}
		const value = normalizeUserLimit(params);
		if (value.sendEnabled === null && value.accountLimit === null) {
			await c.env.kv.delete(KEY_PREFIX + userId);
		} else {
			await c.env.kv.put(KEY_PREFIX + userId, JSON.stringify(value));
		}
		return { userId, ...value };
	},

	async assertSendAllowed(c, userId) {
		const limit = await this.get(c, userId);
		if (limit.sendEnabled === false) {
			throw new BizError('管理员已关闭你的邮件发送权限 / The administrator has disabled sending for your account', 403);
		}
	}
};

export default userLimitService;
