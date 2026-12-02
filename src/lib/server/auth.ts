import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { db } from './db';

export const SESSION_COOKIE = 'session';
const SESSION_DAYS = 365;
const INVITE_DAYS = 14;

export type User = { id: number; name: string; email: string; is_admin: number };

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

export function hashPassword(password: string): string {
	const salt = randomBytes(16).toString('hex');
	const hash = scryptSync(password, salt, 64).toString('hex');
	return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
	const [salt, hash] = stored.split(':');
	const expected = Buffer.from(hash, 'hex');
	const actual = scryptSync(password, salt, 64);
	return timingSafeEqual(expected, actual);
}

export function login(email: string, password: string): User | null {
	const row = db
		.prepare('SELECT id, name, email, is_admin, password_hash FROM users WHERE email = ?')
		.get(email) as (User & { password_hash: string | null }) | undefined;
	if (!row?.password_hash || !verifyPassword(password, row.password_hash)) return null;
	return { id: row.id, name: row.name, email: row.email, is_admin: row.is_admin };
}

export function createSession(userId: number, cookies: Cookies) {
	const token = newToken();
	const expires = Date.now() + SESSION_DAYS * 86400_000;
	db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
		sha256(token),
		userId,
		expires
	);
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		expires: new Date(expires)
	});
}

export function userFromSession(token: string | undefined): User | null {
	if (!token) return null;
	const row = db
		.prepare(
			`SELECT u.id, u.name, u.email, u.is_admin FROM sessions s
			 JOIN users u ON u.id = s.user_id
			 WHERE s.token_hash = ? AND s.expires_at > ?`
		)
		.get(sha256(token), Date.now()) as User | undefined;
	return row ?? null;
}

export function destroySession(cookies: Cookies) {
	const token = cookies.get(SESSION_COOKIE);
	if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

/** Creates a fresh invite (or password reset) token for a user. Returns the raw token. */
export function createInvite(userId: number): string {
	const token = newToken();
	db.prepare('UPDATE users SET invite_token_hash = ?, invite_expires_at = ? WHERE id = ?').run(
		sha256(token),
		Date.now() + INVITE_DAYS * 86400_000,
		userId
	);
	return token;
}

export function userFromInvite(token: string): User | null {
	const row = db
		.prepare(
			`SELECT id, name, email, is_admin FROM users
			 WHERE invite_token_hash = ? AND invite_expires_at > ?`
		)
		.get(sha256(token), Date.now()) as User | undefined;
	return row ?? null;
}

export function acceptInvite(userId: number, password: string) {
	db.prepare(
		'UPDATE users SET password_hash = ?, invite_token_hash = NULL, invite_expires_at = NULL WHERE id = ?'
	).run(hashPassword(password), userId);
	db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function userCount(): number {
	return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

export const MIN_PASSWORD_LENGTH = 8;
