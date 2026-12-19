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
	describe('error formatting', () => {
		// This is the `coerce()` implementation from the base commit. The
		// differential tests below assert that the default paths still produce
		// exactly the same bytes as this reference implementation.
		const referenceCoerce = value => {
			if (value instanceof Error) {
				return value.stack || value.message;
			}

			return value;
		};

		function createRandom(seed) {
			let state = seed >>> 0;
			return () => {
				state = ((state * 1664525) + 1013904223) >>> 0;
				return state / 0x100000000;
			};
		}

		function createNestedValue(random, depth) {
			const kind = Math.floor(random() * 5);
			if (depth <= 0 || kind === 0) {
				return ['text', 42, true, null, undefined][Math.floor(random() * 5)];
			}

			if (kind === 1) {
				return () => 'nested';
			}

			if (kind === 2) {
				return Symbol('nested');
			}

			if (kind === 3) {
				return [
					createNestedValue(random, depth - 1),
					createNestedValue(random, depth - 1)
				];
			}

			const object = {};
			const length = 1 + Math.floor(random() * 3);
			for (let index = 0; index < length; index++) {
				object[`key${index}`] = createNestedValue(random, depth - 1);
			}

			return object;
		}

		function createErrorCases() {
			const errors = [];
			const random = createRandom(0xC0FFEE);
			for (let index = 0; index < 64; index++) {
				const error = new Error(`generated ${index}`);
				error.code = `E_GENERATED_${index}`;
				for (let propertyIndex = 0; propertyIndex < 4; propertyIndex++) {
					error[`value${propertyIndex}`] = createNestedValue(random, 3);
				}

				errors.push(error);
			}

			const targeted = new Error('targeted properties');
			targeted.nested = {a: {b: {c: {d: 'deep'}}}};
			targeted.fn = () => 'handler';
			const handler = () => 'handler with properties';
			handler.authorization = 'function authorization';
			targeted.handler = handler;
			targeted[Symbol('symbol key')] = 'symbol value';
			targeted.symbolValue = Symbol('symbol value');
			Object.defineProperty(targeted, 'lazy', {
				enumerable: true,
				configurable: true,
				get() {
					return 'lazy value';
				}
			});
			const circular = {name: 'circular'};
			circular.self = circular;
			targeted.circular = circular;
			targeted.proxy = new Proxy({}, {
				ownKeys() {
					throw new Error('ownKeys should not be called');
				},
				get() {
					throw new Error('get should not be called');
				}
			});
			errors.push(targeted);

			const proxied = new Proxy(new Error('proxied'), {
				ownKeys() {
					throw new Error('ownKeys should not be called');
				}
			});
			errors.push(proxied);

			const large = new Error('large array');
			large.items = Array.from({length: 200000}, (value, index) => index);
			errors.push(large);

			return errors;
		}

		let errors;
		let previousHideDate;

		before(() => {
			previousHideDate = debug.inspectOpts.hideDate;
			debug.inspectOpts.hideDate = true;
			errors = createErrorCases();
		});

		after(() => {
			debug.inspectOpts.hideDate = previousHideDate;
		});

		function capture(log, ...args) {
			let output = '';
			const originalWrite = process.stderr.write;

			process.stderr.write = chunk => {
				output += chunk;
				return true;
			};

			try {
				log.useColors = false;
				log(...args);
			} finally {
				process.stderr.write = originalWrite;
			}

			return output;
		}

		function captureWithReference(log, ...args) {
			const originalCoerce = debug.coerce;
			debug.coerce = referenceCoerce;

			try {
				return capture(log, ...args);
			} finally {
				debug.coerce = originalCoerce;
			}
		}

		it('matches master byte-for-byte when an Error is the only argument', () => {
			debug.enable('*');
			for (const error of errors) {
				const actual = capture(debug('differential'), error);
				const reference = captureWithReference(debug('differential'), error);
				assert.strictEqual(actual, reference);
			}
		});

		it('matches master byte-for-byte when other arguments follow the Error', () => {
			debug.enable('*');
			for (const error of errors) {
				const actual = capture(debug('differential'), error, 'tail');
				const reference = captureWithReference(debug('differential'), error, 'tail');
				assert.strictEqual(actual, reference);
			}
		});

		it('does not inspect credential-like keys or function values by default', () => {
			debug.enable('*');
			const error = new Error('request failed');
			const handler = () => 'function value';
			handler.authorization = 'function authorization';
			const sensitive = {
				accessToken: 'access-token-value',
				refreshToken: 'refresh-token-value',
				clientSecret: 'client-secret-value',
				auth: 'auth-value',
				credentials: 'credentials-value',
				session: 'session-value',
				jwt: 'jwt-value',
				'X-Csrf-Token': 'csrf-value',
				'X-Amz-Security-Token': 'aws-value',
				handler
			};
			Object.assign(error, sensitive);

			const output = capture(debug('default path'), error);
			assert(output.includes('Error: request failed'));
			for (const key of Object.keys(sensitive)) {
				assert(!output.includes(key), `${key} leaked: ${output}`);
			}

			for (const value of Object.values(sensitive)) {
				if (typeof value === 'string') {
					assert(!output.includes(value), `${value} leaked: ${output}`);
				}
			}

			assert(!output.includes('function authorization'), `function property leaked: ${output}`);
			assert(!output.includes('[Function'), `function value leaked: ${output}`);
		});

		it('does not run getters by default', () => {
			debug.enable('*');
			let getterCalls = 0;
			const error = new Error('no getters');
			Object.defineProperty(error, 'lazy', {
				enumerable: true,
				configurable: true,
				get() {
					getterCalls++;
					return 'lazy';
				}
			});

			const output = capture(debug('no getters'), error);
			assert(output.includes('Error: no getters'));
			assert.strictEqual(getterCalls, 0);
		});

		it('does not run Proxy traps on attached values by default', () => {
			debug.enable('*');
			let ownKeysCalls = 0;
			let getCalls = 0;
			const error = new Error('no proxy traps');
			error.proxy = new Proxy({}, {
				ownKeys() {
					ownKeysCalls++;
					throw new Error('ownKeys trap');
				},
				get() {
					getCalls++;
					throw new Error('get trap');
				}
			});

			const output = capture(debug('no proxy traps'), error);
			assert(output.includes('Error: no proxy traps'));
			assert.strictEqual(ownKeysCalls, 0);
			assert.strictEqual(getCalls, 0);
		});

		it('does not run ownKeys on a proxied Error by default', () => {
			debug.enable('*');
			let ownKeysCalls = 0;
			const error = new Proxy(new Error('proxied'), {
				ownKeys() {
					ownKeysCalls++;
					throw new Error('ownKeys trap');
				}
			});

			const output = capture(debug('proxied error'), error);
			assert(output.includes('proxied'));
			assert.strictEqual(ownKeysCalls, 0);
		});

		it('prints attached properties only when %O is explicit', () => {
			debug.enable('*');
			const error = new Error('boom');
			error.code = 'E_BOOM';
			error.info = {detail: 'extra'};
			const fn = () => 'handler';
			error.fn = fn;

			const defaultOutput = capture(debug('default'), error);
			assert(!defaultOutput.includes('E_BOOM'), `default output expanded: ${defaultOutput}`);

			const inspectedOutput = capture(debug('explicit'), '%O', error);
			assert(inspectedOutput.includes('code: \'E_BOOM\''), `missing code in: ${inspectedOutput}`);
			assert(inspectedOutput.includes('detail: \'extra\''), `missing detail in: ${inspectedOutput}`);
			assert(inspectedOutput.includes('fn: [Function: fn]'), `missing function in: ${inspectedOutput}`);
		});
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
