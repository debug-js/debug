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
		function capture(log, ...args) {
			const messages = [];
			log.useColors = false;
			log.log = (...logArgs) => messages.push(logArgs.join(' '));
			log(...args);
			return messages.join('\n');
		}

		it('keeps extra properties of the first argument', () => {
			debug.enable('*');
			const log = debug('error with properties');
			const error = new Error('boom');
			error.code = 'E_BOOM';
			error.source = 'DB';
			error.info = {detail: 'extra'};
			const output = capture(log, error);
			assert(output.includes('Error: boom'));
			assert(output.includes('code: \'E_BOOM\''), `missing extra properties in: ${output}`);
			assert(output.includes('source: \'DB\''), `missing extra properties in: ${output}`);
			assert(output.includes('detail: \'extra\''), `missing extra properties in: ${output}`);
		});

		it('still prints the stack of errors without extra properties', () => {
			debug.enable('*');
			const log = debug('error without properties');
			const output = capture(log, new Error('plain boom'));
			assert(output.includes('Error: plain boom'));
			assert(output.includes('at '), `missing stack in: ${output}`);
		});

		it('does not expand errors that may carry credentials', () => {
			debug.enable('*');
			const log = debug('error with credentials');
			const error = new Error('request failed');
			error.code = 'ERR_BAD_REQUEST';
			error.config = {
				url: '/v1/items',
				headers: {
					Authorization: 'Bearer test-token',
					cookie: 'session=test',
					'Set-Cookie': 'session=test'
				}
			};
			const output = capture(log, error);
			assert(!output.toLowerCase().includes('authorization'), `credential header leaked: ${output}`);
			assert(!output.toLowerCase().includes('cookie'), `credential header leaked: ${output}`);
			assert(!output.includes('Bearer'), `credential value leaked: ${output}`);
			assert(!output.includes('test-token'), `credential value leaked: ${output}`);
			assert(output.includes('Error: request failed'));
			assert(output.includes('at '), `missing stack in: ${output}`);
			assert(!output.includes('ERR_BAD_REQUEST'), `extra properties should not be expanded: ${output}`);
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
