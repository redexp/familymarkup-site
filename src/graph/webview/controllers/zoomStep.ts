import type {G} from '@svgdotjs/svg.js';

let step: ZoomStep = 'normal';

export default function zoomStep(zoom: number, stage: G) {
	const curStep = toZoomStep(zoom);

	if (curStep === step) return;

	step = curStep;

	stage.attr('data-zoom-step', step);
	stage.dispatch('zoom-step', {step});
}

export function toZoomStep(zoom: number): ZoomStep {
	if (zoom <= 0.11) return 'min';
	if (zoom <= 0.4) return 'xs';
	if (zoom <= 0.7) return 'sm';

	return 'normal';
}

export function getZoomStep(): ZoomStep {
	return step;
}

export type ZoomStep = 'min' | 'xs' | 'sm' | 'normal';

export type ZoomStepEvent = CustomEvent<{step: ZoomStep}>;
