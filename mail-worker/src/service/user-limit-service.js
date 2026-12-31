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
//   { "sendEnabled": true|false|null, "accountLimit": -1|0..N|null,
//     "sendDailyLimit": -1|0..N|null }
// null = 未设置，跟随全局开关与角色设置；accountLimit -1 = 无限制（覆盖角色上限），
// 0 = 不能再添加邮箱，N = 该用户邮箱总数上限。sendDailyLimit null/-1 = 每日不限制，
// 0 = 当天不能发送，N = 每日最多发送 N 封（按 Asia/Shanghai 日期、一封多收件人计 1 封）。
// 全局总开关（邮件发送/添加邮箱）仍然优先：全局关闭时，单独给用户放行也不能发送/添加。
const KEY_PREFIX = 'userLimit:';
const MAX_ACCOUNT_LIMIT = 100000;
const MAX_SEND_DAILY_LIMIT = 100000;
export const DEFAULT_USER_LIMIT = { sendEnabled: null, accountLimit: null, sendDailyLimit: null };
// 新用户默认策略：每日发送 0 封、邮箱总数上限 1（即初始邮箱，不能再添加），
// 管理员之后可在后台调高。仅新注册/新建用户套用，已有用户不受影响。
export const NEW_USER_DEFAULT_LIMIT = { sendEnabled: null, accountLimit: 1, sendDailyLimit: 0 };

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

	let sendDailyLimit = input?.sendDailyLimit ?? null;
	if (sendDailyLimit !== null) {
		if (typeof sendDailyLimit !== 'number' || !Number.isInteger(sendDailyLimit)
			|| sendDailyLimit < -1 || sendDailyLimit > MAX_SEND_DAILY_LIMIT) {
			throw new BizError('用户限制参数不合法 / Invalid user limit parameters', 400);
		}
	}

	return { sendEnabled, accountLimit, sendDailyLimit };
}

// Asia/Shanghai 当天对应的 UTC 时间范围（email.create_time 为 UTC 文本）。
// 中国无夏令时，固定 UTC+8 即可。
export function shanghaiDayRangeUtc(now = new Date()) {
	const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000);
	const startUtcMs = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate())
		- 8 * 60 * 60 * 1000;
	const fmt = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
	return { start: fmt(startUtcMs), end: fmt(startUtcMs + 24 * 60 * 60 * 1000) };
}

// 纯校验：limit 为 sendDailyLimit，todayCount 为今日已成功发送封数。
export function assertDailySendLimit(limit, todayCount) {
	if (limit === null || limit === undefined || limit === -1) return;
	if (todayCount >= limit) {
		throw new BizError(`今日发送已达上限（每日最多 ${limit} 封），请明天再试 / Daily send limit reached (${limit} per day)`, 403);
	}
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
		if (!raw) return { ...DEFAULT_USER_LIMIT };
		try {
			return normalizeUserLimit(JSON.parse(raw));
		} catch {
			return { ...DEFAULT_USER_LIMIT };
		}
	},

	// 新用户建号成功后写入默认限制（初始邮箱 1 个，故 accountLimit=1）。
	async applyNewUserDefault(c, userId) {
		await c.env.kv.put(KEY_PREFIX + userId, JSON.stringify(NEW_USER_DEFAULT_LIMIT));
		return { ...NEW_USER_DEFAULT_LIMIT };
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
		if (value.sendEnabled === null && value.accountLimit === null && value.sendDailyLimit === null) {
			await c.env.kv.delete(KEY_PREFIX + userId);
		} else {
			await c.env.kv.put(KEY_PREFIX + userId, JSON.stringify(value));
		}
		return { userId, ...value };
	},

	// 今日（Asia/Shanghai）已成功发送封数：查 D1 已发送记录，避免 KV 计数竞态。
	// 一次发送无论多少收件人只落一条发送记录，故按记录数计封数；
	// 已删除的发送记录同样计入，删邮件不能刷回额度。
	async countTodaySent(c, userId, now = new Date()) {
		const counts = await this.todaySentCounts(c, [userId], now);
		return counts[userId] || 0;
	},

	async todaySentCounts(c, userIds, now = new Date()) {
		if (!userIds.length) return {};
		const [{ default: orm }, { default: email }, { and, count, eq, gte, inArray, lt }] = await Promise.all([
			import('../entity/orm.js'),
			import('../entity/email.js'),
			import('drizzle-orm'),
		]);
		const { start, end } = shanghaiDayRangeUtc(now);
		const rows = await orm(c).select({ userId: email.userId, count: count() }).from(email)
			.where(and(
				inArray(email.userId, userIds),
				eq(email.type, 1), // emailConst.type.SEND
				gte(email.createTime, start),
				lt(email.createTime, end),
			))
			.groupBy(email.userId);
		return Object.fromEntries(rows.map(row => [row.userId, row.count]));
	},

	// 发送前校验：管理员显式禁止、或每日封数达上限时拦截。
	// 管理员本人未设置 sendDailyLimit 时不受限，显式设置则同样生效。
	async assertSendAllowed(c, userId) {
		const limit = await this.get(c, userId);
		if (limit.sendEnabled === false) {
			throw new BizError('管理员已关闭你的邮件发送权限 / The administrator has disabled sending for your account', 403);
		}
		if (typeof limit.sendDailyLimit === 'number' && limit.sendDailyLimit >= 0) {
			const todayCount = await this.countTodaySent(c, userId);
			assertDailySendLimit(limit.sendDailyLimit, todayCount);
		}
	}
};

export default userLimitService;
