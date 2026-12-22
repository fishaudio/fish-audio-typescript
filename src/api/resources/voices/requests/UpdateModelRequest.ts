export interface UpdateModelRequest {
    title?: string | undefined;
    description?: string | undefined;
    cover_image?: File | undefined;
    visibility?: "public" | "unlist" | "private" | undefined;
    tags?: string[] | undefined;
}
