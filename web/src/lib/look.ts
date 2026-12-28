/**
 * How a shared control is asked to look. Callers pass the class names the site has always used:
 * `field` for a full button, `field primary` for the main one, and nothing for a quiet link.
 */
export function look(className: string) {
	const names = className.split(/\s+/).filter(Boolean);
	return {
		field: names.includes('field'),
		primary: names.includes('primary'),
		rest: names.filter((name) => name !== 'field' && name !== 'primary' && name !== 'quiet').join(' ')
	};
}
