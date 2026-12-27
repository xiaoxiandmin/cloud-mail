import BizError from '../error/biz-error.js';

// 每用户个性化壁纸设置，存 KV：wallpaper:<userId> -> {"url":"...","opacity":30}
// 不改 D1 表结构；未设置（无 key）即默认空白界面。
const KEY_PREFIX = 'wallpaper:';
const MAX_URL_LENGTH = 2048;
export const WALLPAPER_DEFAULT_OPACITY = 30;

export function normalizeWallpaper(input) {
	const url = typeof input?.url === 'string' ? input.url.trim() : '';

	let opacity = Number(input?.opacity);
	if (!Number.isFinite(opacity)) {
		opacity = WALLPAPER_DEFAULT_OPACITY;
	}
	opacity = Math.min(100, Math.max(0, Math.round(opacity)));

	if (!url) {
		return { url: '', opacity };
	}

	if (url.length > MAX_URL_LENGTH) {
		throw new BizError('壁纸链接过长 / Wallpaper URL is too long');
	}

	// 拒绝空白、引号、反斜杠与尖括号，避免 CSS/HTML 注入；前端另以 JSON.stringify 包裹 url()。
	if (/[\s"'\\<>\u0000-\u001f\u007f]/.test(url)) {
		throw new BizError('壁纸链接不合法 / Invalid wallpaper URL');
	}

	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		throw new BizError('壁纸链接不合法 / Invalid wallpaper URL');
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new BizError('壁纸链接只支持 http/https / Wallpaper URL must start with http:// or https://');
	}

	if (parsed.username || parsed.password) {
		throw new BizError('壁纸链接不合法 / Invalid wallpaper URL');
	}

	return { url, opacity };
}

const wallpaperService = {

	async get(c, userId) {
		const raw = await c.env.kv.get(KEY_PREFIX + userId);
		if (!raw) {
			return { url: '', opacity: WALLPAPER_DEFAULT_OPACITY };
		}
		try {
			return normalizeWallpaper(JSON.parse(raw));
		} catch {
			return { url: '', opacity: WALLPAPER_DEFAULT_OPACITY };
		}
	},

	async set(c, userId, params) {
		const value = normalizeWallpaper(params);
		if (!value.url) {
			await c.env.kv.delete(KEY_PREFIX + userId);
		} else {
			await c.env.kv.put(KEY_PREFIX + userId, JSON.stringify(value));
		}
		return value;
	}
};

export default wallpaperService;
