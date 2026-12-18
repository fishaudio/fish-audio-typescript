export interface ModelEntity {
    _id: string;
    type: "svc" | "tts";
    title: string;
    description: string;
    cover_image: string;
    state: "created" | "training" | "trained" | "failed";
    tags: string[];
    created_at: string;
    updated_at: string;
    visibility: "public" | "unlist" | "private";
    like_count: number;
    mark_count: number;
    shared_count: number;
    task_count: number;
    author: {
        _id: string;
        nickname: string;
        avatar: string;
    };
    train_mode?: "fast" | "full";
    /**
     * Sample clips of the voice. Can be empty: `voices.ivc.create()` returns `[]`
     * unless it asks for a sample with `generate_sample: true`; then it returns the
     * generated sample, whose `audio` is a storage key (see {@link ModelSample.audio}).
     */
    samples?: ModelSample[];
    languages?: string[];
    lock_visibility?: boolean;
    unliked?: boolean;
    liked?: boolean;
    marked?: boolean;
}

/** One sample clip of a voice. */
export interface ModelSample {
    title: string;
    text: string;
    task_id: string;
    /**
     * The sample's audio. From `voices.get()` and `voices.search()` it is a URL
     * to download (from `get()`, a signed one that expires). A voice created
     * through the API with `generate_sample` returns a storage key here instead;
     * read the voice again to get a URL.
     */
    audio: string;
}
