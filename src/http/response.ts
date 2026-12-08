/** An HTTP response without its body. */
export type RawResponse = Pick<Response, "headers" | "redirected" | "status" | "statusText" | "type" | "url">;

export interface WithRawResponse<T> {
    readonly data: T;
    readonly rawResponse: RawResponse;
}

/** A response whose body may be anything, such as audio. */
export interface WithBody<T> {
    /** The body as JSON; `undefined` when it is empty or not JSON. */
    readonly data: T | undefined;
    readonly rawResponse: RawResponse;
    readonly body: ArrayBuffer;
}

/** Resolves to the response data; `withRawResponse()` also gives the status and headers. */
export class ResponsePromise<T, Raw = WithRawResponse<T>> extends Promise<T> {
    static override get [Symbol.species](): PromiseConstructor {
        return Promise;
    }

    readonly #response: Promise<Raw>;

    constructor(response: Promise<Raw>, data: (response: Raw) => T) {
        super((resolve, reject) => {
            response.then(data).then(resolve, reject);
        });
        this.#response = response;
    }

    withRawResponse(): Promise<Raw> {
        // A failure is reported by the promise returned here, not a second time by this one.
        this.catch(() => {});
        return this.#response;
    }
}
