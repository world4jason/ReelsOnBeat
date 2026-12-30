/**
 * Chinese with a Latin name in it, «改用 Safari 或 Chrome 打開»: the spaces beside a name are not places to break a
 * line, only the one before «或» is. The words are drawn as written. Text with no Chinese, English for one, is left
 * alone: there the spaces are where a line may break.
 */
export const unbroken = (text: string) => (/\p{sc=Han}/u.test(text) ? text.replace(/ (?!或)/g, '\u00a0') : text);
