import BizError from '../error/biz-error.js';

// 每用户个性化壁纸设置，存 KV：wallpaper:<userId>
//   -> {"urlPc":"...","urlMobile":"...","opacity":30}
// PC 端与手机端分别设置，某一端为空时该端默认空白，不拿另一端顶替；
// 透明度两端共用。旧数据只有 {"url":"..."}，视为 PC 端壁纸，避免已设壁纸丢失。
// 返回值同时带 url（= urlPc）兼容旧前端。不改 D1 表结构。
const KEY_PREFIX = 'wallpaper:';
const MAX_URL_LENGTH = 2048;
export const WALLPAPER_DEFAULT_OPACITY = 30;

function normalizeUrl(raw) {
	const url = typeof raw === 'string' ? raw.trim() : '';
	if (!url) return '';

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

	return url;
}

export function normalizeWallpaper(input) {
	// 旧字段 url 视为 PC 端；新字段优先。
	const urlPc = normalizeUrl(input?.urlPc ?? input?.url);
	const urlMobile = normalizeUrl(input?.urlMobile);

	let opacity = Number(input?.opacity);
	if (!Number.isFinite(opacity)) {
		opacity = WALLPAPER_DEFAULT_OPACITY;
	}
	opacity = Math.min(100, Math.max(0, Math.round(opacity)));

	return { url: urlPc, urlPc, urlMobile, opacity };
}

const EMPTY = () => ({ url: '', urlPc: '', urlMobile: '', opacity: WALLPAPER_DEFAULT_OPACITY });

const wallpaperService = {

	async get(c, userId) {
		const raw = await c.env.kv.get(KEY_PREFIX + userId);
		if (!raw) return EMPTY();
		try {
			return normalizeWallpaper(JSON.parse(raw));
		} catch {
			return EMPTY();
		}
	},

	async set(c, userId, params) {
		const value = normalizeWallpaper(params);
		if (!value.urlPc && !value.urlMobile) {
			await c.env.kv.delete(KEY_PREFIX + userId);
			return EMPTY();
		}
		await c.env.kv.put(KEY_PREFIX + userId, JSON.stringify(value));
		return value;
	}
};

export default wallpaperService;
