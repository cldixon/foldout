/** Whether an `accept-encoding` header allows gzip, which "gzip;q=0" does not. */
export const acceptsGzip = (header: string | null) =>
	(header ?? '').split(',').some((part) => {
		const [name, ...options] = part.split(';').map((s) => s.trim().toLowerCase());
		return name === 'gzip' && !options.some((option) => /^q=0(\.0*)?$/.test(option));
	});
