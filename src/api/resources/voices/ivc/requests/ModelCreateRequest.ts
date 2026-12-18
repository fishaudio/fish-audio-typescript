export interface ModelCreateRequest {
    type?: 'tts';
    title: string;
    train_mode?: 'fast';
    voices: File[];
    visibility?: 'public' | 'unlist' | 'private';
    description?: string;
    cover_image?: File;
    texts?: string[];
    tags?: string[];
    enhance_audio_quality?: boolean;
    /**
     * Whether the voice gets a newly generated sample. An upload of a verified Voice Design voice reuses its
     * first preview unless this is `false`; any other upload gets a new sample only when this is `true`.
     * Not sent when left out.
     */
    generate_sample?: boolean;
}
