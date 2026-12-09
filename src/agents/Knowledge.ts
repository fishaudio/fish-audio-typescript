// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import { KnowledgeSources } from "./KnowledgeSources.js";

export class Knowledge {
    readonly sources: KnowledgeSources;

    constructor(_client: HttpClient) {
        this.sources = new KnowledgeSources(_client);
    }
}
