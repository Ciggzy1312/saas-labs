export interface WebhookDelivery {
	rawBody: Uint8Array | undefined;
	signature: string | undefined;
}

export interface RunQuery {
	run_id?: string;
}
