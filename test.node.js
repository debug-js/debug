/* eslint-env mocha */

const assert = require('assert');
const util = require('util');
const sinon = require('sinon');
const debug = require('./src/node');

const formatWithOptionsSpy = sinon.spy(util, 'formatWithOptions');
beforeEach(() => {
	formatWithOptionsSpy.resetHistory();
});

describe('debug node', () => {
	describe('DEBUG environment variable', () => {
		const nodePath = require.resolve('./src/node');
		let originalEnvironment;
		let environment;
		let deleteAttempts;

		function importDebug() {
			const cachedModule = require.cache[nodePath];
			delete require.cache[nodePath];
			try {
				return require('./src/node');
			} finally {
				require.cache[nodePath] = cachedModule;
			}
		}

		beforeEach(() => {
			originalEnvironment = process.env;
			environment = Object.assign({}, originalEnvironment);
			delete environment.DEBUG;
			deleteAttempts = 0;
			process.env = new Proxy(environment, {
				deleteProperty(target, key) {
					if (key === 'DEBUG') {
						deleteAttempts++;
					}

					return Reflect.deleteProperty(target, key);
				}
			});
		});

		afterEach(() => {
			process.env = originalEnvironment;
		});

		it('skips deleting an absent DEBUG on import', () => {
			const importedDebug = importDebug();
			assert.strictEqual(deleteAttempts, 0);
			assert.strictEqual(process.env.DEBUG, undefined);
			assert.strictEqual(importedDebug.enabled('test:log'), false);
		});

		it('deletes an empty DEBUG on import', () => {
			environment.DEBUG = '';
			const importedDebug = importDebug();
			assert.strictEqual(deleteAttempts, 1);
			assert.strictEqual(process.env.DEBUG, undefined);
			assert.strictEqual(importedDebug.enabled('test:log'), false);
		});

		it('preserves a populated DEBUG on import', () => {
			environment.DEBUG = 'test:*';
			const importedDebug = importDebug();
			assert.strictEqual(deleteAttempts, 0);
			assert.strictEqual(process.env.DEBUG, 'test:*');
			assert.strictEqual(importedDebug.enabled('test:log'), true);
		});

		it('sets DEBUG when enabling namespaces with DEBUG absent', () => {
			const importedDebug = importDebug();
			importedDebug.enable('test:*');
			assert.strictEqual(process.env.DEBUG, 'test:*');
			assert.strictEqual(importedDebug.enabled('test:log'), true);
		});

		for (const {state, value, expectedDeletes} of [
			{state: 'absent', value: undefined, expectedDeletes: 0},
			{state: 'empty', value: '', expectedDeletes: 1},
			{state: 'populated', value: 'test:*', expectedDeletes: 1}
		]) {
			describe(`with DEBUG ${state}`, () => {
				let importedDebug;

				beforeEach(() => {
					environment.DEBUG = 'test:*';
					importedDebug = importDebug();
					if (value === undefined) {
						delete environment.DEBUG;
					} else {
						environment.DEBUG = value;
					}
				});

				it('clears DEBUG and returns the previous namespaces with disable()', () => {
					assert.strictEqual(importedDebug.disable(), 'test:*');
					assert.strictEqual(deleteAttempts, expectedDeletes);
					assert.strictEqual(process.env.DEBUG, undefined);
					assert.strictEqual(importedDebug.enabled('test:log'), false);
				});

				it('clears DEBUG and turns off logging with enable(undefined)', () => {
					importedDebug.enable(undefined);
					assert.strictEqual(deleteAttempts, expectedDeletes);
					assert.strictEqual(process.env.DEBUG, undefined);
					assert.strictEqual(importedDebug.enabled('test:log'), false);
				});
			});
		}
	});

	describe('formatting options', () => {
		it('calls util.formatWithOptions', () => {
			debug.enable('*');
			const stdErrWriteStub = sinon.stub(process.stderr, 'write');
			const log = debug('formatting options');
			log('hello world');
			assert(util.formatWithOptions.callCount === 1);
			stdErrWriteStub.restore();
		});

		it('calls util.formatWithOptions with inspectOpts', () => {
			debug.enable('*');
			const options = {
				hideDate: true,
				colors: true,
				depth: 10,
				showHidden: true
			};
			Object.assign(debug.inspectOpts, options);
			const stdErrWriteStub = sinon.stub(process.stderr, 'write');
			const log = debug('format with inspectOpts');
			log('hello world2');
			assert.deepStrictEqual(util.formatWithOptions.getCall(0).args[0], options);
			stdErrWriteStub.restore();
		});
	});
});
