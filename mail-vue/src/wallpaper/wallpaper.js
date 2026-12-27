import {getWallpaper} from '@/request/wallpaper.js';

// 每用户个性化壁纸：登录后从账号设置加载，应用到整个界面；
// 默认空白（无链接）时不加任何 class，界面与原版一致。

export const WALLPAPER_DEFAULT_OPACITY = 30;

export function isValidWallpaperUrl(url) {
    if (typeof url !== 'string') return false;
    const value = url.trim();
    if (!value || value.length > 2048) return false;
    if (/[\s"'\\<>\u0000-\u001f\u007f]/.test(value)) return false;
    try {
        const parsed = new URL(value);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
            && !parsed.username && !parsed.password;
    } catch {
        return false;
    }
}

export function normalizeOpacity(opacity) {
    const value = Number(opacity);
    if (!Number.isFinite(value)) return WALLPAPER_DEFAULT_OPACITY;
    return Math.min(100, Math.max(0, Math.round(value)));
}

export function applyWallpaper(setting) {
    const url = typeof setting?.url === 'string' ? setting.url.trim() : '';
    if (!isValidWallpaperUrl(url)) {
        clearWallpaper();
        return false;
    }
    const opacity = normalizeOpacity(setting?.opacity) / 100;
    const root = document.documentElement;
    // JSON.stringify 包裹，避免链接内容逃逸出 url(...)。
    root.style.setProperty('--wp-image', `url(${JSON.stringify(url)})`);
    root.style.setProperty('--wp-opacity', String(opacity));
    // 弹窗/下拉/输入框比主面板稍不透明，保证可读性。
    root.style.setProperty('--wp-overlay-opacity', String(Math.min(1, opacity + 0.35)));
    root.style.setProperty('--wp-input-opacity', String(Math.min(1, opacity + 0.2)));
    // 侧边栏是深色底，保底不透明度避免白字看不清。
    root.style.setProperty('--wp-aside-opacity', String(Math.max(0.45, opacity)));
    root.classList.add('has-wallpaper');
    return true;
}

export function clearWallpaper() {
    const root = document.documentElement;
    root.classList.remove('has-wallpaper');
    for (const name of ['--wp-image', '--wp-opacity', '--wp-overlay-opacity', '--wp-input-opacity', '--wp-aside-opacity']) {
        root.style.removeProperty(name);
    }
}

export async function loadWallpaper() {
    try {
        const setting = await getWallpaper();
        applyWallpaper(setting);
        return setting;
    } catch (e) {
        // 加载失败不影响正常使用，退回默认空白界面。
        clearWallpaper();
        return {url: '', opacity: WALLPAPER_DEFAULT_OPACITY};
    }
}

// 退出登录回到登录页时移除壁纸，避免下一个账号串用上一个账号的壁纸。
export function initWallpaperGuard(router) {
    router.beforeEach((to) => {
        if (to.path === '/login') {
            clearWallpaper();
        }
    });
}
