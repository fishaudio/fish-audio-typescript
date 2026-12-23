export interface ModelCreateRequest {
    type?: 'tts' | undefined;
    title: string;
    train_mode?: 'fast' | undefined;
    voices: File[];
    visibility?: 'public' | 'unlist' | 'private' | undefined;
    description?: string | undefined;
    cover_image?: File | undefined;
    texts?: string[] | undefined;
    tags?: string[] | undefined;
    enhance_audio_quality?: boolean | undefined;
    /**
     * Whether the voice gets a newly generated sample. An upload of a verified Voice Design voice reuses its
     * first preview unless this is `false`; any other upload gets a new sample only when this is `true`.
     * Not sent when left out.
     */
    generate_sample?: boolean | undefined;
}
