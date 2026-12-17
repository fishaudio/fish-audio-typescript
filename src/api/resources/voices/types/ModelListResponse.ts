import { ModelEntity } from "./ModelEntity.js";

/**
 * One page of voices from `voices.search()`. The paging fields after `items` are absent (or `null`) when the
 * response does not include them.
 */
export interface ModelListResponse {
    /**
     * The number of voices in this result, only when `total_is_exact` is `true` (a title search of the public
     * library sorted by `"score"`, the API's default for a title search, keeps at most its 200 best matches, and
     * counts those). Otherwise it is a paging hint, not a count: when you browse the public voice library, or search
     * it sorted by `"task_count"`, it stops at about 1,000 (for example 1020 with `page_size: 30`), however many
     * voices match.
     */
    total: number;
    items: ModelEntity[];
    /**
     * Whether you can request the next page. `false` on the last page you can reach, even when more voices
     * match (see `window_limited`). Use it, not `total`, to stop paging: go on only while it is `true`. `null`
     * or absent when the response does not say.
     */
    has_more?: boolean | null;
    /**
     * `true` when `total` is the exact number of voices in this result.
     */
    total_is_exact?: boolean | null;
    /**
     * `true` when voices of this result lie past the window that paging can reach (see `max_offset`), or when
     * this page starts at or past `max_offset`. To reach them, narrow the query, for example with `title`.
     */
    window_limited?: boolean | null;
    /**
     * A page must start before this zero-based item offset; a page that starts at or past it has no items.
     * `null` when the list sets no such limit.
     */
    max_offset?: number | null;
    /** The most voices you can reach by paging with this page size. `null` when the list sets no such limit. */
    accessible_upper_bound?: number | null;
}
