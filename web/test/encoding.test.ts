import { expect, test } from 'vitest';
import { acceptsGzip } from '#lib/server/encoding.ts';

test.each([
	['gzip, deflate, br', true],
	['br;q=1.0, GZIP;q=0.5', true],
	['br, gzip;q=0', false],
	['gzip;q=0.000', false],
	['br', false],
	['', false],
	[null, false]
])('%s allows gzip: %s', (header, allowed) => {
	expect(acceptsGzip(header)).toBe(allowed);
});
