// Android Chrome resizes the layout viewport (interactive-widget=resizes-content),
// iOS Safari only shrinks the visual viewport, so there we lift bottom sheets by hand.
export function trackKeyboard(): () => void {
	const vv = window.visualViewport;
	const root = document.documentElement;
	let tallest = window.innerHeight;

	const update = () => {
		tallest = Math.max(tallest, window.innerHeight);
		const inset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
		const visible = vv ? vv.height : window.innerHeight;
		const open = visible < tallest * 0.8 && document.activeElement instanceof HTMLElement && document.activeElement.matches('input, textarea, [contenteditable="true"]');
		root.style.setProperty('--keyboard-inset', `${Math.round(inset)}px`);
		root.toggleAttribute('data-keyboard', open);
	};

	const onRotate = () => {
		tallest = window.innerHeight;
		update();
	};

	vv?.addEventListener('resize', update);
	vv?.addEventListener('scroll', update);
	window.addEventListener('resize', update);
	window.addEventListener('orientationchange', onRotate);
	const onFocus = (e: FocusEvent) => {
		update();
		const el = e.target;
		if (el instanceof HTMLElement && el.closest('[role="dialog"]')) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 300);
	};
	document.addEventListener('focusin', onFocus);
	document.addEventListener('focusout', () => setTimeout(update, 50));
	update();

	return () => {
		vv?.removeEventListener('resize', update);
		vv?.removeEventListener('scroll', update);
		window.removeEventListener('resize', update);
		window.removeEventListener('orientationchange', onRotate);
		document.removeEventListener('focusin', onFocus);
	};
}
