// Generated from the Fish Audio API specification. Do not edit.

import type { HttpClient } from "../http/HttpClient.js";
import { IntegrationsConnections } from "./IntegrationsConnections.js";
import { IntegrationsProviders } from "./IntegrationsProviders.js";

export class Integrations {
    readonly providers: IntegrationsProviders;
    readonly connections: IntegrationsConnections;

    constructor(_client: HttpClient) {
        this.providers = new IntegrationsProviders(_client);
        this.connections = new IntegrationsConnections(_client);
    }
}
