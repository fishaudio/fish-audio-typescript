/** An HTTP response without its body. */
export type RawResponse = Pick<Response, "headers" | "redirected" | "status" | "statusText" | "type" | "url">;

export interface WithRawResponse<T> {
    readonly data: T;
    readonly rawResponse: RawResponse;
}

/** Resolves to the response data; `withRawResponse()` also gives the status and headers. */
export class ResponsePromise<T> extends Promise<T> {
    static override get [Symbol.species](): PromiseConstructor {
        return Promise;
    }

    readonly #response: Promise<WithRawResponse<T>>;

    constructor(response: Promise<WithRawResponse<T>>) {
        super((resolve, reject) => {
            response.then(({ data }) => resolve(data), reject);
        });
        this.#response = response;
    }

    withRawResponse(): Promise<WithRawResponse<T>> {
        // A failure is reported by the promise returned here, not a second time by this one.
        this.catch(() => {});
        return this.#response;
    }
}
