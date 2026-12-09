import { ResponsePromise, type WithRawResponse } from "./response.js";

type FetchPage<Item, Extra> = (cursor: string) => Promise<Page<Item, Extra>>;

class PageBase<Item> {
    declare readonly items: Item[];
    declare readonly has_more: boolean;
    /** Pass it as `cursor` to get the next page; `null` on the last one. */
    declare readonly next_cursor: string | null;
    /** How many items there are on all pages, when the API counted them. */
    declare readonly total?: number | null;

    readonly #fetchPage: FetchPage<Item, unknown>;
    readonly #firstCursor: unknown;

    constructor(body: Record<string, unknown>, itemsKey: string, firstCursor: unknown, fetchPage: FetchPage<Item, unknown>) {
        const { [itemsKey]: items, ...rest } = body;
        Object.assign(this, { has_more: false, next_cursor: null }, rest, { items });
        this.#firstCursor = firstCursor;
        this.#fetchPage = fetchPage;
    }

    /** Every item of this page and of the pages after it, which are requested as the loop reaches them. */
    async *[Symbol.asyncIterator](): AsyncGenerator<Item, void, undefined> {
        const seen = new Set<unknown>([this.#firstCursor]);
        let page: PageBase<Item> = this;
        while (true) {
            yield* page.items;
            const cursor = page.next_cursor;
            // A cursor that comes back would repeat the same pages for ever.
            if (!page.has_more || !cursor || seen.has(cursor)) {
                return;
            }
            seen.add(cursor);
            page = await this.#fetchPage(cursor);
        }
    }
}

/**
 * One page of a list. Loop over it with `for await` to get the items of this page
 * and all later ones, or read `items` for this page only. Other fields of the
 * API's response are on it under their own names.
 */
export type Page<Item, Extra = unknown> = PageBase<Item> & Extra;

export const Page = PageBase;

/** A list call: `await` it for one page, or loop over it with `for await` for every item. */
export class PagePromise<Item, Extra = unknown> extends ResponsePromise<Page<Item, Extra>> {
    constructor(response: Promise<WithRawResponse<Page<Item, Extra>>>) {
        super(response, ({ data }) => data);
    }

    async *[Symbol.asyncIterator](): AsyncGenerator<Item, void, undefined> {
        yield* await this;
    }
}
