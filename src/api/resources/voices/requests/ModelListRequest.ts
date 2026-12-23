/** How a voice was made, as `voices.search()` filters it. */
export type ModelSource = 'pvc' | 'licensed' | 'voice_design' | 'normal';

export interface ModelListRequest {
    page_size?: number | undefined;
    page_number?: number | undefined;
    title?: string | undefined;
    tag?: string | string[] | undefined;
    self?: boolean | undefined;
    author_id?: string | undefined;
    language?: string | string[] | undefined;
    title_language?: string | undefined;
    /** Only voices licensed by Fish Audio (rights secured from the voice owner). Ignored with `self: true`. */
    licensed?: boolean | undefined;
    /**
     * How a voice was made: `pvc` (professional voice clone), `licensed`, `voice_design` (designed from a
     * text description) or `normal` (everything else). Several values return a voice matching any of
     * them. Ignored with `self: true`. With the default `sort_by: "score"` and no `title`, the results
     * are the 200 top-ranked matches; sort by `created_at` or `task_count` to page past them.
     */
    source?: ModelSource | ModelSource[] | undefined;
    sort_by?: 'score' | 'task_count' | 'created_at' | undefined;
}