import type {Loc} from "../types";

export default function loc2key(loc: Loc): string {
	return loc.start.line + ':' + loc.start.char;
}
