import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import wallpaperService, { normalizeWallpaper } from '../src/service/wallpaper-service.js';

function fakeContext() {
	const store = new Map();
	return {
		store,
		env: {
			kv: {
				get: async (key) => store.get(key) ?? null,
				put: async (key, value) => store.set(key, value),
				delete: async (key) => store.delete(key),
			},
		},
	};
}

describe('normalizeWallpaper', () => {
	it('defaults to blank with 30% opacity', () => {
		assert.deepEqual(normalizeWallpaper({}), { url: '', urlPc: '', urlMobile: '', opacity: 30 });
		assert.deepEqual(normalizeWallpaper(null), { url: '', urlPc: '', urlMobile: '', opacity: 30 });
	});

	it('accepts http/https image urls and clamps opacity', () => {
		assert.deepEqual(
			normalizeWallpaper({ url: ' https://img.example.com/a.jpg?x=1 ', opacity: 150 }),
			{ url: 'https://img.example.com/a.jpg?x=1', urlPc: 'https://img.example.com/a.jpg?x=1', urlMobile: '', opacity: 100 }
		);
		assert.equal(normalizeWallpaper({ url: 'http://a.com/b.png', opacity: -5 }).opacity, 0);
		assert.equal(normalizeWallpaper({ url: 'http://a.com/b.png', opacity: 'x' }).opacity, 30);
	});

	it('rejects non-http schemes and injection attempts', () => {
		for (const url of [
			'javascript:alert(1)',
			'data:image/png;base64,AAAA',
			'//example.com/a.jpg',
			'https://example.com/a.jpg");}body{display:none',
			"https://example.com/a'.jpg",
			'https://example.com/a b.jpg',
			'https://user:pass@example.com/a.jpg',
			'not a url',
		]) {
			assert.throws(() => normalizeWallpaper({ url }), undefined, url);
		}
	});

	it('rejects overlong urls', () => {
		assert.throws(() => normalizeWallpaper({ url: 'https://example.com/' + 'a'.repeat(2100) }));
	});
});

describe('wallpaperService', () => {
	it('stores per user and clears back to default', async () => {
		const c = fakeContext();
		assert.deepEqual(await wallpaperService.get(c, 1), { url: '', urlPc: '', urlMobile: '', opacity: 30 });

		await wallpaperService.set(c, 1, { urlPc: 'https://img.example.com/pc.jpg', urlMobile: 'https://img.example.com/m.jpg', opacity: 25 });
		assert.deepEqual(await wallpaperService.get(c, 1),
			{ url: 'https://img.example.com/pc.jpg', urlPc: 'https://img.example.com/pc.jpg', urlMobile: 'https://img.example.com/m.jpg', opacity: 25 });
		// 其他用户互不影响
		assert.deepEqual(await wallpaperService.get(c, 2), { url: '', urlPc: '', urlMobile: '', opacity: 30 });

		await wallpaperService.set(c, 1, { url: '', opacity: 25 });
		assert.deepEqual(await wallpaperService.get(c, 1), { url: '', urlPc: '', urlMobile: '', opacity: 30 });
		assert.equal(c.store.size, 0);
	});

	it('falls back to default on corrupted stored value', async () => {
		const c = fakeContext();
		c.store.set('wallpaper:1', 'not-json');
		assert.deepEqual(await wallpaperService.get(c, 1), { url: '', urlPc: '', urlMobile: '', opacity: 30 });
	});

	it('legacy url is treated as PC wallpaper', async () => {
		const c = fakeContext();
		c.store.set('wallpaper:1', JSON.stringify({ url: 'https://img.example.com/old.jpg', opacity: 40 }));
		assert.deepEqual(await wallpaperService.get(c, 1),
			{ url: 'https://img.example.com/old.jpg', urlPc: 'https://img.example.com/old.jpg', urlMobile: '', opacity: 40 });
	});

	it('mobile-only wallpaper is stored and PC stays blank', async () => {
		const c = fakeContext();
		await wallpaperService.set(c, 1, { urlMobile: 'https://img.example.com/m.jpg', opacity: 20 });
		assert.deepEqual(await wallpaperService.get(c, 1),
			{ url: '', urlPc: '', urlMobile: 'https://img.example.com/m.jpg', opacity: 20 });
		assert.equal(c.store.size, 1);
	});

	it('rejects invalid mobile url', () => {
		assert.throws(() => normalizeWallpaper({ urlMobile: 'javascript:alert(1)' }));
	});
});
