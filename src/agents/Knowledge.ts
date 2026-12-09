// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import { KnowledgeFolders } from "./KnowledgeFolders.js";
import { KnowledgeSources } from "./KnowledgeSources.js";

export class Knowledge {
    readonly sources: KnowledgeSources;
    readonly folders: KnowledgeFolders;

    constructor(_client: HttpClient) {
        this.sources = new KnowledgeSources(_client);
        this.folders = new KnowledgeFolders(_client);
    }
}
