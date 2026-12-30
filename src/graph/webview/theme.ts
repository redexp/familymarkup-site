import {container} from './container';

export const FONT_SIZE = 12;
export const POINTER_COLOR = '#e85d75';
export const POINTER_DIAMETER = 10;
export const LABEL_SIZE = 10;

let canvas: HTMLCanvasElement;

export function getFontRatio() {
	updateThemeFont();

	return themeFont.ratio;
}

export const themeFont = {
	family: '',
	ratio: 0,
};

export function updateThemeFont() {
	const {fontFamily} = window.getComputedStyle(container);

	if (themeFont.family === fontFamily) return;

	themeFont.family = fontFamily;

	if (!canvas) {
		canvas = document.createElement('canvas');
	}

	const ctx = canvas.getContext('2d');
	const size = 12;

	ctx.font = size + `px ` + themeFont.family;
	const {width} = ctx.measureText('X');

	themeFont.ratio = width / size;
}

export function textWidth(text: string, size: number = FONT_SIZE) {
	return text.length * themeFont.ratio * size;
}

// the same colors as in the editor, see global.css
export const themeColors: ThemeColors = {
	family: {
		foreground: 'var(--fml-family)',
		fontStyle: 'bold',
	},
	person: {
		foreground: 'var(--fml-person)',
	},
	unknown: {
		foreground: 'var(--fml-unknown)',
	},
	separator: {
		foreground: 'var(--fml-operator)',
	},
};

export type ThemeColors = Record<'family' | 'person' | 'unknown' | 'separator', ThemeStyle>;

export type ThemeStyle = {
	foreground: string,
	fontStyle?: string,
};
