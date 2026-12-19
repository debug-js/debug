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
		it('keeps extra properties of the first argument', () => {
			debug.enable('*');
			const stdErrWriteStub = sinon.stub(process.stderr, 'write');
			const log = debug('error with properties');
			const error = new Error('boom');
			error.code = 'E_BOOM';
			log(error);
			const output = stdErrWriteStub.getCall(0).args[0];
			stdErrWriteStub.restore();
			assert(output.includes('Error: boom'));
			assert(output.includes('code: \'E_BOOM\''), `missing extra properties in: ${output}`);
		});

		it('still prints the stack of errors without extra properties', () => {
			debug.enable('*');
			const stdErrWriteStub = sinon.stub(process.stderr, 'write');
			const log = debug('error without properties');
			log(new Error('plain boom'));
			const output = stdErrWriteStub.getCall(0).args[0];
			stdErrWriteStub.restore();
			assert(output.includes('Error: plain boom'));
			assert(output.includes('at '), `missing stack in: ${output}`);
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
