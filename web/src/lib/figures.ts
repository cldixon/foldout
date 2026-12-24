import type { Bbox } from './types';

/**
 * The part of a drawing's picture to show. A vector drawing comes as the whole printed page, with
 * its running header, so it is cut to where the drawing itself is. A scan is already cut.
 */
export function drawingCrop(image: string | null, viewBox: Bbox, drawn: Bbox, others: Bbox[] = []): Bbox {
	if (!image?.endsWith('.svg')) return viewBox;
	const pad = 10;
	const boxes = [drawn, ...others];
	const crop: Bbox = [
		Math.max(Math.min(...boxes.map((b) => b[0])) - pad, viewBox[0]),
		Math.max(Math.min(...boxes.map((b) => b[1])) - pad, viewBox[1]),
		Math.min(Math.max(...boxes.map((b) => b[2])) + pad, viewBox[2]),
		Math.min(Math.max(...boxes.map((b) => b[3])) + pad, viewBox[3])
	];
	return crop[2] > crop[0] && crop[3] > crop[1] ? crop : viewBox;
}
