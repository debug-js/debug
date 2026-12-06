/* eslint-env mocha */

const assert = require('assert');
const debug = require('./src/browser');

describe('debug browser storage', () => {
	let namespaces;
	let stored;

	beforeEach(() => {
		namespaces = debug.namespaces;
		stored = ['debug', 'DEBUG'].map(key => debug.storage.getItem(key));
		debug.storage.removeItem('debug');
		debug.storage.removeItem('DEBUG');
	});

	afterEach(() => {
		debug.enable(namespaces);
		['debug', 'DEBUG'].forEach((key, index) => {
			if (stored[index] === null) {
				debug.storage.removeItem(key);
			} else {
				debug.storage.setItem(key, stored[index]);
			}
		});
	});

	['debug', 'DEBUG'].forEach(key => {
		it(`keeps namespaces disabled when reloaded from ${key}`, () => {
			debug.storage.setItem(key, 'test:*');
			debug.enable(debug.load());
			assert.strictEqual(debug.enabled('test:browser'), true);

			assert.strictEqual(debug.disable(), 'test:*');
			debug.enable(debug.load());
			assert.strictEqual(debug.enabled('test:browser'), false);
		});
	});

	it('does not restore an older uppercase setting after disabling', () => {
		debug.storage.setItem('DEBUG', 'old:*');
		debug.enable('new:*');
		assert.strictEqual(debug.load(), 'new:*');

		debug.disable();
		debug.enable(debug.load());
		assert.strictEqual(debug.enabled('old:browser'), false);
		assert.strictEqual(debug.enabled('new:browser'), false);
	});
});
