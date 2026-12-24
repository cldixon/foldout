/**
 * Makes the last tap that came before the page's scripts ran once more, now that they do.
 *
 * The script in app.html keeps such a tap on the element that was tapped, if that is marked with
 * `data-early`, as the place of the tap in the element. Links and form controls are left alone,
 * because they work without scripts or are not for this.
 */
export function repeatEarlyTap() {
	document.documentElement.dataset.ready = '';
	const element = document.querySelector('[data-tapped]');
	if (!element) return;
	const [x, y] = element.getAttribute('data-tapped')!.split(' ').map(Number);
	element.removeAttribute('data-tapped');
	// The page may have moved since.
	const { left, top } = element.getBoundingClientRect();
	element.dispatchEvent(
		new MouseEvent('click', { bubbles: true, cancelable: true, clientX: left + x, clientY: top + y })
	);
}
