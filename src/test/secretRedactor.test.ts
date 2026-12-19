import * as assert from 'assert';
import { redactPayload, redactSecrets } from '../utils/security/secretRedactor';

suite('secretRedactor', () => {
	test('redacts PEM private keys, JWTs, URL basic auth, and vendor API keys', () => {
		const pem =
			'-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA12345\n-----END RSA PRIVATE KEY-----';
		assert.strictEqual(redactSecrets(pem), '[REDACTED_PRIVATE_KEY]');

		const jwt =
			'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
		assert.strictEqual(redactSecrets(`jwt ${jwt} end`), 'jwt [REDACTED_JWT] end');

		assert.strictEqual(
			redactSecrets('https://alice:s3cr3tPass@example.com/repo.git'),
			'https://[REDACTED]:[REDACTED]@example.com/repo.git'
		);

		const keys = [
			'sk-proj-1234567890abcdef',
			'sk_live_1234567890abcdef1234',
			'npm_1234567890abcdefghij1234',
			'pypi-AgEIcHlwaS5vcmcCJDEyMzQ1Njc4OTA',
			'SG.abcdefghijklmnop123456.abcdefghijklmnopqrstuvwxyz1234567890',
			'ghp_1234567890abcdefghij1234567890',
		];
		for (const key of keys) {
			assert.strictEqual(redactSecrets(`key ${key} end`), 'key [REDACTED_KEY] end');
		}
	});

	test('redacts Bearer tokens, JSON credential fields, and .env assignments', () => {
		assert.strictEqual(
			redactSecrets('Authorization: Bearer my-secret-token-123'),
			'Authorization: Bearer [REDACTED]'
		);
		assert.strictEqual(
			redactSecrets('{"api_key":"secret123","client_secret":"topsecret"}'),
			'{"api_key":"[REDACTED]","client_secret":"[REDACTED]"}'
		);
		assert.strictEqual(
			redactSecrets('STRIPE_SECRET=whsec_12345 DB_PASSWORD="my-password"'),
			'STRIPE_SECRET=[REDACTED] DB_PASSWORD="[REDACTED]"'
		);
	});

	test('redactPayload collapses long base64 data URIs and scrubs Error stacks', () => {
		const longB64 = 'A'.repeat(200);
		const redacted = redactPayload({
			image: `data:image/png;base64,${longB64}`,
			token: 'Bearer abcdef123456',
		}) as Record<string, string>;
		assert.strictEqual(redacted.image, 'data:image/png;base64,[BASE64:200 chars]');
		assert.strictEqual(redacted.token, 'Bearer [REDACTED]');

		const errResult = redactPayload(new Error('Failed with sk-1234567890abcdef'));
		assert.ok(typeof errResult === 'string' && errResult.includes('[REDACTED_KEY]'));
	});
});
