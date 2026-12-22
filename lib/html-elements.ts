import { parse, type DefaultTreeAdapterTypes } from 'parse5';

/** Walk in document order without recursing on deeply nested markup. */
export function* htmlElements(html: string): Generator<DefaultTreeAdapterTypes.Element> {
	const pending = [...parse(html).childNodes].reverse();
	while (pending.length) {
		const node = pending.pop();
		if (!node || !('tagName' in node)) continue;
		yield node;
		// Cheerio also traversed the document fragments inside templates.
		const children = 'content' in node ? node.content.childNodes : node.childNodes;
		for (let index = children.length - 1; index >= 0; index--) {
			pending.push(children[index]);
		}
	}
}
