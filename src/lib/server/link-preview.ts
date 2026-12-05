import { lookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import zlib from 'node:zlib';

export type LinkPreview = { title: string | null; price_cents: number | null };

const MAX_BYTES = 3_000_000; // Amazon product pages are 1-2 MB
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 8000;

// The server fetches URLs that users typed in, so it must never reach into the local network
// (other containers, the router, ...). Checked on every connect, so redirects and DNS tricks are covered.
const blocked = new BlockList();
for (const [net, prefix] of [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10],
	['127.0.0.0', 8],
	['169.254.0.0', 16],
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['224.0.0.0', 3]
] as const) {
	blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
	['::', 128],
	['::1', 128],
	['64:ff9b::', 96],
	['fc00::', 7],
	['fe80::', 10],
	['ff00::', 8]
] as const) {
	blocked.addSubnet(net, prefix, 'ipv6');
}

// Only for the smoke test, which serves its sample pages from localhost.
const allowPrivate = process.env.LINK_PREVIEW_ALLOW_PRIVATE === '1';

function isBlocked(address: string): boolean {
	if (allowPrivate) return false;
	const family = isIP(address);
	// IPv4-mapped IPv6 addresses (::ffff:10.0.0.1) are checked against the IPv4 rules too
	return family === 0 || blocked.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

const safeLookup: LookupFunction = (hostname, options, callback) => {
	lookup(hostname, { ...options, all: true }, (err, addresses: LookupAddress[]) => {
		if (err) return callback(err, '');
		const allowed = addresses.filter((a) => !isBlocked(a.address));
		if (allowed.length === 0) return callback(new Error(`Blocked address for ${hostname}`), '');
		if (options.all) return callback(null, allowed);
		callback(null, allowed[0].address, allowed[0].family);
	});
};

function checkUrl(url: URL): boolean {
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
	if (url.port && !allowPrivate) return false; // no port scanning
	const host = url.hostname.replace(/^\[|\]$/g, '');
	// IP literals skip the DNS lookup, so check them here
	return isIP(host) === 0 || !isBlocked(host);
}

type Response = { url: URL; status: number; location?: string; contentType: string; body: string };

function get(url: URL): Promise<Response> {
	return new Promise((resolve, reject) => {
		const req = (url.protocol === 'https:' ? https : http).get(
			url,
			{
				lookup: safeLookup,
				signal: AbortSignal.timeout(TIMEOUT_MS),
				headers: {
					'User-Agent':
						'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
					Accept: 'text/html,application/xhtml+xml',
					'Accept-Language': 'de-DE,de;q=0.9',
					'Accept-Encoding': 'gzip, deflate, br'
				}
			},
			(res) => {
				const status = res.statusCode ?? 0;
				const contentType = String(res.headers['content-type'] ?? '');
				if (status >= 300 && status < 400 && res.headers.location) {
					res.resume();
					return resolve({ url, status, location: res.headers.location, contentType, body: '' });
				}
				if (!contentType.includes('html')) {
					res.resume();
					return resolve({ url, status, contentType, body: '' });
				}

				const encoding = String(res.headers['content-encoding'] ?? '');
				const stream =
					encoding === 'gzip' ? res.pipe(zlib.createGunzip())
					: encoding === 'deflate' ? res.pipe(zlib.createInflate())
					: encoding === 'br' ? res.pipe(zlib.createBrotliDecompress())
					: res;
				const chunks: Buffer[] = [];
				let size = 0;
				const done = () => resolve({ url, status, contentType, body: Buffer.concat(chunks).toString('utf8') });
				stream.on('data', (chunk: Buffer) => {
					chunks.push(chunk);
					size += chunk.length;
					// The interesting parts are near the top; just stop reading
					if (size > MAX_BYTES) {
						req.destroy();
						done();
					}
				});
				stream.on('end', done);
				stream.on('error', reject);
			}
		);
		req.on('error', reject);
	});
}

/** Fetches a shop page and reads product name and price from it. Never throws; unknown parts stay null. */
export async function linkPreview(input: string): Promise<LinkPreview> {
	let url: URL;
	try {
		url = new URL(input);
	} catch {
		return { title: null, price_cents: null };
	}

	let page: Response | null = null;
	try {
		for (let i = 0; i <= MAX_REDIRECTS && checkUrl(url); i++) {
			const res = await get(url);
			if (!res.location) {
				if (res.status === 200) page = res;
				break;
			}
			url = new URL(res.location, url);
		}
	} catch {
		// Timeout, blocked address, broken page: fall back to what the URL itself tells us
	}

	const found = page ? parsePage(page.body) : { title: null, price_cents: null };
	// Amazon often answers with a captcha, but its URLs contain the product name (short links after the redirect)
	return { title: found.title ?? amazonTitleFromUrl(url), price_cents: found.price_cents };
}

export function parsePage(html: string): LinkPreview {
	const meta = new Map<string, string>();
	for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
		const attrs = Object.fromEntries(
			[...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3]])
		);
		const key = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase();
		if (key && attrs.content && !meta.has(key)) meta.set(key, decodeEntities(attrs.content));
	}
	const product = jsonLdProduct(html);
	const offer = [product?.offers].flat()[0];

	const title =
		cleanTitle(textOf(html.match(/<span[^>]*id="productTitle"[^>]*>([\s\S]*?)<\/span>/)?.[1])) ??
		cleanTitle(typeof product?.name === 'string' ? decodeEntities(product.name) : null) ??
		cleanTitle(meta.get('og:title')) ??
		cleanTitle(meta.get('twitter:title')) ??
		cleanTitle(textOf(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]));

	const currency = String(
		offer?.priceCurrency ?? meta.get('product:price:currency') ?? meta.get('og:price:currency') ?? 'EUR'
	).toUpperCase();
	const price_cents =
		currency !== 'EUR'
			? null
			: (parsePrice(offer?.price ?? offer?.lowPrice) ??
				parsePrice(meta.get('product:price:amount')) ??
				parsePrice(meta.get('og:price:amount')) ??
				parsePrice(meta.get('price')) ??
				amazonPrice(html));

	return { title, price_cents };
}

type Json = Record<string, unknown> & { offers?: Record<string, unknown> | Record<string, unknown>[] };

function jsonLdProduct(html: string): Json | null {
	for (const [, body] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
		let data: unknown;
		try {
			data = JSON.parse(body);
		} catch {
			continue;
		}
		const queue = [data];
		while (queue.length) {
			const node = queue.shift();
			if (Array.isArray(node)) queue.push(...node);
			else if (node && typeof node === 'object') {
				const obj = node as Json;
				const type = [obj['@type']].flat();
				if (type.includes('Product') || type.includes('ProductGroup')) return obj;
				if (obj['@graph']) queue.push(obj['@graph']);
			}
		}
	}
	return null;
}

function amazonPrice(html: string): number | null {
	const amount = html.match(/"priceAmount"\s*:\s*([\d.]+)/)?.[1];
	if (amount) return parsePrice(amount);
	// The first price in the buy box; prices further down belong to other products
	const box = html.search(/id="corePrice(?:Display_desktop)?_feature_div"/);
	if (box < 0) return null;
	return parsePrice(html.slice(box, box + 5000).match(/class="a-offscreen">([^<]+)</)?.[1]);
}

/** "/Bosch-Kaffeemühle-TSM6A013B-schwarz/dp/B0..." → "Bosch Kaffeemühle TSM6A013B schwarz" */
export function amazonTitleFromUrl(url: URL): string | null {
	if (!/(^|\.)amazon\.[a-z.]+$/.test(url.hostname)) return null;
	const slug = url.pathname.match(/^\/([^/]+)\/(?:dp|gp\/product)\//)?.[1];
	if (!slug) return null;
	try {
		return cleanTitle(decodeURIComponent(slug).replace(/-+/g, ' '));
	} catch {
		return null;
	}
}

/** Accepts 24.99, "24,99 €", "1.299,00 €", "1,299.00". Returns cents. */
function parsePrice(value: unknown): number | null {
	if (typeof value !== 'string' && typeof value !== 'number') return null;
	let text = String(value).replace(/[^\d.,]/g, '');
	const decimal = Math.max(text.lastIndexOf(','), text.lastIndexOf('.'));
	// Separator followed by exactly three digits is a thousands separator ("1.299")
	if (decimal >= 0 && text.length - decimal - 1 !== 3) {
		text = text.slice(0, decimal).replace(/[.,]/g, '') + '.' + text.slice(decimal + 1);
	} else {
		text = text.replace(/[.,]/g, '');
	}
	const euro = Number(text);
	return text && Number.isFinite(euro) && euro > 0 && euro < 1_000_000 ? Math.round(euro * 100) : null;
}

function textOf(html: string | undefined): string | null {
	return html ? decodeEntities(html.replace(/<[^>]*>/g, ' ')) : null;
}

function cleanTitle(title: string | null | undefined): string | null {
	const clean = (title ?? '')
		.replace(/\s+/g, ' ')
		.replace(/^Amazon\.[a-z.]+\s*:\s*/i, '')
		.replace(/\s*:\s*Amazon\.[a-z.]+.*$/i, '')
		.trim()
		.slice(0, 200);
	// The captcha page is just called "Amazon.de"
	return clean && !/^amazon\.[a-z.]+$/i.test(clean) ? clean : null;
}

function decodeEntities(text: string): string {
	const named: Record<string, string> = {
		amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', euro: '€',
		auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß'
	};
	return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code: string) => {
		if (code[0] !== '#') return named[code] ?? named[code.toLowerCase()] ?? entity;
		const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
		return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : entity;
	});
}
