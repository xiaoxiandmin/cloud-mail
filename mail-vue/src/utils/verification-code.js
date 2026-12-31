// 验证码快捷复制：优先用后端 AI 识别已存的 email.code，
// 没有时（AI 未开启/旧邮件）用保守正则从标题/摘要/正文兜底提取。
// 只认关键词附近的 4-8 位数字或字母数字混合码，避免误认日期、金额、订单号。

const KEYWORD = '(?:验证码|校验码|确认码|动态码|安全码|一次性(?:密码|代码)|verification\\s*code|security\\s*code|confirmation\\s*code|one[- ]?time\\s*(?:password|code|passcode)|passcode|otp|code\\s+is|your\\s+code)';
const CODE = '([A-Za-z0-9]{4,8})';
const SEP = '(?:\\s+is)?[\\s:：是为\\-—]*';

// 关键词在前：您的验证码是 123456 / Your verification code is AB12CD
const AFTER_RE = new RegExp(`${KEYWORD}${SEP}(?<![0-9A-Za-z])${CODE}(?![0-9A-Za-z])`, 'i');
// 关键词在后：123456 是您的验证码 / 123456 is your verification code
const BEFORE_RE = new RegExp(`(?<![0-9A-Za-z])${CODE}(?![0-9A-Za-z])\\s*(?:is\\s+(?:your|the)\\s+|是(?:您|你)?的?|为)${SEP}${KEYWORD}`, 'i');

function isPlausibleCode(code) {
	if (!code) return false;
	// 纯字母多半是英文单词（如 code is valid），不认。
	if (!/[0-9]/.test(code)) return false;
	// 4 位纯数字落在年份区间时多半是年份，不认。
	if (/^(?:19|20)\d{2}$/.test(code)) return false;
	return true;
}

export function stripHtml(html) {
	return String(html || '')
		.replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<script[\s\S]*?<\/script>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/\s+/g, ' ');
}

export function extractVerificationCode(text) {
	const plain = stripHtml(text).slice(0, 8000);
	if (!plain) return '';
	for (const re of [AFTER_RE, BEFORE_RE]) {
		const match = plain.match(re);
		if (match && isPlausibleCode(match[1])) {
			return match[1];
		}
	}
	return '';
}

// 邮件对象 -> 可复制验证码：AI 字段优先，正则兜底。不要把结果写入日志。
export function mailVerificationCode(mail) {
	if (!mail) return '';
	if (typeof mail.code === 'string' && mail.code.trim()) return mail.code.trim();
	return extractVerificationCode([mail.subject, mail.summary, mail.text, mail.content].filter(Boolean).join(' '));
}
