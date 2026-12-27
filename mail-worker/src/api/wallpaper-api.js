import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import wallpaperService from '../service/wallpaper-service';

// 个人壁纸设置：所有登录用户可用（不在 security 的 requirePerms 列表中），
// 只读写当前登录用户自己的设置，不接受任何 userId 参数。
app.get('/my/wallpaper', async (c) => {
	const data = await wallpaperService.get(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/my/wallpaper', async (c) => {
	const data = await wallpaperService.set(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok(data));
});
